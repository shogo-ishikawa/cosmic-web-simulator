import { approximateGrowthRate, expansionE, warmDarkMatterTransfer } from '../core/cosmology.js';
import { subtractCenterOfMassPosition, subtractCenterOfMassVelocity, wrapCoordinate } from '../core/math.js';
import { Random } from '../core/random.js';
import type { Dimension, NBodyConfig } from '../core/types.js';
import { computePairPotentialEnergy } from './direct.js';
import type { NBodyInitialState } from './state.js';

interface MutableParticles {
  positions: number[];
  velocities: number[];
  masses: number[];
  types: number[];
}

function appendParticle(
  particles: MutableParticles,
  position: [number, number, number],
  velocity: [number, number, number],
  mass: number,
  type = 0,
): void {
  particles.positions.push(position[0], position[1], position[2]);
  particles.velocities.push(velocity[0], velocity[1], velocity[2]);
  particles.masses.push(mass);
  particles.types.push(type);
}

function finalize(particles: MutableParticles, config: NBodyConfig): NBodyInitialState {
  const count = particles.masses.length;
  const positions = Float64Array.from(particles.positions);
  const velocities = Float64Array.from(particles.velocities);
  if (config.dimension === 2) {
    for (let i = 0; i < count; i += 1) {
      positions[3 * i + 2] = 0;
      velocities[3 * i + 2] = 0;
    }
  }
  return {
    positions,
    velocities,
    masses: Float64Array.from(particles.masses),
    particleTypes: Uint8Array.from(particles.types),
    dimension: config.dimension,
    boxSize: config.boxSize,
    actualCount: count,
  };
}

function kineticEnergy(velocities: Float64Array, masses: Float64Array, count: number): number {
  let kinetic = 0;
  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    const vx = velocities[offset] ?? 0;
    const vy = velocities[offset + 1] ?? 0;
    const vz = velocities[offset + 2] ?? 0;
    kinetic += 0.5 * (masses[i] ?? 0) * (vx * vx + vy * vy + vz * vz);
  }
  return kinetic;
}

function rescaleToVirial(initial: NBodyInitialState, config: NBodyConfig): void {
  subtractCenterOfMassPosition(initial.positions, initial.masses, initial.actualCount, config.dimension);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  const potential = computePairPotentialEnergy(initial.positions, initial.masses, initial.actualCount, {
    dimension: config.dimension,
    boundary: 'open',
    boxSize: config.boxSize,
    gravityLaw: config.gravityLaw,
    gravityConstant: config.gravityConstant,
    softening: config.softening,
  });
  const kinetic = kineticEnergy(initial.velocities, initial.masses, initial.actualCount);
  if (kinetic <= 0 || Math.abs(potential) <= 0) return;
  const targetKinetic = 0.5 * config.targetVirialRatio * Math.abs(potential);
  const factor = Math.sqrt(targetKinetic / kinetic);
  for (let i = 0; i < initial.velocities.length; i += 1) initial.velocities[i] = (initial.velocities[i] ?? 0) * factor;
}

function createTwoBody(config: NBodyConfig): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const separation = 1;
  const mass = 0.5;
  const speed = Math.sqrt(config.gravityConstant * mass / (2 * separation));
  appendParticle(particles, [-separation / 2, 0, 0], [0, -speed, 0], mass, 1);
  appendParticle(particles, [separation / 2, 0, 0], [0, speed, 0], mass, 2);
  return finalize(particles, config);
}

function createFigureEight(config: NBodyConfig): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const velocityScale = Math.sqrt(config.gravityConstant);
  appendParticle(
    particles,
    [-0.97000436, 0.24308753, 0],
    [0.466203685 * velocityScale, 0.43236573 * velocityScale, 0],
    1,
    0,
  );
  appendParticle(
    particles,
    [0.97000436, -0.24308753, 0],
    [0.466203685 * velocityScale, 0.43236573 * velocityScale, 0],
    1,
    1,
  );
  appendParticle(
    particles,
    [0, 0, 0],
    [-0.93240737 * velocityScale, -0.86473146 * velocityScale, 0],
    1,
    2,
  );
  return finalize(particles, config);
}

