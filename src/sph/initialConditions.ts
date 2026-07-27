import { Random } from '../core/random.js';
import type { Dimension, SphConfig } from '../core/types.js';
import type { SphInitialState } from './state.js';

interface LocalFluidState {
  density: number;
  pressure: number;
  velocity: [number, number, number];
  type: number;
}

function latticeSide(count: number, dimension: Dimension): number {
  return Math.max(3, Math.round(count ** (1 / dimension)));
}

function createLattice(
  config: SphConfig,
  random: Random,
  initializer: (x: number, y: number, z: number) => LocalFluidState,
): SphInitialState {
  const side = latticeSide(config.particleCount, config.dimension);
  const zSide = config.dimension === 3 ? side : 1;
  const count = side * side * zSide;
  const spacing = config.boxSize / side;
  const cellMeasure = spacing ** config.dimension;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);
  let index = 0;

  for (let iz = 0; iz < zSide; iz += 1) {
    for (let iy = 0; iy < side; iy += 1) {
      for (let ix = 0; ix < side; ix += 1) {
        const jitter = 0.035 * spacing;
        const x = (ix + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter);
        const y = (iy + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter);
        const z =
          config.dimension === 3
            ? (iz + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter)
            : 0;
        const local = initializer(x, y, z);
        const offset = 3 * index;
        positions[offset] = x;
        positions[offset + 1] = y;
        positions[offset + 2] = config.dimension === 3 ? z : 0;
        velocities[offset] = local.velocity[0];
        velocities[offset + 1] = local.velocity[1];
        velocities[offset + 2] = config.dimension === 3 ? local.velocity[2] : 0;
        masses[index] = local.density * cellMeasure;
        internalEnergy[index] = local.pressure / ((config.gamma - 1) * Math.max(local.density, 1e-12));
        particleTypes[index] = local.type;
        index += 1;
      }
    }
  }

  return {
    positions,
    velocities,
    masses,
    internalEnergy,
    particleTypes,
    dimension: config.dimension,
    boxSize: config.boxSize,
    actualCount: count,
    suggestedSmoothingLength: 1.25 * spacing,
  };
}

function createSodShock(config: SphConfig, random: Random): SphInitialState {
  return createLattice(config, random, (x) => {
    const left = x < 0;
    return {
      density: left ? 1 : 0.125,
      pressure: left ? 1 : 0.1,
      velocity: [0, 0, 0],
      type: left ? 0 : 1,
    };
  });
}

function createKelvinHelmholtz(config: SphConfig, random: Random): SphInitialState {
  const halfLayer = 0.18 * config.boxSize;
  return createLattice(config, random, (x, y) => {
    const middle = Math.abs(y) < halfLayer;
    const perturbation = 0.025 * Math.sin((4 * Math.PI * x) / config.boxSize) * Math.exp(-(((Math.abs(y) - halfLayer) / 0.08) ** 2));
    return {
      density: middle ? 2 : 1,
      pressure: 2.5,
      velocity: [middle ? 0.5 : -0.5, perturbation, 0],
      type: middle ? 0 : 1,
    };
  });
}

function createBlastWave(config: SphConfig, random: Random): SphInitialState {
  const hotRadius = 0.11 * config.boxSize;
  return createLattice(config, random, (x, y, z) => {
    const radius = Math.sqrt(x * x + y * y + z * z);
    const hot = radius < hotRadius;
    return {
      density: 1,
      pressure: hot ? 30 : 0.02,
      velocity: [0, 0, 0],
      type: hot ? 2 : 0,
    };
  });
}

function createGasCloud(config: SphConfig, random: Random): SphInitialState {
  const count = Math.max(32, config.particleCount);
  const radiusMaximum = 0.34 * config.boxSize;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);

  for (let i = 0; i < count; i += 1) {
    const radius =
      config.dimension === 3
        ? radiusMaximum * random.uniform() ** (1 / 3)
        : radiusMaximum * Math.sqrt(random.uniform());
    const direction = random.unitVector(config.dimension);
    const offset = 3 * i;
    positions[offset] = radius * direction[0];
    positions[offset + 1] = radius * direction[1];
    positions[offset + 2] = config.dimension === 3 ? radius * direction[2] : 0;
    velocities[offset] = random.gaussian(0, 0.015);
    velocities[offset + 1] = random.gaussian(0, 0.015);
    velocities[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.015) : 0;
    masses[i] = 1 / count;
    internalEnergy[i] = 0.025;
    particleTypes[i] = i % 3;
  }

  const characteristicSpacing =
    config.dimension === 3
      ? (4 * Math.PI * radiusMaximum ** 3 / (3 * count)) ** (1 / 3)
      : Math.sqrt(Math.PI * radiusMaximum ** 2 / count);
  return {
    positions,
    velocities,
    masses,
    internalEnergy,
    particleTypes,
    dimension: config.dimension,
    boxSize: config.boxSize,
    actualCount: count,
    suggestedSmoothingLength: 1.45 * characteristicSpacing,
  };
}

function createRotatingDisk(config: SphConfig, random: Random): SphInitialState {
  const count = Math.max(64, config.particleCount);
  const scaleRadius = 0.14 * config.boxSize;
  const maximumRadius = 0.42 * config.boxSize;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);

  for (let i = 0; i < count; i += 1) {
    const radius = Math.min(-scaleRadius * Math.log(Math.max(random.uniform(), 1e-8)), maximumRadius);
    const angle = random.range(0, 2 * Math.PI);
    const offset = 3 * i;
    positions[offset] = radius * Math.cos(angle);
    positions[offset + 1] = radius * Math.sin(angle);
    positions[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.035 * scaleRadius) : 0;
    const enclosedFraction = 1 - Math.exp(-radius / scaleRadius) * (1 + radius / scaleRadius);
    const circularSpeed = Math.sqrt(config.gravityConstant * Math.max(enclosedFraction, 0.02) / Math.max(radius, 0.03));
    const speed = 0.82 * circularSpeed;
    velocities[offset] = -speed * Math.sin(angle) + random.gaussian(0, 0.02 * circularSpeed);
    velocities[offset + 1] = speed * Math.cos(angle) + random.gaussian(0, 0.02 * circularSpeed);
    velocities[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.01 * circularSpeed) : 0;
    masses[i] = 1 / count;
    internalEnergy[i] = 0.018;
    particleTypes[i] = radius < scaleRadius ? 2 : radius < 2 * scaleRadius ? 1 : 0;
  }

  const area = Math.PI * maximumRadius * maximumRadius;
  const characteristicSpacing =
    config.dimension === 3
      ? (area * 0.12 * scaleRadius / count) ** (1 / 3)
      : Math.sqrt(area / count);
  return {
    positions,
    velocities,
    masses,
    internalEnergy,
    particleTypes,
    dimension: config.dimension,
    boxSize: config.boxSize,
    actualCount: count,
    suggestedSmoothingLength: 1.45 * characteristicSpacing,
  };
}

export function createSphInitialState(config: SphConfig): SphInitialState {
  const random = new Random(config.seed);
  switch (config.scenario) {
    case 'sod-shock':
      return createSodShock(config, random);
    case 'kelvin-helmholtz':
      return createKelvinHelmholtz(config, random);
    case 'blast-wave':
      return createBlastWave(config, random);
    case 'gas-cloud':
      return createGasCloud(config, random);
    case 'rotating-disk':
      return createRotatingDisk(config, random);
  }
}
