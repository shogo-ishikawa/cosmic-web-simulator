import type { BoundaryMode, Dimension } from '../core/types.js';
import { cubicSplineKernel, cubicSplineKernelDerivative } from './kernel.js';
import { NeighborGrid } from './neighborGrid.js';

export interface SphKernelOptions {
  dimension: Dimension;
  boundary: BoundaryMode;
  boxSize: number;
  smoothingLength: number;
  viscosityAlpha: number;
  viscosityBeta: number;
}

export interface SphDensityRangeResult {
  startIndex: number;
  density: Float64Array;
  neighborCounts: Uint16Array;
}

export interface SphHydroRangeResult {
  startIndex: number;
  acceleration: Float64Array;
  internalEnergyRate: Float64Array;
  divergence: Float64Array;
  maximumSignalSpeed: number;
}

export function computeSphDensityRange(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: SphKernelOptions,
  startIndex: number,
  endIndex: number,
): SphDensityRangeResult {
  const start = Math.max(0, Math.min(count, Math.round(startIndex)));
  const end = Math.max(start, Math.min(count, Math.round(endIndex)));
  const density = new Float64Array(end - start);
  const neighborCounts = new Uint16Array(end - start);
  const h = options.smoothingLength;
  const supportRadius = 2 * h;
  const grid = new NeighborGrid(
    positions,
    count,
    options.dimension,
    options.boundary,
    options.boxSize,
    supportRadius,
  );

  for (let i = start; i < end; i += 1) {
    let value = 0;
    let neighbors = 0;
    grid.forEachNeighbor(i, (j, dx, dy, dz) => {
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance >= supportRadius) return;
      value += (masses[j] ?? 0) * cubicSplineKernel(distance, h, options.dimension);
      neighbors += 1;
    });
    density[i - start] = Math.max(value, 1e-10);
    neighborCounts[i - start] = Math.min(neighbors, 65535);
  }
  return { startIndex: start, density, neighborCounts };
}

export function computeSphHydroRange(
  positions: Float64Array,
  velocities: Float64Array,
  masses: Float64Array,
  density: Float64Array,
  pressure: Float64Array,
  soundSpeed: Float64Array,
  count: number,
  options: SphKernelOptions,
  startIndex: number,
  endIndex: number,
): SphHydroRangeResult {
  const start = Math.max(0, Math.min(count, Math.round(startIndex)));
  const end = Math.max(start, Math.min(count, Math.round(endIndex)));
  const acceleration = new Float64Array(3 * (end - start));
  const internalEnergyRate = new Float64Array(end - start);
  const divergence = new Float64Array(end - start);
  const h = options.smoothingLength;
  const supportRadius = 2 * h;
  const grid = new NeighborGrid(
    positions,
    count,
    options.dimension,
    options.boundary,
    options.boxSize,
    supportRadius,
  );
  let maximumSignalSpeed = 0;

  for (let i = start; i < end; i += 1) {
    const io = 3 * i;
    const outputOffset = 3 * (i - start);
    const vix = velocities[io] ?? 0;
    const viy = velocities[io + 1] ?? 0;
    const viz = velocities[io + 2] ?? 0;
    let aix = 0;
    let aiy = 0;
    let aiz = 0;
    let du = 0;
    let divV = 0;

    grid.forEachNeighbor(i, (j, dx, dy, dz) => {
      if (j === i) return;
      const distance2 = dx * dx + dy * dy + dz * dz;
      const distance = Math.sqrt(distance2);
      if (distance <= 1e-12 || distance >= supportRadius) return;

      const derivative = cubicSplineKernelDerivative(distance, h, options.dimension);
      const gradientX = (-derivative * dx) / distance;
      const gradientY = (-derivative * dy) / distance;
      const gradientZ = options.dimension === 3 ? (-derivative * dz) / distance : 0;
      const jo = 3 * j;
      const velocityDifferenceX = vix - (velocities[jo] ?? 0);
      const velocityDifferenceY = viy - (velocities[jo + 1] ?? 0);
      const velocityDifferenceZ = viz - (velocities[jo + 2] ?? 0);
      const approach =
        -dx * velocityDifferenceX - dy * velocityDifferenceY - dz * velocityDifferenceZ;
      const approachingSpeed = Math.max(0, -approach / distance);
      const pairSignalSpeed =
        (soundSpeed[i] ?? 0) +
        (soundSpeed[j] ?? 0) +
        options.viscosityBeta * approachingSpeed;
      maximumSignalSpeed = Math.max(maximumSignalSpeed, pairSignalSpeed);

      const rhoi = Math.max(density[i] ?? 0, 1e-10);
      const rhoj = Math.max(density[j] ?? 0, 1e-10);
      let artificialViscosity = 0;
      if (approach < 0 && options.viscosityAlpha > 0) {
        const mu = (h * approach) / (distance2 + 0.01 * h * h);
        const meanSoundSpeed = 0.5 * ((soundSpeed[i] ?? 0) + (soundSpeed[j] ?? 0));
        const meanDensity = 0.5 * (rhoi + rhoj);
        artificialViscosity =
          (-options.viscosityAlpha * meanSoundSpeed * mu + options.viscosityBeta * mu * mu) /
          Math.max(meanDensity, 1e-10);
      }

      const common =
        (pressure[i] ?? 0) / (rhoi * rhoi) +
        (pressure[j] ?? 0) / (rhoj * rhoj) +
        artificialViscosity;
      const mj = masses[j] ?? 0;
      aix -= mj * common * gradientX;
      aiy -= mj * common * gradientY;
      aiz -= mj * common * gradientZ;
      const velocityDotGradient =
        velocityDifferenceX * gradientX +
        velocityDifferenceY * gradientY +
        velocityDifferenceZ * gradientZ;
      du += 0.5 * mj * common * velocityDotGradient;
      divV -= (mj / rhoj) * velocityDotGradient;
    });

    acceleration[outputOffset] = aix;
    acceleration[outputOffset + 1] = aiy;
    acceleration[outputOffset + 2] = options.dimension === 3 ? aiz : 0;
    internalEnergyRate[i - start] = du;
    divergence[i - start] = divV;
  }

  return { startIndex: start, acceleration, internalEnergyRate, divergence, maximumSignalSpeed };
}