function createPlummer(config: NBodyConfig, random: Random): NBodyInitialState {
  const count = Math.max(16, config.particleCount);
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const scaleRadius = Math.min(1, config.boxSize / 8);
  const maximumRadius = 0.46 * config.boxSize;

  for (let i = 0; i < count; i += 1) {
    const u = Math.max(random.uniform(), 1e-8);
    const radius =
      config.dimension === 3
        ? scaleRadius / Math.sqrt(u ** (-2 / 3) - 1)
        : scaleRadius * Math.sqrt(u / Math.max(1 - u, 1e-8));
    const clippedRadius = Math.min(radius, maximumRadius);
    const direction = random.unitVector(config.dimension);
    const position: [number, number, number] = [
      clippedRadius * direction[0],
      clippedRadius * direction[1],
      config.dimension === 3 ? clippedRadius * direction[2] : 0,
    ];
    const velocity: [number, number, number] = [
      random.gaussian(),
      random.gaussian(),
      config.dimension === 3 ? random.gaussian() : 0,
    ];
    appendParticle(particles, position, velocity, 1 / count, i % 3);
  }

  const initial = finalize(particles, config);
  rescaleToVirial(initial, config);
  return initial;
}

function rotateVector(
  vector: [number, number, number],
  inclination: number,
  positionAngle: number,
): [number, number, number] {
  const [x, y, z] = vector;
  const cosI = Math.cos(inclination);
  const sinI = Math.sin(inclination);
  const y1 = cosI * y - sinI * z;
  const z1 = sinI * y + cosI * z;
  const cosP = Math.cos(positionAngle);
  const sinP = Math.sin(positionAngle);
  return [cosP * x - sinP * y1, sinP * x + cosP * y1, z1];
}

function appendDisk(
  particles: MutableParticles,
  random: Random,
  config: NBodyConfig,
  count: number,
  center: [number, number, number],
  bulkVelocity: [number, number, number],
  totalMass: number,
  scaleRadius: number,
  type: number,
  inclination = 0,
  positionAngle = 0,
): void {
  const centralFraction = 0.18;
  const centralMass = totalMass * centralFraction;
  appendParticle(particles, center, bulkVelocity, centralMass, type + 2);
  const diskCount = Math.max(1, count - 1);
  const diskMass = (totalMass - centralMass) / diskCount;

  for (let i = 0; i < diskCount; i += 1) {
    const u = Math.max(random.uniform(), 1e-8);
    const radius = Math.min(-scaleRadius * Math.log(u), 3.8 * scaleRadius);
    const angle = random.range(0, 2 * Math.PI);
    const thickness = config.dimension === 3 ? random.gaussian(0, 0.04 * scaleRadius) : 0;
    const localPosition: [number, number, number] = [radius * Math.cos(angle), radius * Math.sin(angle), thickness];
    const enclosedDiskFraction = 1 - Math.exp(-radius / scaleRadius) * (1 + radius / scaleRadius);
    const enclosedMass = centralMass + (totalMass - centralMass) * enclosedDiskFraction;
    const speed = Math.sqrt(config.gravityConstant * enclosedMass / Math.max(radius + config.softening, 1e-4));
    const localVelocity: [number, number, number] = [
      -speed * Math.sin(angle) + random.gaussian(0, 0.035 * speed),
      speed * Math.cos(angle) + random.gaussian(0, 0.035 * speed),
      config.dimension === 3 ? random.gaussian(0, 0.02 * speed) : 0,
    ];
    const rotatedPosition = rotateVector(localPosition, inclination, positionAngle);
    const rotatedVelocity = rotateVector(localVelocity, inclination, positionAngle);
    appendParticle(
      particles,
      [center[0] + rotatedPosition[0], center[1] + rotatedPosition[1], center[2] + rotatedPosition[2]],
      [
        bulkVelocity[0] + rotatedVelocity[0],
        bulkVelocity[1] + rotatedVelocity[1],
        bulkVelocity[2] + rotatedVelocity[2],
      ],
      diskMass,
      type,
    );
  }
}

function createDiskGalaxy(config: NBodyConfig, random: Random): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  appendDisk(
    particles,
    random,
    config,
    Math.max(32, config.particleCount),
    [0, 0, 0],
    [0, 0, 0],
    1,
    0.75,
    0,
    config.dimension === 3 ? 0.12 : 0,
    0,
  );
  const initial = finalize(particles, config);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

