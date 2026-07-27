import { vectorMagnitude } from '../core/math.js';
import type { Dimension, GravityLaw } from '../core/types.js';

export interface ParticleMeshOptions {
  dimension: Dimension;
  boxSize: number;
  gridSize: number;
  gravityLaw: GravityLaw;
  gravityConstant: number;
}

export interface ParticleMeshResult {
  accelerations: Float64Array;
  particleDensity: Float64Array;
  maximumAcceleration: number;
  maximumDensity: number;
  meanDensity: number;
  maximumDensityRatio: number;
  densityContrastRms: number;
  totalMeshMass: number;
  meshCellCount: number;
}

function isPowerOfTwo(value: number): boolean {
  return value >= 2 && (value & (value - 1)) === 0;
}

function gridIndex(x: number, y: number, z: number, size: number): number {
  return x + size * (y + size * z);
}

function periodicGridCoordinate(position: number, boxSize: number, gridSize: number): {
  lower: number;
  upper: number;
  lowerWeight: number;
  upperWeight: number;
} {
  let coordinate = (position / boxSize + 0.5) * gridSize;
  coordinate -= Math.floor(coordinate / gridSize) * gridSize;
  const lower = Math.floor(coordinate) % gridSize;
  const upperWeight = coordinate - Math.floor(coordinate);
  return {
    lower,
    upper: (lower + 1) % gridSize,
    lowerWeight: 1 - upperWeight,
    upperWeight,
  };
}

/** In-place radix-2 FFT on one strided line. Forward transform uses exp(-ikx). */
export function fftRadix2Line(
  real: Float64Array,
  imaginary: Float64Array,
  offset: number,
  stride: number,
  length: number,
  inverse: boolean,
): void {
  if (!isPowerOfTwo(length)) throw new Error(`FFT length must be a power of two; received ${length}.`);
  if (real.length !== imaginary.length) throw new Error('FFT real and imaginary arrays must have equal length.');

  let reversed = 0;
  for (let index = 1; index < length; index += 1) {
    let bit = length >> 1;
    while ((reversed & bit) !== 0) {
      reversed ^= bit;
      bit >>= 1;
    }
    reversed ^= bit;
    if (index >= reversed) continue;
    const first = offset + index * stride;
    const second = offset + reversed * stride;
    const temporaryReal = real[first] ?? 0;
    const temporaryImaginary = imaginary[first] ?? 0;
    real[first] = real[second] ?? 0;
    imaginary[first] = imaginary[second] ?? 0;
    real[second] = temporaryReal;
    imaginary[second] = temporaryImaginary;
  }

  for (let blockLength = 2; blockLength <= length; blockLength *= 2) {
    const angle = (inverse ? 2 : -2) * Math.PI / blockLength;
    const baseReal = Math.cos(angle);
    const baseImaginary = Math.sin(angle);
    const half = blockLength / 2;
    for (let blockStart = 0; blockStart < length; blockStart += blockLength) {
      let weightReal = 1;
      let weightImaginary = 0;
      for (let position = 0; position < half; position += 1) {
        const evenIndex = offset + (blockStart + position) * stride;
        const oddIndex = offset + (blockStart + position + half) * stride;
        const oddReal = real[oddIndex] ?? 0;
        const oddImaginary = imaginary[oddIndex] ?? 0;
        const transformedReal = weightReal * oddReal - weightImaginary * oddImaginary;
        const transformedImaginary = weightReal * oddImaginary + weightImaginary * oddReal;
        const evenReal = real[evenIndex] ?? 0;
        const evenImaginary = imaginary[evenIndex] ?? 0;
        real[evenIndex] = evenReal + transformedReal;
        imaginary[evenIndex] = evenImaginary + transformedImaginary;
        real[oddIndex] = evenReal - transformedReal;
        imaginary[oddIndex] = evenImaginary - transformedImaginary;
        const nextWeightReal = weightReal * baseReal - weightImaginary * baseImaginary;
        weightImaginary = weightReal * baseImaginary + weightImaginary * baseReal;
        weightReal = nextWeightReal;
      }
    }
  }

  if (inverse) {
    for (let index = 0; index < length; index += 1) {
      const arrayIndex = offset + index * stride;
      real[arrayIndex] = (real[arrayIndex] ?? 0) / length;
      imaginary[arrayIndex] = (imaginary[arrayIndex] ?? 0) / length;
    }
  }
}

