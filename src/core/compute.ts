import { vectorMagnitude } from './math.js';
import type { EngineRuntimeInfo, SphEquationOfState } from './types.js';
import { computeBarnesHutGravity, type BarnesHutOptions } from '../nbody/barnesHut.js';
import {
  computeDirectGravity,
  type DirectGravityOptions,
  type ForceResult,
} from '../nbody/direct.js';
import {
  computeSphDensityRange,
  computeSphHydroRange,
  type SphKernelOptions,
} from '../sph/parallelKernels.js';

export interface BarnesHutResult extends ForceResult {
  nodeCount: number;
}

export interface SphHydrodynamicsResult {
  density: Float64Array;
  pressure: Float64Array;
  soundSpeed: Float64Array;
  acceleration: Float64Array;
  internalEnergyRate: Float64Array;
  divergence: Float64Array;
  neighborCounts: Uint16Array;
  maximumAcceleration: number;
  maximumMachNumber: number;
  averageNeighbors: number;
  cflTimeStep: number;
}

export interface SphHydrodynamicsInput {
  positions: Float64Array;
  velocities: Float64Array;
  masses: Float64Array;
  internalEnergy: Float64Array;
  count: number;
  gamma: number;
  equationOfState: SphEquationOfState;
  liquidRestDensity: number;
  liquidSoundSpeed: number;
  liquidGamma: number;
  minimumInternalEnergy: number;
  cfl: number;
  options: SphKernelOptions;
}

export interface ComputeBackend {
  computeDirectGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: DirectGravityOptions,
    output?: Float64Array,
  ): Promise<ForceResult>;
  computeBarnesHutGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: BarnesHutOptions,
    output?: Float64Array,
  ): Promise<BarnesHutResult>;
  computeSphHydrodynamics(input: SphHydrodynamicsInput): Promise<SphHydrodynamicsResult>;
  getRuntimeInfo(): EngineRuntimeInfo;
  dispose(): void;
}

export function prepareSphThermodynamics(
  input: SphHydrodynamicsInput,
  density: Float64Array,
  neighborCounts: Uint16Array,
): {
  pressure: Float64Array;
  soundSpeed: Float64Array;
  maximumMachNumber: number;
  maximumBaseSignalSpeed: number;
  averageNeighbors: number;
} {
  const pressure = new Float64Array(input.count);
  const soundSpeed = new Float64Array(input.count);
  let maximumMachNumber = 0;
  let maximumBaseSignalSpeed = 0;
  let neighborTotal = 0;

  for (let i = 0; i < input.count; i += 1) {
    const rho = Math.max(density[i] ?? 0, 1e-10);
    const u = Math.max(input.internalEnergy[i] ?? 0, input.minimumInternalEnergy);
    input.internalEnergy[i] = u;
    let p: number;
    let cs: number;
    if (input.equationOfState === 'tait-liquid') {
      const rho0 = Math.max(input.liquidRestDensity, 1e-12);
      const gammaLiquid = Math.max(input.liquidGamma, 1.01);
      const c0 = Math.max(input.liquidSoundSpeed, 1e-6);
      const ratio = Math.max(rho / rho0, 1e-6);
      // Weakly-compressible Tait EOS. Negative tensile pressure is clipped for
      // this educational free-surface model to avoid an unphysical tensile instability.
      p = Math.max(0, (rho0 * c0 * c0 / gammaLiquid) * (ratio ** gammaLiquid - 1));
      cs = c0 * ratio ** ((gammaLiquid - 1) / 2);
    } else {
      p = (input.gamma - 1) * rho * u;
      cs = Math.sqrt(Math.max((input.gamma * p) / rho, 1e-12));
    }
    pressure[i] = p;
    soundSpeed[i] = cs;
    const offset = 3 * i;
    const speed = vectorMagnitude(
      input.velocities[offset] ?? 0,
      input.velocities[offset + 1] ?? 0,
      input.velocities[offset + 2] ?? 0,
    );
    maximumMachNumber = Math.max(maximumMachNumber, speed / Math.max(cs, 1e-12));
    maximumBaseSignalSpeed = Math.max(maximumBaseSignalSpeed, 2 * cs);
    neighborTotal += neighborCounts[i] ?? 0;
  }

  return {
    pressure,
    soundSpeed,
    maximumMachNumber,
    maximumBaseSignalSpeed,
    averageNeighbors: input.count > 0 ? neighborTotal / input.count : 0,
  };
}

