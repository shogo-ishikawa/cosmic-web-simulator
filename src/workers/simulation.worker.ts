/// <reference lib="webworker" />

import { sanitizeConfig } from '../core/config.js';
import type {
  RuntimeConfig,
  SimulationConfig,
  SimulationEngine,
  WorkerErrorMessage,
  WorkerFrameMessage,
  WorkerRequest,
} from '../core/types.js';
import { MovingMeshEngine } from '../mesh/engine.js';
import { NBodyEngine } from '../nbody/engine.js';
import { SphEngine } from '../sph/engine.js';
import { ParallelComputeBackend } from './parallelCompute.js';

const workerScope = self as DedicatedWorkerGlobalScope;
let engine: SimulationEngine | null = null;
let currentConfig: SimulationConfig | null = null;
let currentRuntime: RuntimeConfig | null = null;

function createEngine(config: SimulationConfig, runtime: RuntimeConfig): SimulationEngine {
  if (config.engine === 'mesh') return new MovingMeshEngine(config);
  // FFT Particle–Mesh currently runs inside the coordinator Worker. Avoid idle helpers.
  const computeWorkers = config.engine === 'nbody' && config.solver === 'particle-mesh'
    ? 1
    : runtime.requestedComputeWorkers;
  const backend = new ParallelComputeBackend(computeWorkers);
  return config.engine === 'nbody' ? new NBodyEngine(config, backend) : new SphEngine(config, backend);
}

function runtimeInfo() {
  if (!engine || !currentRuntime) {
    return {
      logicalProcessors: Math.max(1, navigator.hardwareConcurrency || 1),
      requestedComputeWorkers: 1,
      activeComputeWorkers: 1,
      totalWebWorkers: 1,
      executionMode: 'single coordinator Worker',
      sharedMemory: false,
      fallbackReason: null,
    };
  }
  const info = engine.getRuntimeInfo();
  return {
    logicalProcessors: Math.max(1, navigator.hardwareConcurrency || 1),
    requestedComputeWorkers: currentRuntime.requestedComputeWorkers,
    activeComputeWorkers: info.activeComputeWorkers,
    totalWebWorkers: info.activeComputeWorkers > 1 ? info.activeComputeWorkers + 1 : 1,
    executionMode: info.executionMode,
    sharedMemory: false,
    fallbackReason: info.fallbackReason,
  };
}

function postFrame(computeMilliseconds = 0): void {
  if (!engine || !currentConfig) return;
  const frame = engine.getFrame();
  const message: WorkerFrameMessage = {
    type: 'frame',
    frame,
    diagnostics: engine.getDiagnostics(computeMilliseconds),
    config: structuredClone(currentConfig),
    runtime: runtimeInfo(),
  };
  workerScope.postMessage(message, [
    frame.positions.buffer as ArrayBuffer,
    frame.velocities.buffer as ArrayBuffer,
    frame.masses.buffer as ArrayBuffer,
    frame.density.buffer as ArrayBuffer,
    frame.pressure.buffer as ArrayBuffer,
    frame.temperature.buffer as ArrayBuffer,
    frame.machNumber.buffer as ArrayBuffer,
    frame.radialVelocity.buffer as ArrayBuffer,
    frame.divergence.buffer as ArrayBuffer,
    frame.internalEnergy.buffer as ArrayBuffer,
    frame.particleTypes.buffer as ArrayBuffer,
    frame.cellWidths.buffer as ArrayBuffer,
  ]);
}

async function initialize(config: SimulationConfig, runtime: RuntimeConfig): Promise<void> {
  engine?.dispose?.();
  currentConfig = sanitizeConfig(config);
  currentRuntime = {
    requestedComputeWorkers: Math.max(1, Math.round(runtime.requestedComputeWorkers || 1)),
    systemMemoryGiB: runtime.systemMemoryGiB,
    memorySource: runtime.memorySource,
    unsafeMemoryOverride: Boolean(runtime.unsafeMemoryOverride),
  };
  engine = createEngine(currentConfig, currentRuntime);
  await engine.initialize();
  currentConfig.particleCount = engine.config.particleCount;
  postFrame(0);
}

async function handleRequest(request: WorkerRequest): Promise<void> {
  switch (request.type) {
    case 'init':
      await initialize(request.config, request.runtime);
      break;
    case 'update-config':
      await initialize(request.config, request.runtime);
      break;
    case 'reset':
      if (currentConfig && currentRuntime) await initialize(currentConfig, currentRuntime);
      break;
    case 'step': {
      if (!engine) throw new Error('Simulation engine has not been initialized.');
      const start = performance.now();
      const steps = Math.max(1, Math.min(200, Math.round(request.steps)));
      for (let i = 0; i < steps; i += 1) {
        if ((await engine.step()) <= 0) break;
      }
      postFrame(performance.now() - start);
      break;
    }
    case 'dispose':
      engine?.dispose?.();
      engine = null;
      currentConfig = null;
      currentRuntime = null;
      break;
  }
}

function postError(error: unknown): void {
  const base: WorkerErrorMessage = {
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
  };
  if (error instanceof Error && error.stack) base.stack = error.stack;
  workerScope.postMessage(base);
}

let requestQueue = Promise.resolve();
workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  requestQueue = requestQueue.then(() => handleRequest(event.data)).catch((error) => {
    postError(error);
  });
};