export function transformPeriodicMesh(
  real: Float64Array,
  imaginary: Float64Array,
  gridSize: number,
  dimension: Dimension,
  inverse: boolean,
): void {
  const expectedLength = dimension === 3 ? gridSize ** 3 : gridSize ** 2;
  if (real.length !== expectedLength || imaginary.length !== expectedLength) {
    throw new Error(`FFT mesh length mismatch: expected ${expectedLength}, got ${real.length}/${imaginary.length}.`);
  }

  const zCount = dimension === 3 ? gridSize : 1;
  for (let z = 0; z < zCount; z += 1) {
    for (let y = 0; y < gridSize; y += 1) {
      fftRadix2Line(real, imaginary, gridIndex(0, y, z, gridSize), 1, gridSize, inverse);
    }
  }
  for (let z = 0; z < zCount; z += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      fftRadix2Line(real, imaginary, gridIndex(x, 0, z, gridSize), gridSize, gridSize, inverse);
    }
  }
  if (dimension === 3) {
    const plane = gridSize * gridSize;
    for (let y = 0; y < gridSize; y += 1) {
      for (let x = 0; x < gridSize; x += 1) {
        fftRadix2Line(real, imaginary, gridIndex(x, y, 0, gridSize), plane, gridSize, inverse);
      }
    }
  }
}

export function depositCicMass(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  dimension: Dimension,
  boxSize: number,
  gridSize: number,
): { cellMass: Float64Array; totalMass: number } {
  const cells = dimension === 3 ? gridSize ** 3 : gridSize ** 2;
  const cellMass = new Float64Array(cells);
  let totalMass = 0;

  for (let particle = 0; particle < count; particle += 1) {
    const offset = 3 * particle;
    const x = periodicGridCoordinate(positions[offset] ?? 0, boxSize, gridSize);
    const y = periodicGridCoordinate(positions[offset + 1] ?? 0, boxSize, gridSize);
    const z =
      dimension === 3
        ? periodicGridCoordinate(positions[offset + 2] ?? 0, boxSize, gridSize)
        : { lower: 0, upper: 0, lowerWeight: 1, upperWeight: 0 };
    const mass = masses[particle] ?? 0;
    totalMass += mass;

    for (let zBit = 0; zBit < (dimension === 3 ? 2 : 1); zBit += 1) {
      const zIndex = zBit === 0 ? z.lower : z.upper;
      const zWeight = zBit === 0 ? z.lowerWeight : z.upperWeight;
      for (let yBit = 0; yBit < 2; yBit += 1) {
        const yIndex = yBit === 0 ? y.lower : y.upper;
        const yWeight = yBit === 0 ? y.lowerWeight : y.upperWeight;
        for (let xBit = 0; xBit < 2; xBit += 1) {
          const xIndex = xBit === 0 ? x.lower : x.upper;
          const xWeight = xBit === 0 ? x.lowerWeight : x.upperWeight;
          const index = gridIndex(xIndex, yIndex, zIndex, gridSize);
          cellMass[index] = (cellMass[index] ?? 0) + mass * xWeight * yWeight * zWeight;
        }
      }
    }
  }
  return { cellMass, totalMass };
}

