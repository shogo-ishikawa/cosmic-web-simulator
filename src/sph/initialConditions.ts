import { Random } from '../core/random.js';
import type { Dimension, SphConfig } from '../core/types.js';
import type { SphInitialState } from './state.js';
import { estimateCompactRemnant } from './remnant.js';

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
        const jitter = 0.025 * spacing;
        const x = (ix + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter);
        const y = (iy + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter);
        const z = config.dimension === 3 ? (iz + 0.5) * spacing - config.boxSize / 2 + random.gaussian(0, jitter) : 0;
        const local = initializer(x, y, z);
        const offset = 3 * index;
        positions[offset] = x;
        positions[offset + 1] = y;
        positions[offset + 2] = config.dimension === 3 ? z : 0;
        velocities[offset] = local.velocity[0];
        velocities[offset + 1] = local.velocity[1];
        velocities[offset + 2] = config.dimension === 3 ? local.velocity[2] : 0;
        masses[index] = Math.max(1e-12, local.density * cellMeasure);
        internalEnergy[index] = config.equationOfState === 'tait-liquid'
          ? config.minimumInternalEnergy
          : Math.max(config.minimumInternalEnergy, local.pressure / ((config.gamma - 1) * Math.max(local.density, 1e-12)));
        particleTypes[index] = local.type;
        index += 1;
      }
    }
  }

  return {
    positions, velocities, masses, internalEnergy, particleTypes,
    dimension: config.dimension, boxSize: config.boxSize, actualCount: count,
    suggestedSmoothingLength: 1.25 * spacing,
  };
}

function createSodShock(config: SphConfig, random: Random): SphInitialState {
  return createLattice(config, random, (x) => {
    const left = x < 0;
    return { density: left ? 1 : 0.125, pressure: left ? 1 : 0.1, velocity: [0, 0, 0], type: left ? 0 : 1 };
  });
}

function createKelvinHelmholtz(config: SphConfig, random: Random): SphInitialState {
  const halfLayer = 0.18 * config.boxSize;
  return createLattice(config, random, (x, y) => {
    const middle = Math.abs(y) < halfLayer;
    const interfaceDistance = Math.abs(Math.abs(y) - halfLayer);
    const perturbation = 0.04 * Math.sin((4 * Math.PI * x) / config.boxSize) * Math.exp(-((interfaceDistance / (0.06 * config.boxSize)) ** 2));
    return { density: middle ? 2 : 1, pressure: 2.5, velocity: [middle ? 0.5 : -0.5, perturbation, 0], type: middle ? 0 : 1 };
  });
}

function createRayleighTaylor(config: SphConfig, random: Random): SphInitialState {
  const half = config.boxSize / 2;
  const g = Math.max(config.externalGravity, 0.1);
  const pTop = 2.5;
  return createLattice(config, random, (x, y) => {
    const heavy = y > 0;
    const density = heavy ? 2 : 1;
    const interfacePressure = pTop + 2 * g * half;
    const pressure = heavy ? pTop + 2 * g * (half - y) : interfacePressure + g * (-y);
    const perturbation = 0.018 * Math.cos((2 * Math.PI * x) / config.boxSize) * Math.exp(-((y / (0.12 * config.boxSize)) ** 2));
    return { density, pressure, velocity: [0, perturbation, 0], type: heavy ? 0 : 1 };
  });
}

function createBlastWave(config: SphConfig, random: Random): SphInitialState {
  const hotRadius = 0.11 * config.boxSize;
  return createLattice(config, random, (x, y, z) => {
    const radius = Math.sqrt(x * x + y * y + z * z);
    const hot = radius < hotRadius;
    return { density: 1, pressure: hot ? 35 : 0.02, velocity: [0, 0, 0], type: hot ? 1 : 0 };
  });
}

function createCloudCrushing(config: SphConfig, random: Random): SphInitialState {
  const cloudCenter = -0.55;
  const cloudRadius = 0.38;
  return createLattice(config, random, (x, y, z) => {
    const r = Math.sqrt((x - cloudCenter) ** 2 + y * y + z * z);
    const cloud = r < cloudRadius;
    return {
      density: cloud ? 8 : 1,
      pressure: 1.2,
      velocity: cloud ? [0, 0, 0] : [1.25, 0, 0],
      type: cloud ? 1 : 0,
    };
  });
}

