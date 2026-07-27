import type { Dimension } from '../core/types.js';

export interface NBodyInitialState {
  positions: Float64Array;
  velocities: Float64Array;
  masses: Float64Array;
  particleTypes: Uint8Array;
  dimension: Dimension;
  boxSize: number;
  actualCount: number;
  suggestedSmoothingLength?: number;
}

export class NBodyState {
  public positions: Float64Array;
  public velocities: Float64Array;
  public masses: Float64Array;
  public particleTypes: Uint8Array;
  public count: number;

  public constructor(initial: NBodyInitialState) {
    this.positions = initial.positions;
    this.velocities = initial.velocities;
    this.masses = initial.masses;
    this.particleTypes = initial.particleTypes;
    this.count = initial.actualCount;
  }

  public compact(alive: Uint8Array): void {
    let newCount = 0;
    for (let i = 0; i < this.count; i += 1) if ((alive[i] ?? 0) !== 0) newCount += 1;
    if (newCount === this.count) return;

    const positions = new Float64Array(3 * newCount);
    const velocities = new Float64Array(3 * newCount);
    const masses = new Float64Array(newCount);
    const types = new Uint8Array(newCount);
    let target = 0;
    for (let source = 0; source < this.count; source += 1) {
      if ((alive[source] ?? 0) === 0) continue;
      const sourceOffset = 3 * source;
      const targetOffset = 3 * target;
      positions[targetOffset] = this.positions[sourceOffset] ?? 0;
      positions[targetOffset + 1] = this.positions[sourceOffset + 1] ?? 0;
      positions[targetOffset + 2] = this.positions[sourceOffset + 2] ?? 0;
      velocities[targetOffset] = this.velocities[sourceOffset] ?? 0;
      velocities[targetOffset + 1] = this.velocities[sourceOffset + 1] ?? 0;
      velocities[targetOffset + 2] = this.velocities[sourceOffset + 2] ?? 0;
      masses[target] = this.masses[source] ?? 0;
      types[target] = this.particleTypes[source] ?? 0;
      target += 1;
    }

    this.positions = positions;
    this.velocities = velocities;
    this.masses = masses;
    this.particleTypes = types;
    this.count = newCount;
  }
}