function createGalaxyEncounter(config: NBodyConfig, random: Random): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const firstCount = Math.max(32, Math.floor(config.particleCount / 2));
  const secondCount = Math.max(32, config.particleCount - firstCount);
  const separation = Math.min(0.34 * config.boxSize, 5);
  appendDisk(
    particles,
    random,
    config,
    firstCount,
    [-separation, -0.5, 0],
    [0.12, 0.19, 0],
    0.55,
    0.7,
    0,
    config.dimension === 3 ? 0.08 : 0,
    0.1,
  );
  appendDisk(
    particles,
    random,
    config,
    secondCount,
    [separation, 0.5, 0],
    [-0.12, -0.19, 0],
    0.45,
    0.62,
    1,
    config.dimension === 3 ? 0.62 : 0,
    -0.45,
  );
  const initial = finalize(particles, config);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

function createPlanetesimalRing(config: NBodyConfig, random: Random): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const count = Math.max(8, config.particleCount);
  const stellarMass = 1;
  const diskMassTotal = 0.025;
  appendParticle(particles, [0, 0, 0], [0, 0, 0], stellarMass, 3);

  for (let i = 1; i < count; i += 1) {
    const radius = Math.sqrt(random.range(0.45 ** 2, 2.35 ** 2));
    const angle = random.range(0, 2 * Math.PI);
    const z = config.dimension === 3 ? random.gaussian(0, 0.015 * radius) : 0;
    const position: [number, number, number] = [radius * Math.cos(angle), radius * Math.sin(angle), z];
    const circularSpeed = Math.sqrt(config.gravityConstant * stellarMass / radius);
    const speed = circularSpeed * (1 + random.gaussian(0, 0.015));
    const velocity: [number, number, number] = [
      -speed * Math.sin(angle),
      speed * Math.cos(angle),
      config.dimension === 3 ? random.gaussian(0, 0.008 * circularSpeed) : 0,
    ];
    appendParticle(particles, position, velocity, diskMassTotal / (count - 1), i % 3);
  }

  const initial = finalize(particles, config);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

interface FourierMode {
  kx: number;
  ky: number;
  kz: number;
  amplitude: number;
  phase: number;
}

