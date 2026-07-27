import type { Dimension } from '../core/types.js';

function normalization(dimension: Dimension): number {
  return dimension === 3 ? 1 / Math.PI : 10 / (7 * Math.PI);
}

export function cubicSplineKernel(distance: number, smoothingLength: number, dimension: Dimension): number {
  if (smoothingLength <= 0) return 0;
  const q = distance / smoothingLength;
  if (q >= 2) return 0;
  const sigma = normalization(dimension) / smoothingLength ** dimension;
  if (q < 1) return sigma * (1 - 1.5 * q * q + 0.75 * q ** 3);
  return sigma * 0.25 * (2 - q) ** 3;
}

export function cubicSplineKernelDerivative(
  distance: number,
  smoothingLength: number,
  dimension: Dimension,
): number {
  if (smoothingLength <= 0 || distance <= 0) return 0;
  const q = distance / smoothingLength;
  if (q >= 2) return 0;
  const sigma = normalization(dimension) / smoothingLength ** (dimension + 1);
  if (q < 1) return sigma * (-3 * q + 2.25 * q * q);
  return -0.75 * sigma * (2 - q) ** 2;
}
