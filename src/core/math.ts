import type { BoundaryMode, Dimension } from './types.js';

export const EPSILON = 1e-12;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function vectorMagnitude(x: number, y: number, z = 0): number {
  return Math.sqrt(x * x + y * y + z * z);
}

export function minimumImage(delta: number, boxSize: number): number {
  if (delta > boxSize / 2) return delta - boxSize;
  if (delta < -boxSize / 2) return delta + boxSize;
  return delta;
}

export function wrapCoordinate(value: number, halfBox: number): number {
  const boxSize = 2 * halfBox;
  let wrapped = value;
  while (wrapped >= halfBox) wrapped -= boxSize;
  while (wrapped < -halfBox) wrapped += boxSize;
  return wrapped;
}

export function applyBoundary(
  positions: Float64Array,
  velocities: Float64Array,
  count: number,
  dimension: Dimension,
  boxSize: number,
  boundary: BoundaryMode,
): void {
  if (boundary === 'open') return;
  const half = boxSize / 2;

  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    for (let axis = 0; axis < dimension; axis += 1) {
      const index = offset + axis;
      const position = positions[index] ?? 0;
      if (boundary === 'periodic') {
        positions[index] = wrapCoordinate(position, half);
      } else {
        let reflectedPosition = position;
        let reflectedVelocity = velocities[index] ?? 0;
        while (reflectedPosition > half || reflectedPosition < -half) {
          if (reflectedPosition > half) {
            reflectedPosition = 2 * half - reflectedPosition;
            reflectedVelocity *= -1;
          } else if (reflectedPosition < -half) {
            reflectedPosition = -2 * half - reflectedPosition;
            reflectedVelocity *= -1;
          }
        }
        positions[index] = reflectedPosition;
        velocities[index] = reflectedVelocity;
      }
    }

    if (dimension === 2) {
      positions[offset + 2] = 0;
      velocities[offset + 2] = 0;
    }
  }
}

export function subtractCenterOfMassVelocity(
  velocities: Float64Array,
  masses: Float64Array,
  count: number,
  dimension: Dimension,
): void {
  let totalMass = 0;
  const mean = [0, 0, 0];
  for (let i = 0; i < count; i += 1) {
    const mass = masses[i] ?? 0;
    totalMass += mass;
    const offset = 3 * i;
    for (let axis = 0; axis < dimension; axis += 1) {
      mean[axis] = (mean[axis] ?? 0) + mass * (velocities[offset + axis] ?? 0);
    }
  }
  if (totalMass <= 0) return;
  for (let axis = 0; axis < dimension; axis += 1) mean[axis] = (mean[axis] ?? 0) / totalMass;
  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    for (let axis = 0; axis < dimension; axis += 1) {
      velocities[offset + axis] = (velocities[offset + axis] ?? 0) - (mean[axis] ?? 0);
    }
  }
}

export function subtractCenterOfMassPosition(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  dimension: Dimension,
): void {
  let totalMass = 0;
  const mean = [0, 0, 0];
  for (let i = 0; i < count; i += 1) {
    const mass = masses[i] ?? 0;
    totalMass += mass;
    const offset = 3 * i;
    for (let axis = 0; axis < dimension; axis += 1) {
      mean[axis] = (mean[axis] ?? 0) + mass * (positions[offset + axis] ?? 0);
    }
  }
  if (totalMass <= 0) return;
  for (let axis = 0; axis < dimension; axis += 1) mean[axis] = (mean[axis] ?? 0) / totalMass;
  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    for (let axis = 0; axis < dimension; axis += 1) {
      positions[offset + axis] = (positions[offset + axis] ?? 0) - (mean[axis] ?? 0);
    }
  }
}

export function percentile(values: Float32Array, fraction: number): number {
  if (values.length === 0) return 0;
  const finite = Array.from(values).filter(Number.isFinite).sort((a, b) => a - b);
  if (finite.length === 0) return 0;
  const index = clamp(Math.round((finite.length - 1) * fraction), 0, finite.length - 1);
  return finite[index] ?? 0;
}