function createCosmology(config: NBodyConfig, random: Random): NBodyInitialState {
  const dimension = config.dimension;
  const side = Math.max(2, Math.round(config.particleCount ** (1 / dimension)));
  const actualCount = dimension === 3 ? side ** 3 : side ** 2;
  const spacing = config.boxSize / side;
  const positions = new Float64Array(3 * actualCount);
  const velocities = new Float64Array(3 * actualCount);
  const masses = new Float64Array(actualCount);
  const types = new Uint8Array(actualCount);
  const modes: FourierMode[] = [];
  const maximumIntegerK = Math.max(2, Math.floor(side / 2));

  for (let modeIndex = 0; modeIndex < config.cosmologyModeCount; modeIndex += 1) {
    let nx = 0;
    let ny = 0;
    let nz = 0;
    while (nx === 0 && ny === 0 && nz === 0) {
      nx = random.integer(-maximumIntegerK, maximumIntegerK + 1);
      ny = random.integer(-maximumIntegerK, maximumIntegerK + 1);
      nz = dimension === 3 ? random.integer(-maximumIntegerK, maximumIntegerK + 1) : 0;
    }
    const kx = (2 * Math.PI * nx) / config.boxSize;
    const ky = (2 * Math.PI * ny) / config.boxSize;
    const kz = dimension === 3 ? (2 * Math.PI * nz) / config.boxSize : 0;
    const k = Math.sqrt(kx * kx + ky * ky + kz * kz);
    const transfer = warmDarkMatterTransfer(k, config.cosmology);
    const spectralWeight = k ** (0.5 * config.cosmology.ns - 1) * transfer;
    modes.push({
      kx,
      ky,
      kz,
      amplitude: random.gaussian() * spectralWeight,
      phase: random.range(0, 2 * Math.PI),
    });
  }

  let particleIndex = 0;
  for (let iz = 0; iz < (dimension === 3 ? side : 1); iz += 1) {
    for (let iy = 0; iy < side; iy += 1) {
      for (let ix = 0; ix < side; ix += 1) {
        const qx = (ix + 0.5) * spacing - config.boxSize / 2;
        const qy = (iy + 0.5) * spacing - config.boxSize / 2;
        const qz = dimension === 3 ? (iz + 0.5) * spacing - config.boxSize / 2 : 0;
        let dx = 0;
        let dy = 0;
        let dz = 0;
        for (const mode of modes) {
          const phase = mode.kx * qx + mode.ky * qy + mode.kz * qz + mode.phase;
          const kMagnitude = Math.sqrt(mode.kx ** 2 + mode.ky ** 2 + mode.kz ** 2);
          const contribution = mode.amplitude * Math.sin(phase) / Math.max(kMagnitude, 1e-12);
          dx += contribution * (mode.kx / kMagnitude);
          dy += contribution * (mode.ky / kMagnitude);
          dz += contribution * (mode.kz / kMagnitude);
        }
        const offset = 3 * particleIndex;
        positions[offset] = dx;
        positions[offset + 1] = dy;
        positions[offset + 2] = dimension === 3 ? dz : 0;
        masses[particleIndex] = 1 / actualCount;
        types[particleIndex] = (ix + iy + iz) % 3;
        particleIndex += 1;
      }
    }
  }

  let rms = 0;
  for (let i = 0; i < actualCount; i += 1) {
    const offset = 3 * i;
    rms += (positions[offset] ?? 0) ** 2 + (positions[offset + 1] ?? 0) ** 2;
    if (dimension === 3) rms += (positions[offset + 2] ?? 0) ** 2;
  }
  rms = Math.sqrt(rms / (actualCount * dimension));
  const displacementScale = (config.initialPerturbationAmplitude * spacing) / Math.max(rms, 1e-12);
  const a = 1 / (1 + config.initialRedshift);
  const growthRate = approximateGrowthRate(a, config.cosmology);
  const e = expansionE(a, config.cosmology);

  particleIndex = 0;
  for (let iz = 0; iz < (dimension === 3 ? side : 1); iz += 1) {
    for (let iy = 0; iy < side; iy += 1) {
      for (let ix = 0; ix < side; ix += 1) {
        const offset = 3 * particleIndex;
        const qx = (ix + 0.5) * spacing - config.boxSize / 2;
        const qy = (iy + 0.5) * spacing - config.boxSize / 2;
        const qz = dimension === 3 ? (iz + 0.5) * spacing - config.boxSize / 2 : 0;
        const displacementX = (positions[offset] ?? 0) * displacementScale;
        const displacementY = (positions[offset + 1] ?? 0) * displacementScale;
        const displacementZ = dimension === 3 ? (positions[offset + 2] ?? 0) * displacementScale : 0;
        positions[offset] = wrapCoordinate(qx + displacementX, config.boxSize / 2);
        positions[offset + 1] = wrapCoordinate(qy + displacementY, config.boxSize / 2);
        positions[offset + 2] = dimension === 3 ? wrapCoordinate(qz + displacementZ, config.boxSize / 2) : 0;
        velocities[offset] = e * growthRate * displacementX;
        velocities[offset + 1] = e * growthRate * displacementY;
        velocities[offset + 2] = dimension === 3 ? e * growthRate * displacementZ : 0;
        particleIndex += 1;
      }
    }
  }

  subtractCenterOfMassVelocity(velocities, masses, actualCount, dimension);
  return {
    positions,
    velocities,
    masses,
    particleTypes: types,
    dimension,
    boxSize: config.boxSize,
    actualCount,
  };
}

export function createNBodyInitialState(config: NBodyConfig): NBodyInitialState {
  const random = new Random(config.seed);
  switch (config.scenario) {
    case 'two-body':
      return createTwoBody(config);
    case 'figure-eight':
      return createFigureEight(config);
    case 'plummer':
      return createPlummer(config, random);
    case 'disk-galaxy':
      return createDiskGalaxy(config, random);
    case 'galaxy-encounter':
      return createGalaxyEncounter(config, random);
    case 'planetesimal-ring':
      return createPlanetesimalRing(config, random);
    case 'cosmology':
      return createCosmology(config, random);
  }
}
