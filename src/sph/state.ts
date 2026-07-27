import type { Dimension } from '../core/types.js';

export interface SphInitialState {
  positions: Float64Array;
  velocities: Float64Array;
  masses: Float64Array;
  internalEnergy: Float64Array;
  particleTypes: Uint8Array;
  dimension: Dimension;
  boxSize: number;
  actualCount: number;
  suggestedSmoothingLength: number;
}

export class SphState {
  public positions: Float64Array;
  public velocities: Float64Array;
  public masses: Float64Array;
  public internalEnergy: Float64Array;
  public particleTypes: Uint8Array;
  public density: Float64Array;
  public pressure: Float64Array;
  public soundSpeed: Float64Array;
  public divergence: Float64Array;
  public count: number;

  public constructor(initial: SphInitialState) {
    this.positions = initial.positions;
    this.velocities = initial.velocities;
    this.masses = initial.masses;
    this.internalEnergy = initial.internalEnergy;
    this.particleTypes = initial.particleTypes;
    this.count = initial.actualCount;
    this.density = new Float64Array(this.count);
    this.pressure = new Float64Array(this.count);
    this.soundSpeed = new Float64Array(this.count);
    this.divergence = new Float64Array(this.count);
  }
}