function interpolateCicScalar(
  field: Float64Array,
  xPosition: number,
  yPosition: number,
  zPosition: number,
  dimension: Dimension,
  boxSize: number,
  gridSize: number,
): number {
  const x = periodicGridCoordinate(xPosition, boxSize, gridSize);
  const y = periodicGridCoordinate(yPosition, boxSize, gridSize);
  const z =
    dimension === 3
      ? periodicGridCoordinate(zPosition, boxSize, gridSize)
      : { lower: 0, upper: 0, lowerWeight: 1, upperWeight: 0 };
  let value = 0;
  for (let zBit = 0; zBit < (dimension === 3 ? 2 : 1); zBit += 1) {
    const zIndex = zBit === 0 ? z.lower : z.upper;
    const zWeight = zBit === 0 ? z.lowerWeight : z.upperWeight;
    for (let yBit = 0; yBit < 2; yBit += 1) {
      const yIndex = yBit === 0 ? y.lower : y.upper;
      const yWeight = yBit === 0 ? y.lowerWeight : y.upperWeight;
      for (let xBit = 0; xBit < 2; xBit += 1) {
        const xIndex = xBit === 0 ? x.lower : x.upper;
        const xWeight = xBit === 0 ? x.lowerWeight : x.upperWeight;
        value +=
          (field[gridIndex(xIndex, yIndex, zIndex, gridSize)] ?? 0) *
          xWeight *
          yWeight *
          zWeight;
      }
    }
  }
  return value;
}