function createGasCloud(config: SphConfig, random: Random, rotating: boolean): SphInitialState {
  const count = Math.max(64, config.particleCount);
  const radiusMaximum = 0.34 * config.boxSize;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);
  const totalMass = 1;
  const uniformSpherePotential = (3 / 5) * config.gravityConstant * totalMass * totalMass / radiusMaximum;
  const thermalSpecificEnergy = config.cloudVirialParameter * uniformSpherePotential / (2 * totalMass);
  const edgeCircularSpeed = Math.sqrt(config.gravityConstant * totalMass / radiusMaximum);
  const omega = rotating ? config.cloudRotationFraction * edgeCircularSpeed / radiusMaximum : 0;

  for (let i = 0; i < count; i += 1) {
    const radius = config.dimension === 3 ? radiusMaximum * random.uniform() ** (1 / 3) : radiusMaximum * Math.sqrt(random.uniform());
    const direction = random.unitVector(config.dimension);
    const offset = 3 * i;
    const x = radius * direction[0];
    const y = radius * direction[1];
    const z = config.dimension === 3 ? radius * direction[2] : 0;
    positions[offset] = x; positions[offset + 1] = y; positions[offset + 2] = z;
    velocities[offset] = -omega * y + random.gaussian(0, 0.018 * edgeCircularSpeed);
    velocities[offset + 1] = omega * x + random.gaussian(0, 0.018 * edgeCircularSpeed);
    velocities[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.012 * edgeCircularSpeed) : 0;
    masses[i] = totalMass / count;
    internalEnergy[i] = Math.max(config.minimumInternalEnergy, thermalSpecificEnergy);
    if (rotating) {
      const angle = Math.atan2(y, x) + Math.PI;
      particleTypes[i] = Math.min(5, Math.floor((6 * angle) / (2 * Math.PI)));
    } else {
      particleTypes[i] = radius < radiusMaximum / 3 ? 2 : radius < (2 * radiusMaximum) / 3 ? 1 : 0;
    }
  }

  const characteristicSpacing = config.dimension === 3
    ? (4 * Math.PI * radiusMaximum ** 3 / (3 * count)) ** (1 / 3)
    : Math.sqrt(Math.PI * radiusMaximum ** 2 / count);
  return { positions, velocities, masses, internalEnergy, particleTypes, dimension: config.dimension, boxSize: config.boxSize, actualCount: count, suggestedSmoothingLength: 1.45 * characteristicSpacing };
}

function createGasDisk(config: SphConfig, random: Random, selfGravitating: boolean): SphInitialState {
  const count = Math.max(96, config.particleCount);
  const innerRadius = 0.12 * config.boxSize;
  const outerRadius = 0.43 * config.boxSize;
  const scaleRadius = 0.18 * config.boxSize;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);
  const diskMass = selfGravitating ? 0.28 * Math.max(config.centralPointMass, 1) : 0.05 * Math.max(config.centralPointMass, 1);

  for (let i = 0; i < count; i += 1) {
    const u = random.uniform();
    const radius = Math.sqrt(innerRadius ** 2 + u * (outerRadius ** 2 - innerRadius ** 2));
    const angle = random.range(0, 2 * Math.PI);
    const offset = 3 * i;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    positions[offset] = x; positions[offset + 1] = y;
    positions[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.025 * scaleRadius) : 0;
    const enclosedDisk = diskMass * Math.min(1, (radius - innerRadius) / Math.max(outerRadius - innerRadius, 1e-8));
    const circularSpeed = Math.sqrt(config.gravityConstant * (Math.max(config.centralPointMass, 0.01) + enclosedDisk) / radius);
    velocities[offset] = -circularSpeed * Math.sin(angle) + random.gaussian(0, 0.006 * circularSpeed);
    velocities[offset + 1] = circularSpeed * Math.cos(angle) + random.gaussian(0, 0.006 * circularSpeed);
    velocities[offset + 2] = config.dimension === 3 ? random.gaussian(0, 0.004 * circularSpeed) : 0;
    masses[i] = diskMass / count;
    const soundFraction = selfGravitating ? 0.06 * config.diskQTarget : 0.055;
    const soundSpeed = soundFraction * circularSpeed;
    internalEnergy[i] = Math.max(config.minimumInternalEnergy, soundSpeed ** 2 / (config.gamma * (config.gamma - 1)));
    particleTypes[i] = Math.min(5, Math.floor((6 * angle) / (2 * Math.PI)));
  }
  const area = Math.PI * (outerRadius ** 2 - innerRadius ** 2);
  const characteristicSpacing = config.dimension === 3 ? (area * 0.06 * scaleRadius / count) ** (1 / 3) : Math.sqrt(area / count);
  return { positions, velocities, masses, internalEnergy, particleTypes, dimension: config.dimension, boxSize: config.boxSize, actualCount: count, suggestedSmoothingLength: 1.35 * characteristicSpacing };
}