export function finalizeSphHydrodynamics(
  input: SphHydrodynamicsInput,
  density: Float64Array,
  neighborCounts: Uint16Array,
  acceleration: Float64Array,
  internalEnergyRate: Float64Array,
  divergence: Float64Array,
  maximumHydroSignalSpeed: number,
): SphHydrodynamicsResult {
  const thermodynamics = prepareSphThermodynamics(input, density, neighborCounts);
  let maximumAcceleration = 0;
  for (let i = 0; i < input.count; i += 1) {
    const offset = 3 * i;
    maximumAcceleration = Math.max(
      maximumAcceleration,
      vectorMagnitude(
        acceleration[offset] ?? 0,
        acceleration[offset + 1] ?? 0,
        acceleration[offset + 2] ?? 0,
      ),
    );
  }
  const maximumSignalSpeed = Math.max(
    thermodynamics.maximumBaseSignalSpeed,
    maximumHydroSignalSpeed,
  );
  const cflTimeStep =
    maximumSignalSpeed > 0
      ? (input.cfl * input.options.smoothingLength) / maximumSignalSpeed
      : Number.POSITIVE_INFINITY;

  return {
    density,
    pressure: thermodynamics.pressure,
    soundSpeed: thermodynamics.soundSpeed,
    acceleration,
    internalEnergyRate,
    divergence,
    neighborCounts,
    maximumAcceleration,
    maximumMachNumber: thermodynamics.maximumMachNumber,
    averageNeighbors: thermodynamics.averageNeighbors,
    cflTimeStep,
  };
}

export class SerialComputeBackend implements ComputeBackend {
  public async computeDirectGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: DirectGravityOptions,
    output?: Float64Array,
  ): Promise<ForceResult> {
    return computeDirectGravity(positions, masses, count, options, output);
  }

  public async computeBarnesHutGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: BarnesHutOptions,
    output?: Float64Array,
  ): Promise<BarnesHutResult> {
    return computeBarnesHutGravity(positions, masses, count, options, output);
  }

  public async computeSphHydrodynamics(input: SphHydrodynamicsInput): Promise<SphHydrodynamicsResult> {
    const densityResult = computeSphDensityRange(
      input.positions,
      input.masses,
      input.count,
      input.options,
      0,
      input.count,
    );
    const thermodynamics = prepareSphThermodynamics(input, densityResult.density, densityResult.neighborCounts);
    const hydroResult = computeSphHydroRange(
      input.positions,
      input.velocities,
      input.masses,
      densityResult.density,
      thermodynamics.pressure,
      thermodynamics.soundSpeed,
      input.count,
      input.options,
      0,
      input.count,
    );

    let maximumAcceleration = 0;
    for (let i = 0; i < input.count; i += 1) {
      const offset = 3 * i;
      maximumAcceleration = Math.max(
        maximumAcceleration,
        vectorMagnitude(
          hydroResult.acceleration[offset] ?? 0,
          hydroResult.acceleration[offset + 1] ?? 0,
          hydroResult.acceleration[offset + 2] ?? 0,
        ),
      );
    }
    const maximumSignalSpeed = Math.max(
      thermodynamics.maximumBaseSignalSpeed,
      hydroResult.maximumSignalSpeed,
    );
    return {
      density: densityResult.density,
      pressure: thermodynamics.pressure,
      soundSpeed: thermodynamics.soundSpeed,
      acceleration: hydroResult.acceleration,
      internalEnergyRate: hydroResult.internalEnergyRate,
      divergence: hydroResult.divergence,
      neighborCounts: densityResult.neighborCounts,
      maximumAcceleration,
      maximumMachNumber: thermodynamics.maximumMachNumber,
      averageNeighbors: thermodynamics.averageNeighbors,
      cflTimeStep:
        maximumSignalSpeed > 0
          ? (input.cfl * input.options.smoothingLength) / maximumSignalSpeed
          : Number.POSITIVE_INFINITY,
    };
  }

  public getRuntimeInfo(): EngineRuntimeInfo {
    return {
      activeComputeWorkers: 1,
      executionMode: 'single coordinator Worker',
      fallbackReason: null,
    };
  }

  public dispose(): void {
    // No resources to release.
  }
}