export function computeParticleMeshGravity(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: ParticleMeshOptions,
  output?: Float64Array,
): ParticleMeshResult {
  const gridSize = Math.round(options.gridSize);
  if (!isPowerOfTwo(gridSize)) throw new Error('Particle–Mesh grid size must be a power of two.');
  if (!(options.boxSize > 0)) throw new Error('Particle–Mesh box size must be positive.');
  if (options.dimension === 3 && options.gravityLaw !== 'newton-3d') {
    throw new Error('3D Particle–Mesh requires the 3D Newtonian Poisson equation.');
  }
  if (options.dimension === 2 && options.gravityLaw !== 'poisson-2d-log') {
    throw new Error('2D Particle–Mesh represents a true 2D Poisson system, not a planar 3D Newton force.');
  }

  const cells = options.dimension === 3 ? gridSize ** 3 : gridSize ** 2;
  const cellLength = options.boxSize / gridSize;
  const cellMeasure = options.dimension === 3 ? cellLength ** 3 : cellLength ** 2;
  const { cellMass, totalMass } = depositCicMass(
    positions,
    masses,
    count,
    options.dimension,
    options.boxSize,
    gridSize,
  );
  const density = new Float64Array(cells);
  const densityReal = new Float64Array(cells);
  const densityImaginary = new Float64Array(cells);
  const meanDensity = totalMass / (options.dimension === 3 ? options.boxSize ** 3 : options.boxSize ** 2);
  let maximumDensity = 0;
  let contrastSquared = 0;
  for (let index = 0; index < cells; index += 1) {
    const value = (cellMass[index] ?? 0) / cellMeasure;
    density[index] = value;
    maximumDensity = Math.max(maximumDensity, value);
    const contrast = meanDensity > 0 ? value / meanDensity - 1 : 0;
    contrastSquared += contrast * contrast;
    densityReal[index] = value - meanDensity;
  }
  const densityContrastRms = Math.sqrt(contrastSquared / Math.max(1, cells));
  transformPeriodicMesh(densityReal, densityImaginary, gridSize, options.dimension, false);

  const forceXReal = new Float64Array(cells);
  const forceXImaginary = new Float64Array(cells);
  const forceYReal = new Float64Array(cells);
  const forceYImaginary = new Float64Array(cells);
  const forceZReal = options.dimension === 3 ? new Float64Array(cells) : null;
  const forceZImaginary = options.dimension === 3 ? new Float64Array(cells) : null;
  const coefficient = options.dimension === 3 ? 4 * Math.PI : 2 * Math.PI;
  const inverseDx = 1 / cellLength;
  const zCount = options.dimension === 3 ? gridSize : 1;

  for (let z = 0; z < zCount; z += 1) {
    const zMode = z <= gridSize / 2 ? z : z - gridSize;
    const zAngle = (2 * Math.PI * zMode) / gridSize;
    const zLaplacian = options.dimension === 3 ? 4 * inverseDx * inverseDx * Math.sin(0.5 * zAngle) ** 2 : 0;
    const zGradient = options.dimension === 3 ? inverseDx * Math.sin(zAngle) : 0;
    for (let y = 0; y < gridSize; y += 1) {
      const yMode = y <= gridSize / 2 ? y : y - gridSize;
      const yAngle = (2 * Math.PI * yMode) / gridSize;
      const yLaplacian = 4 * inverseDx * inverseDx * Math.sin(0.5 * yAngle) ** 2;
      const yGradient = inverseDx * Math.sin(yAngle);
      for (let x = 0; x < gridSize; x += 1) {
        const index = gridIndex(x, y, z, gridSize);
        const xMode = x <= gridSize / 2 ? x : x - gridSize;
        const xAngle = (2 * Math.PI * xMode) / gridSize;
        const laplacianEigenvalue =
          4 * inverseDx * inverseDx * Math.sin(0.5 * xAngle) ** 2 + yLaplacian + zLaplacian;
        if (laplacianEigenvalue <= 0) continue;
        const spectralReal = densityReal[index] ?? 0;
        const spectralImaginary = densityImaginary[index] ?? 0;
        const base = (coefficient * options.gravityConstant) / laplacianEigenvalue;
        const xGradient = inverseDx * Math.sin(xAngle);
        const xFactor = base * xGradient;
        const yFactor = base * yGradient;
        forceXReal[index] = -xFactor * spectralImaginary;
        forceXImaginary[index] = xFactor * spectralReal;
        forceYReal[index] = -yFactor * spectralImaginary;
        forceYImaginary[index] = yFactor * spectralReal;
        if (forceZReal && forceZImaginary) {
          const zFactor = base * zGradient;
          forceZReal[index] = -zFactor * spectralImaginary;
          forceZImaginary[index] = zFactor * spectralReal;
        }
      }
    }
  }

  transformPeriodicMesh(forceXReal, forceXImaginary, gridSize, options.dimension, true);
  transformPeriodicMesh(forceYReal, forceYImaginary, gridSize, options.dimension, true);
  if (forceZReal && forceZImaginary) {
    transformPeriodicMesh(forceZReal, forceZImaginary, gridSize, options.dimension, true);
  }

  const accelerations = output?.length === 3 * count ? output : new Float64Array(3 * count);
  accelerations.fill(0);
  const particleDensity = new Float64Array(count);
  let maximumAcceleration = 0;
  for (let particle = 0; particle < count; particle += 1) {
    const offset = 3 * particle;
    const x = positions[offset] ?? 0;
    const y = positions[offset + 1] ?? 0;
    const z = options.dimension === 3 ? positions[offset + 2] ?? 0 : 0;
    const ax = interpolateCicScalar(forceXReal, x, y, z, options.dimension, options.boxSize, gridSize);
    const ay = interpolateCicScalar(forceYReal, x, y, z, options.dimension, options.boxSize, gridSize);
    const az = forceZReal
      ? interpolateCicScalar(forceZReal, x, y, z, options.dimension, options.boxSize, gridSize)
      : 0;
    accelerations[offset] = ax;
    accelerations[offset + 1] = ay;
    accelerations[offset + 2] = options.dimension === 3 ? az : 0;
    particleDensity[particle] = interpolateCicScalar(
      density,
      x,
      y,
      z,
      options.dimension,
      options.boxSize,
      gridSize,
    );
    maximumAcceleration = Math.max(maximumAcceleration, vectorMagnitude(ax, ay, az));
  }

  let totalMeshMass = 0;
  for (let index = 0; index < cells; index += 1) totalMeshMass += (density[index] ?? 0) * cellMeasure;
  return {
    accelerations,
    particleDensity,
    maximumAcceleration,
    maximumDensity,
    meanDensity,
    maximumDensityRatio: meanDensity > 0 ? maximumDensity / meanDensity : Number.NaN,
    densityContrastRms,
    totalMeshMass,
    meshCellCount: cells,
  };
}