function createSupernovaRemnant(config: SphConfig, random: Random): SphInitialState {
  const estimate = estimateCompactRemnant(config.progenitorMassSolar, config.explosionEnergyBethe, config.remnantPrescription);
  const ejectaRadius = 0.13 * config.boxSize;
  const ambientScale = Math.max(0.05, Math.min(5, Math.sqrt(config.ambientNumberDensity)));
  const energyScale = Math.sqrt(config.explosionEnergyBethe / Math.max(estimate.ejectaMassSolar, 0.1));
  return createLattice(config, random, (x, y, z) => {
    const radius = Math.sqrt(x * x + y * y + z * z);
    const ejecta = radius < ejectaRadius;
    const safeRadius = Math.max(radius, 1e-8);
    const radialSpeed = ejecta ? 1.5 * energyScale * radius / ejectaRadius : 0;
    return {
      density: ejecta ? 0.45 * ambientScale : ambientScale,
      pressure: ejecta ? 18 * config.explosionEnergyBethe : 0.015 * ambientScale,
      velocity: [radialSpeed * x / safeRadius, radialSpeed * y / safeRadius, radialSpeed * z / safeRadius],
      type: ejecta ? 1 : 0,
    };
  });
}

function createDamBreak(config: SphConfig, random: Random): SphInitialState {
  const target = Math.max(256, config.particleCount);
  const aspect = 0.5;
  const nx = Math.max(12, Math.round(Math.sqrt(target / aspect)));
  const ny = Math.max(8, Math.round(aspect * nx));
  const count = nx * ny;
  const spacing = (0.46 * config.boxSize) / nx;
  const positions = new Float64Array(3 * count);
  const velocities = new Float64Array(3 * count);
  const masses = new Float64Array(count);
  const internalEnergy = new Float64Array(count);
  const particleTypes = new Uint8Array(count);
  let index = 0;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const offset = 3 * index;
      positions[offset] = -0.47 * config.boxSize + (ix + 0.5) * spacing + random.gaussian(0, 0.008 * spacing);
      positions[offset + 1] = -0.47 * config.boxSize + (iy + 0.5) * spacing + random.gaussian(0, 0.008 * spacing);
      positions[offset + 2] = 0;
      masses[index] = config.liquidRestDensity * spacing ** 2;
      internalEnergy[index] = config.minimumInternalEnergy;
      particleTypes[index] = iy > 0.75 * ny ? 1 : 0;
      index += 1;
    }
  }
  return { positions, velocities, masses, internalEnergy, particleTypes, dimension: 2, boxSize: config.boxSize, actualCount: count, suggestedSmoothingLength: 1.25 * spacing };
}

export function createSphInitialState(config: SphConfig): SphInitialState {
  const random = new Random(config.seed);
  switch (config.scenario) {
    case 'sod-shock': return createSodShock(config, random);
    case 'kelvin-helmholtz': return createKelvinHelmholtz(config, random);
    case 'rayleigh-taylor': return createRayleighTaylor(config, random);
    case 'blast-wave': return createBlastWave(config, random);
    case 'cloud-crushing': return createCloudCrushing(config, random);
    case 'stable-cloud': return createGasCloud(config, random, false);
    case 'jeans-collapse': return createGasCloud(config, random, false);
    case 'rotating-cloud': return createGasCloud(config, random, true);
    case 'keplerian-disk': return createGasDisk(config, random, false);
    case 'self-gravitating-disk': return createGasDisk(config, random, true);
    case 'supernova-remnant': return createSupernovaRemnant(config, random);
    case 'dam-break': return createDamBreak(config, random);
  }
}
