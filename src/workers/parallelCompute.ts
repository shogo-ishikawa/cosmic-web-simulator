/// <reference lib="webworker" />

import {
  prepareSphThermodynamics,
  SerialComputeBackend,
  type BarnesHutResult,
  type ComputeBackend,
  type SphHydrodynamicsInput,
  type SphHydrodynamicsResult,
} from '../core/compute.js';
import { vectorMagnitude } from '../core/math.js';
import type { EngineRuntimeInfo } from '../core/types.js';
import type { BarnesHutOptions } from '../nbody/barnesHut.js';
import type { DirectGravityOptions, ForceResult } from '../nbody/direct.js';

interface WorkRange {
  startIndex: number;
  endIndex: number;
}

interface KernelTaskBase {
  id: number;
  type: string;
  startIndex: number;
  endIndex: number;
  count: number;
}

type KernelTask = KernelTaskBase & Record<string, unknown>;

interface KernelErrorResponse {
  id: number;
  type: 'error';
  message: string;
  stack?: string;
}

interface DirectResponse {
  id: number;
  type: 'direct-gravity';
  accelerations: Float64Array;
}

interface BarnesHutResponse {
  id: number;
  type: 'barnes-hut';
  startIndex: number;
  accelerations: Float64Array;
  maximumAcceleration: number;
  nodeCount: number;
}

interface SphDensityResponse {
  id: number;
  type: 'sph-density';
  startIndex: number;
  density: Float64Array;
  neighborCounts: Uint16Array;
}

interface SphHydroResponse {
  id: number;
  type: 'sph-hydro';
  startIndex: number;
  acceleration: Float64Array;
  internalEnergyRate: Float64Array;
  divergence: Float64Array;
  maximumSignalSpeed: number;
}

type KernelResponse =
  | KernelErrorResponse
  | DirectResponse
  | BarnesHutResponse
  | SphDensityResponse
  | SphHydroResponse;

interface PendingTask {
  resolve: (response: KernelResponse) => void;
  reject: (error: Error) => void;
}

class KernelWorkerPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<number, PendingTask>();
  private nextId = 1;
  private disposed = false;

  public constructor(workerCount: number) {
    for (let i = 0; i < workerCount; i += 1) {
      const worker = new Worker(new URL('./kernel.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<KernelResponse>) => this.handleMessage(event.data);
      worker.onerror = (event: ErrorEvent) => {
        this.rejectAll(new Error(event.message || 'Parallel compute Worker failed.'));
      };
      worker.onmessageerror = () => {
        this.rejectAll(new Error('Parallel compute Worker returned an unreadable message.'));
      };
      this.workers.push(worker);
    }
  }

  public get size(): number {
    return this.workers.length;
  }

  private handleMessage(response: KernelResponse): void {
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    if (response.type === 'error') {
      pending.reject(new Error(response.stack ? `${response.message}\n${response.stack}` : response.message));
    } else {
      pending.resolve(response);
    }
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  public async run(tasks: Array<Omit<KernelTask, 'id'>>): Promise<KernelResponse[]> {
    if (this.disposed) throw new Error('Parallel compute pool has been disposed.');
    if (tasks.length > this.workers.length) throw new Error('More parallel tasks than available Workers.');
    return Promise.all(
      tasks.map((task, index) => {
        const worker = this.workers[index];
        if (!worker) return Promise.reject(new Error('Parallel compute Worker is unavailable.'));
        const id = this.nextId++;
        const message = { ...task, id } as KernelTask;
        return new Promise<KernelResponse>((resolve, reject) => {
          this.pending.set(id, { resolve, reject });
          try {
            worker.postMessage(message);
          } catch (error) {
            this.pending.delete(id);
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        });
      }),
    );
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectAll(new Error('Parallel compute pool was disposed.'));
    for (const worker of this.workers) worker.terminate();
    this.workers.length = 0;
  }
}

function equalRanges(count: number, workers: number): WorkRange[] {
  const ranges: WorkRange[] = [];
  const taskCount = Math.max(1, Math.min(workers, count));
  for (let index = 0; index < taskCount; index += 1) {
    const startIndex = Math.floor((index * count) / taskCount);
    const endIndex = Math.floor(((index + 1) * count) / taskCount);
    if (endIndex > startIndex) ranges.push({ startIndex, endIndex });
  }
  return ranges;
}

function cumulativePairsBefore(i: number, count: number): number {
  return (i * (2 * count - i - 1)) / 2;
}

function pairBalancedRanges(count: number, workers: number): WorkRange[] {
  if (count <= 1) return [{ startIndex: 0, endIndex: count }];
  const taskCount = Math.max(1, Math.min(workers, count - 1));
  const totalPairs = (count * (count - 1)) / 2;
  const boundaries: number[] = [0];
  for (let k = 1; k < taskCount; k += 1) {
    const target = (k * totalPairs) / taskCount;
    let low = boundaries[boundaries.length - 1] ?? 0;
    let high = count - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (cumulativePairsBefore(mid, count) < target) low = mid + 1;
      else high = mid;
    }
    boundaries.push(low);
  }
  boundaries.push(count);
  const ranges: WorkRange[] = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const startIndex = boundaries[i] ?? 0;
    const endIndex = boundaries[i + 1] ?? count;
    if (endIndex > startIndex) ranges.push({ startIndex, endIndex });
  }
  return ranges;
}

export class ParallelComputeBackend implements ComputeBackend {
  private readonly serial = new SerialComputeBackend();
  private pool: KernelWorkerPool | null = null;
  private activeComputeWorkers = 1;
  private fallbackReason: string | null = null;

  public constructor(requestedComputeWorkers: number) {
    const requested = Math.max(1, Math.round(requestedComputeWorkers));
    if (requested <= 1) return;
    try {
      this.pool = new KernelWorkerPool(requested);
      this.activeComputeWorkers = this.pool.size;
    } catch (error) {
      this.pool?.dispose();
      this.pool = null;
      this.activeComputeWorkers = 1;
      this.fallbackReason = `複数Workerを開始できなかったためsingle Workerへfallbackしました: ${
        error instanceof Error ? error.message : String(error)
      }`;
    }
  }

  private async withFallback<T>(parallel: () => Promise<T>, serial: () => Promise<T>): Promise<T> {
    if (!this.pool || this.activeComputeWorkers <= 1) return serial();
    try {
      return await parallel();
    } catch (error) {
      this.fallbackReason = `並列kernelでエラーが発生したためsingle Workerへfallbackしました: ${
        error instanceof Error ? error.message : String(error)
      }`;
      this.pool.dispose();
      this.pool = null;
      this.activeComputeWorkers = 1;
      return serial();
    }
  }

  public async computeDirectGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: DirectGravityOptions,
    output?: Float64Array,
  ): Promise<ForceResult> {
    return this.withFallback(
      async () => {
        const pool = this.pool;
        if (!pool) throw new Error('Parallel compute pool is unavailable.');
        const ranges = pairBalancedRanges(count, pool.size);
        const tasks = ranges.map((range) => ({
          type: 'direct-gravity',
          startIndex: range.startIndex,
          endIndex: range.endIndex,
          count,
          positions,
          masses,
          options,
        }));
        const responses = await pool.run(tasks);
        const accelerations = output?.length === 3 * count ? output : new Float64Array(3 * count);
        accelerations.fill(0);
        for (const response of responses) {
          if (response.type !== 'direct-gravity') throw new Error('Unexpected direct-gravity Worker response.');
          const partial = response.accelerations;
          for (let i = 0; i < accelerations.length; i += 1) {
            accelerations[i] = (accelerations[i] ?? 0) + (partial[i] ?? 0);
          }
        }
        let maximumAcceleration = 0;
        for (let i = 0; i < count; i += 1) {
          const offset = 3 * i;
          maximumAcceleration = Math.max(
            maximumAcceleration,
            vectorMagnitude(
              accelerations[offset] ?? 0,
              accelerations[offset + 1] ?? 0,
              accelerations[offset + 2] ?? 0,
            ),
          );
        }
        return { accelerations, maximumAcceleration };
      },
      () => this.serial.computeDirectGravity(positions, masses, count, options, output),
    );
  }

  public async computeBarnesHutGravity(
    positions: Float64Array,
    masses: Float64Array,
    count: number,
    options: BarnesHutOptions,
    output?: Float64Array,
  ): Promise<BarnesHutResult> {
    return this.withFallback(
      async () => {
        const pool = this.pool;
        if (!pool) throw new Error('Parallel compute pool is unavailable.');
        const ranges = equalRanges(count, pool.size);
        const responses = await pool.run(
          ranges.map((range) => ({
            type: 'barnes-hut',
            startIndex: range.startIndex,
            endIndex: range.endIndex,
            count,
            positions,
            masses,
            options,
          })),
        );
        const accelerations = output?.length === 3 * count ? output : new Float64Array(3 * count);
        accelerations.fill(0);
        let maximumAcceleration = 0;
        let nodeCount = 0;
        for (const response of responses) {
          if (response.type !== 'barnes-hut') throw new Error('Unexpected Barnes–Hut Worker response.');
          accelerations.set(response.accelerations, 3 * response.startIndex);
          maximumAcceleration = Math.max(maximumAcceleration, response.maximumAcceleration);
          nodeCount = Math.max(nodeCount, response.nodeCount);
        }
        return { accelerations, maximumAcceleration, nodeCount };
      },
      () => this.serial.computeBarnesHutGravity(positions, masses, count, options, output),
    );
  }

  public async computeSphHydrodynamics(input: SphHydrodynamicsInput): Promise<SphHydrodynamicsResult> {
    return this.withFallback(
      async () => {
        const pool = this.pool;
        if (!pool) throw new Error('Parallel compute pool is unavailable.');
        const ranges = equalRanges(input.count, pool.size);
        const densityResponses = await pool.run(
          ranges.map((range) => ({
            type: 'sph-density',
            startIndex: range.startIndex,
            endIndex: range.endIndex,
            count: input.count,
            positions: input.positions,
            masses: input.masses,
            options: input.options,
          })),
        );
        const density = new Float64Array(input.count);
        const neighborCounts = new Uint16Array(input.count);
        for (const response of densityResponses) {
          if (response.type !== 'sph-density') throw new Error('Unexpected SPH density Worker response.');
          density.set(response.density, response.startIndex);
          neighborCounts.set(response.neighborCounts, response.startIndex);
        }

        const thermodynamics = prepareSphThermodynamics(input, density, neighborCounts);
        const hydroResponses = await pool.run(
          ranges.map((range) => ({
            type: 'sph-hydro',
            startIndex: range.startIndex,
            endIndex: range.endIndex,
            count: input.count,
            positions: input.positions,
            velocities: input.velocities,
            masses: input.masses,
            density,
            pressure: thermodynamics.pressure,
            soundSpeed: thermodynamics.soundSpeed,
            options: input.options,
          })),
        );
        const acceleration = new Float64Array(3 * input.count);
        const internalEnergyRate = new Float64Array(input.count);
        const divergence = new Float64Array(input.count);
        let maximumSignalSpeed = thermodynamics.maximumBaseSignalSpeed;
        for (const response of hydroResponses) {
          if (response.type !== 'sph-hydro') throw new Error('Unexpected SPH hydro Worker response.');
          acceleration.set(response.acceleration, 3 * response.startIndex);
          internalEnergyRate.set(response.internalEnergyRate, response.startIndex);
          divergence.set(response.divergence, response.startIndex);
          maximumSignalSpeed = Math.max(maximumSignalSpeed, response.maximumSignalSpeed);
        }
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
          cflTimeStep:
            maximumSignalSpeed > 0
              ? (input.cfl * input.options.smoothingLength) / maximumSignalSpeed
              : Number.POSITIVE_INFINITY,
        };
      },
      () => this.serial.computeSphHydrodynamics(input),
    );
  }

  public getRuntimeInfo(): EngineRuntimeInfo {
    return {
      activeComputeWorkers: this.activeComputeWorkers,
      executionMode:
        this.activeComputeWorkers > 1
          ? `${this.activeComputeWorkers} parallel compute Workers`
          : 'single coordinator Worker',
      fallbackReason: this.fallbackReason,
    };
  }

  public dispose(): void {
    this.pool?.dispose();
    this.pool = null;
    this.activeComputeWorkers = 1;
    this.serial.dispose();
  }
}
