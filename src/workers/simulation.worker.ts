/// <reference lib="webworker" />

import { sanitizeConfig } from '../core/config.js';
import type {
  SimulationConfig,
  SimulationEngine,
  WorkerErrorMessage,
  WorkerFrameMessage,
  WorkerRequest,
} from '../core/types.js';
import { NBodyEngine } from '../nbody/engine.js';
import { SphEngine } from '../sph/engine.js';

const workerScope = self as DedicatedWorkerGlobalScope;
let engine: SimulationEngine | null = null;
let currentConfig: SimulationConfig | null = null;

function createEngine(config: SimulationConfig): SimulationEngine {
  return config.engine === 'nbody' ? new NBodyEngine(config) : new SphEngine(config);
}

function postFrame(computeMilliseconds = 0): void {
  if (!engine || !currentConfig) return;
  const frame = engine.getFrame();
  const message: WorkerFrameMessage = {
    type: 'frame',
    frame,
    diagnostics: engine.getDiagnostics(computeMilliseconds),
    config: structuredClone(currentConfig),
  };
  workerScope.postMessage(message, [
    frame.positions.buffer as ArrayBuffer,
    frame.velocities.buffer as ArrayBuffer,
    frame.masses.buffer as ArrayBuffer,
    frame.density.buffer as ArrayBuffer,
    frame.internalEnergy.buffer as ArrayBuffer,
    frame.particleTypes.buffer as ArrayBuffer,
  ]);
}

function initialize(config: SimulationConfig): void {
  currentConfig = sanitizeConfig(config);
  engine = createEngine(currentConfig);
  engine.initialize();
  currentConfig.particleCount = engine.config.particleCount;
  postFrame(0);
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  try {
    const request = event.data;
    switch (request.type) {
      case 'init':
        initialize(request.config);
        break;
      case 'update-config':
        initialize(request.config);
        break;
      case 'reset':
        if (currentConfig) initialize(currentConfig);
        break;
      case 'step': {
        if (!engine) throw new Error('Simulation engine has not been initialized.');
        const start = performance.now();
        const steps = Math.max(1, Math.min(200, Math.round(request.steps)));
        for (let i = 0; i < steps; i += 1) {
          if (engine.step() <= 0) break;
        }
        postFrame(performance.now() - start);
        break;
      }
    }
  } catch (error) {
    const base: WorkerErrorMessage = {
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    };
    if (error instanceof Error && error.stack) base.stack = error.stack;
    workerScope.postMessage(base);
  }
};
