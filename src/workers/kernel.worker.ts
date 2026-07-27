/// <reference lib="webworker" />

import { computeBarnesHutGravityRange, type BarnesHutOptions } from '../nbody/barnesHut.js';
import {
  computeDirectGravityPairRange,
  type DirectGravityOptions,
} from '../nbody/direct.js';
import {
  computeSphDensityRange,
  computeSphHydroRange,
  type SphKernelOptions,
} from '../sph/parallelKernels.js';

interface BaseTask {
  id: number;
  startIndex: number;
  endIndex: number;
  count: number;
}

interface DirectTask extends BaseTask {
  type: 'direct-gravity';
  positions: Float64Array;
  masses: Float64Array;
  options: DirectGravityOptions;
}

interface BarnesHutTask extends BaseTask {
  type: 'barnes-hut';
  positions: Float64Array;
  masses: Float64Array;
  options: BarnesHutOptions;
}

interface SphDensityTask extends BaseTask {
  type: 'sph-density';
  positions: Float64Array;
  masses: Float64Array;
  options: SphKernelOptions;
}

interface SphHydroTask extends BaseTask {
  type: 'sph-hydro';
  positions: Float64Array;
  velocities: Float64Array;
  masses: Float64Array;
  density: Float64Array;
  pressure: Float64Array;
  soundSpeed: Float64Array;
  options: SphKernelOptions;
}

type KernelTask = DirectTask | BarnesHutTask | SphDensityTask | SphHydroTask;
const scope = self as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<KernelTask>) => {
  const task = event.data;
  try {
    switch (task.type) {
      case 'direct-gravity': {
        const accelerations = computeDirectGravityPairRange(
          task.positions,
          task.masses,
          task.count,
          task.options,
          task.startIndex,
          task.endIndex,
        );
        scope.postMessage(
          { id: task.id, type: task.type, accelerations },
          [accelerations.buffer as ArrayBuffer],
        );
        break;
      }
      case 'barnes-hut': {
        const result = computeBarnesHutGravityRange(
          task.positions,
          task.masses,
          task.count,
          task.options,
          task.startIndex,
          task.endIndex,
        );
        scope.postMessage(
          {
            id: task.id,
            type: task.type,
            startIndex: result.startIndex,
            accelerations: result.accelerations,
            maximumAcceleration: result.maximumAcceleration,
            nodeCount: result.nodeCount,
          },
          [result.accelerations.buffer as ArrayBuffer],
        );
        break;
      }
      case 'sph-density': {
        const result = computeSphDensityRange(
          task.positions,
          task.masses,
          task.count,
          task.options,
          task.startIndex,
          task.endIndex,
        );
        scope.postMessage(
          {
            id: task.id,
            type: task.type,
            startIndex: result.startIndex,
            density: result.density,
            neighborCounts: result.neighborCounts,
          },
          [result.density.buffer as ArrayBuffer, result.neighborCounts.buffer as ArrayBuffer],
        );
        break;
      }
      case 'sph-hydro': {
        const result = computeSphHydroRange(
          task.positions,
          task.velocities,
          task.masses,
          task.density,
          task.pressure,
          task.soundSpeed,
          task.count,
          task.options,
          task.startIndex,
          task.endIndex,
        );
        scope.postMessage(
          {
            id: task.id,
            type: task.type,
            startIndex: result.startIndex,
            acceleration: result.acceleration,
            internalEnergyRate: result.internalEnergyRate,
            divergence: result.divergence,
            maximumSignalSpeed: result.maximumSignalSpeed,
          },
          [result.acceleration.buffer as ArrayBuffer, result.internalEnergyRate.buffer as ArrayBuffer, result.divergence.buffer as ArrayBuffer],
        );
        break;
      }
    }
  } catch (error) {
    scope.postMessage({
      id: task.id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
  }
};
