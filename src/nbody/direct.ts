import { minimumImage } from '../core/math.js';
import type { BoundaryMode, Dimension, GravityLaw } from '../core/types.js';

export interface DirectGravityOptions {
  dimension: Dimension;
  boundary: BoundaryMode;
  boxSize: number;
  gravityLaw: GravityLaw;
  gravityConstant: number;
  softening: number;
}

export interface ForceResult {
  accelerations: Float64Array;
  maximumAcceleration: number;
}

/**
 * Computes a disjoint range of the upper-triangular pair matrix. The returned
 * array has the full particle length so partial results can be reduced without
 * atomics or shared memory.
 */
export function computeDirectGravityPairRange(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: DirectGravityOptions,
  startI: number,
  endI: number,
): Float64Array {
  const accelerations = new Float64Array(3 * count);
  const eps2 = options.softening * options.softening;
  const periodic = options.boundary === 'periodic';
  const dimension = options.dimension;
  const start = Math.max(0, Math.min(count, Math.round(startI)));
  const end = Math.max(start, Math.min(count, Math.round(endI)));

  for (let i = start; i < end; i += 1) {
    const io = 3 * i;
    const mi = masses[i] ?? 0;
    for (let j = i + 1; j < count; j += 1) {
      const jo = 3 * j;
      const mj = masses[j] ?? 0;
      let dx = (positions[jo] ?? 0) - (positions[io] ?? 0);
      let dy = (positions[jo + 1] ?? 0) - (positions[io + 1] ?? 0);
      let dz = dimension === 3 ? (positions[jo + 2] ?? 0) - (positions[io + 2] ?? 0) : 0;
      if (periodic) {
        dx = minimumImage(dx, options.boxSize);
        dy = minimumImage(dy, options.boxSize);
        if (dimension === 3) dz = minimumImage(dz, options.boxSize);
      }

      const r2 = dx * dx + dy * dy + dz * dz + eps2;
      if (r2 <= 0) continue;
      const factor =
        options.gravityLaw === 'poisson-2d-log'
          ? options.gravityConstant / r2
          : options.gravityConstant / (r2 * Math.sqrt(r2));

      accelerations[io] = (accelerations[io] ?? 0) + factor * mj * dx;
      accelerations[io + 1] = (accelerations[io + 1] ?? 0) + factor * mj * dy;
      accelerations[io + 2] = (accelerations[io + 2] ?? 0) + factor * mj * dz;
      accelerations[jo] = (accelerations[jo] ?? 0) - factor * mi * dx;
      accelerations[jo + 1] = (accelerations[jo + 1] ?? 0) - factor * mi * dy;
      accelerations[jo + 2] = (accelerations[jo + 2] ?? 0) - factor * mi * dz;
    }
  }
  return accelerations;
}

export function computeDirectGravity(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: DirectGravityOptions,
  output?: Float64Array,
): ForceResult {
  const accelerations = output && output.length === 3 * count ? output : new Float64Array(3 * count);
  accelerations.fill(0);
  const eps2 = options.softening * options.softening;
  const periodic = options.boundary === 'periodic';
  const dimension = options.dimension;

  for (let i = 0; i < count; i += 1) {
    const io = 3 * i;
    const mi = masses[i] ?? 0;
    for (let j = i + 1; j < count; j += 1) {
      const jo = 3 * j;
      const mj = masses[j] ?? 0;
      let dx = (positions[jo] ?? 0) - (positions[io] ?? 0);
      let dy = (positions[jo + 1] ?? 0) - (positions[io + 1] ?? 0);
      let dz = dimension === 3 ? (positions[jo + 2] ?? 0) - (positions[io + 2] ?? 0) : 0;
      if (periodic) {
        dx = minimumImage(dx, options.boxSize);
        dy = minimumImage(dy, options.boxSize);
        if (dimension === 3) dz = minimumImage(dz, options.boxSize);
      }

      const r2 = dx * dx + dy * dy + dz * dz + eps2;
      if (r2 <= 0) continue;
      const factor =
        options.gravityLaw === 'poisson-2d-log'
          ? options.gravityConstant / r2
          : options.gravityConstant / (r2 * Math.sqrt(r2));

      const aix = factor * mj * dx;
      const aiy = factor * mj * dy;
      const aiz = factor * mj * dz;
      const ajx = factor * mi * dx;
      const ajy = factor * mi * dy;
      const ajz = factor * mi * dz;

      accelerations[io] = (accelerations[io] ?? 0) + aix;
      accelerations[io + 1] = (accelerations[io + 1] ?? 0) + aiy;
      accelerations[io + 2] = (accelerations[io + 2] ?? 0) + aiz;
      accelerations[jo] = (accelerations[jo] ?? 0) - ajx;
      accelerations[jo + 1] = (accelerations[jo + 1] ?? 0) - ajy;
      accelerations[jo + 2] = (accelerations[jo + 2] ?? 0) - ajz;
    }
  }

  let maximumAcceleration = 0;
  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    const ax = accelerations[offset] ?? 0;
    const ay = accelerations[offset + 1] ?? 0;
    const az = accelerations[offset + 2] ?? 0;
    maximumAcceleration = Math.max(maximumAcceleration, Math.sqrt(ax * ax + ay * ay + az * az));
  }

  return { accelerations, maximumAcceleration };
}

export function computePairPotentialEnergy(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: DirectGravityOptions,
): number {
  const eps2 = options.softening * options.softening;
  const periodic = options.boundary === 'periodic';
  const referenceLength2 = Math.max(options.boxSize * options.boxSize, 1e-12);
  let potential = 0;

  for (let i = 0; i < count; i += 1) {
    const io = 3 * i;
    for (let j = i + 1; j < count; j += 1) {
      const jo = 3 * j;
      let dx = (positions[jo] ?? 0) - (positions[io] ?? 0);
      let dy = (positions[jo + 1] ?? 0) - (positions[io + 1] ?? 0);
      let dz = options.dimension === 3 ? (positions[jo + 2] ?? 0) - (positions[io + 2] ?? 0) : 0;
      if (periodic) {
        dx = minimumImage(dx, options.boxSize);
        dy = minimumImage(dy, options.boxSize);
        if (options.dimension === 3) dz = minimumImage(dz, options.boxSize);
      }
      const r2 = dx * dx + dy * dy + dz * dz + eps2;
      const pairMass = (masses[i] ?? 0) * (masses[j] ?? 0);
      if (options.gravityLaw === 'poisson-2d-log') {
        potential += 0.5 * options.gravityConstant * pairMass * Math.log(r2 / referenceLength2);
      } else {
        potential -= options.gravityConstant * pairMass / Math.sqrt(r2);
      }
    }
  }
  return potential;
}
