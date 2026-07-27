import {
  approximateGrowthRate,
  expansionE,
  linearGrowthFactor,
  meanMatterDensityCode,
  smoothMatterTransfer,
  sphericalTopHatWindow,
} from '../core/cosmology.js';
import { subtractCenterOfMassPosition, subtractCenterOfMassVelocity, wrapCoordinate } from '../core/math.js';
import { Random } from '../core/random.js';
import type { Dimension, NBodyConfig } from '../core/types.js';
import { computePairPotentialEnergy } from './direct.js';
import { transformPeriodicMesh } from './particleMesh.js';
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
  appendParticle(particles, [-separation / 2, 0, 0], [0, -speed, 0], mass, 0);
  appendParticle(particles, [separation / 2, 0, 0], [0, speed, 0], mass, 1);
  return finalize(particles, config);
}

function createGravityAssist(config: NBodyConfig): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const starMass = 1;
  const planetMass = 0.012;
  const orbitalRadius = 2.2;
  const orbitalSpeed = Math.sqrt(config.gravityConstant * starMass / orbitalRadius);
  // The probe begins on a prograde inward trajectory and passes behind the
  // moving planet. Its mass is dynamically negligible but remains visible.
  appendParticle(particles, [0, 0, 0], [0, -planetMass * orbitalSpeed / starMass, 0], starMass, 0);
  appendParticle(particles, [orbitalRadius, 0, 0], [0, orbitalSpeed, 0], planetMass, 1);
  appendParticle(particles, [-3.8, -0.72, 0], [0.92, 0.21, 0], 1e-7, 2);
  const initial = finalize(particles, config);
  subtractCenterOfMassPosition(initial.positions, initial.masses, initial.actualCount, config.dimension);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

function createColdCollapse(config: NBodyConfig, random: Random): NBodyInitialState {
  const count = Math.max(32, config.particleCount);
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const radiusMaximum = Math.min(1.6, 0.32 * config.boxSize);
  for (let i = 0; i < count; i += 1) {
    const radius = config.dimension === 3
      ? radiusMaximum * random.uniform() ** (1 / 3)
      : radiusMaximum * Math.sqrt(random.uniform());
    const direction = random.unitVector(config.dimension);
    const shell = radius < radiusMaximum / 3 ? 2 : radius < 2 * radiusMaximum / 3 ? 1 : 0;
    appendParticle(
      particles,
      [radius * direction[0], radius * direction[1], config.dimension === 3 ? radius * direction[2] : 0],
      [random.gaussian(0, 1), random.gaussian(0, 1), config.dimension === 3 ? random.gaussian(0, 1) : 0],
      1 / count,
      shell,
    );
  }
  const initial = finalize(particles, config);
  rescaleToVirial(initial, config);
  return initial;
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
    appendParticle(particles, position, velocity, 1 / count, 0);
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
  diskType: number,
  centralType: number,
  inclination = 0,
  positionAngle = 0,
): void {
  const centralFraction = 0.18;
  const centralMass = totalMass * centralFraction;
  appendParticle(particles, center, bulkVelocity, centralMass, centralType);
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
      diskType,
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
    1,
    config.dimension === 3 ? 0.12 : 0,
    0,
  );
  const initial = finalize(particles, config);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

function createGalaxyEncounter(config: NBodyConfig, random: Random): NBodyInitialState {
  const particles: MutableParticles = { positions: [], velocities: [], masses: [], types: [] };
  const firstCount = Math.max(32, Math.floor(config.particleCount * 0.55));
  const secondCount = Math.max(32, config.particleCount - firstCount);
  const firstMass = 0.55;
  const secondMass = 0.45;
  const totalMass = firstMass + secondMass;

  // Near-parabolic close passage. The old preset had excessive tangential speed
  // and behaved as a distant fly-by. rp is deliberately smaller than the disk radii.
  const initialSeparation = Math.min(6, 0.3 * config.boxSize);
  const targetPericenter = 0.55;
  const parabolicSpeed = Math.sqrt((2 * config.gravityConstant * totalMass) / initialSeparation);
  const encounterSpeed = 0.92 * parabolicSpeed; // mildly bound, so a later return is possible
  const specificAngularMomentum = Math.sqrt(2 * config.gravityConstant * totalMass * targetPericenter);
  const tangentialSpeed = Math.min(0.9 * encounterSpeed, specificAngularMomentum / initialSeparation);
  const radialSpeed = -Math.sqrt(Math.max(encounterSpeed ** 2 - tangentialSpeed ** 2, 0));
  const relativeVelocity: [number, number, number] = [radialSpeed, tangentialSpeed, 0];
  const firstCenter: [number, number, number] = [-(secondMass / totalMass) * initialSeparation, 0, 0];
  const secondCenter: [number, number, number] = [(firstMass / totalMass) * initialSeparation, 0, 0];
  const firstVelocity: [number, number, number] = [
    -(secondMass / totalMass) * relativeVelocity[0],
    -(secondMass / totalMass) * relativeVelocity[1],
    0,
  ];
  const secondVelocity: [number, number, number] = [
    (firstMass / totalMass) * relativeVelocity[0],
    (firstMass / totalMass) * relativeVelocity[1],
    0,
  ];

  appendDisk(
    particles,
    random,
    config,
    firstCount,
    firstCenter,
    firstVelocity,
    firstMass,
    0.7,
    0, // galaxy A disk
    1, // galaxy A nucleus
    config.dimension === 3 ? 0.08 : 0,
    0.1,
  );
  appendDisk(
    particles,
    random,
    config,
    secondCount,
    secondCenter,
    secondVelocity,
    secondMass,
    0.62,
    2, // galaxy B disk
    3, // galaxy B nucleus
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
  appendParticle(particles, [0, 0, 0], [0, 0, 0], stellarMass, 1);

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
    appendParticle(particles, position, velocity, diskMassTotal / (count - 1), 0);
  }

  const initial = finalize(particles, config);
  subtractCenterOfMassVelocity(initial.velocities, initial.masses, initial.actualCount, config.dimension);
  return initial;
}

function periodicGridIndex(x: number, y: number, z: number, size: number): number {
  return x + size * (y + size * z);
}

function signedFourierMode(index: number, size: number): number {
  return index <= size / 2 ? index : index - size;
}

function interpolatePeriodicField(
  field: Float64Array,
  x: number,
  y: number,
  z: number,
  boxSize: number,
  gridSize: number,
): number {
  const coordinate = (value: number) => {
    let grid = (value / boxSize + 0.5) * gridSize;
    grid -= Math.floor(grid / gridSize) * gridSize;
    const lower = Math.floor(grid) % gridSize;
    const upperWeight = grid - Math.floor(grid);
    return { lower, upper: (lower + 1) % gridSize, lowerWeight: 1 - upperWeight, upperWeight };
  };
  const gx = coordinate(x);
  const gy = coordinate(y);
  const gz = coordinate(z);
  let value = 0;
  for (let zBit = 0; zBit < 2; zBit += 1) {
    const zi = zBit === 0 ? gz.lower : gz.upper;
    const zw = zBit === 0 ? gz.lowerWeight : gz.upperWeight;
    for (let yBit = 0; yBit < 2; yBit += 1) {
      const yi = yBit === 0 ? gy.lower : gy.upper;
      const yw = yBit === 0 ? gy.lowerWeight : gy.upperWeight;
      for (let xBit = 0; xBit < 2; xBit += 1) {
        const xi = xBit === 0 ? gx.lower : gx.upper;
        const xw = xBit === 0 ? gx.lowerWeight : gx.upperWeight;
        value += (field[periodicGridIndex(xi, yi, zi, gridSize)] ?? 0) * xw * yw * zw;
      }
    }
  }
  return value;
}

/**
 * Gaussian random field + 1LPT (Zel'dovich) initial conditions.
 * The z=0 linear field is normalized to sigma8 on the discrete FFT mesh,
 * then scaled back to the requested initial redshift with D(a).
 */
function createCosmology(config: NBodyConfig, random: Random): NBodyInitialState {
  const side = config.cosmologyParticlesPerAxis;
  const actualCount = side ** 3;
  const spacing = config.boxSize / side;
  const gridSize = config.pmGridSize;
  const cells = gridSize ** 3;
  const deltaReal = new Float64Array(cells);
  const deltaImaginary = new Float64Array(cells);

  // A real-space white-noise field gives Hermitian Fourier modes automatically.
  for (let index = 0; index < cells; index += 1) deltaReal[index] = random.gaussian();
  transformPeriodicMesh(deltaReal, deltaImaginary, gridSize, 3, false);

  const waveNumber = new Float64Array(cells);
  for (let iz = 0; iz < gridSize; iz += 1) {
    const nz = signedFourierMode(iz, gridSize);
    const kz = (2 * Math.PI * nz) / config.boxSize;
    for (let iy = 0; iy < gridSize; iy += 1) {
      const ny = signedFourierMode(iy, gridSize);
      const ky = (2 * Math.PI * ny) / config.boxSize;
      for (let ix = 0; ix < gridSize; ix += 1) {
        const nx = signedFourierMode(ix, gridSize);
        const kx = (2 * Math.PI * nx) / config.boxSize;
        const index = periodicGridIndex(ix, iy, iz, gridSize);
        const k = Math.sqrt(kx * kx + ky * ky + kz * kz);
        waveNumber[index] = k;
        // A centred spectral derivative has no unambiguous sign at an even-grid
        // Nyquist mode. Zeroing any mode that touches a Nyquist plane keeps the
        // 1LPT displacement field real and avoids a one-cell checkerboard force.
        const touchesNyquist =
          Math.abs(nx) === gridSize / 2 ||
          Math.abs(ny) === gridSize / 2 ||
          Math.abs(nz) === gridSize / 2;
        if (!(k > 0) || touchesNyquist) {
          deltaReal[index] = 0;
          deltaImaginary[index] = 0;
          continue;
        }
        const transfer = smoothMatterTransfer(k, config.cosmology);
        const powerShape = k ** config.cosmology.ns * transfer * transfer;
        const factor = Math.sqrt(Math.max(powerShape, 0));
        deltaReal[index] = (deltaReal[index] ?? 0) * factor;
        deltaImaginary[index] = (deltaImaginary[index] ?? 0) * factor;
      }
    }
  }

  // Discrete sigma8 normalization at z=0 using a spherical top-hat window.
  const smoothedReal = deltaReal.slice();
  const smoothedImaginary = deltaImaginary.slice();
  for (let index = 0; index < cells; index += 1) {
    const window = sphericalTopHatWindow((waveNumber[index] ?? 0) * 8);
    smoothedReal[index] = (smoothedReal[index] ?? 0) * window;
    smoothedImaginary[index] = (smoothedImaginary[index] ?? 0) * window;
  }
  transformPeriodicMesh(smoothedReal, smoothedImaginary, gridSize, 3, true);
  let sigma8Mesh = 0;
  for (let index = 0; index < cells; index += 1) sigma8Mesh += (smoothedReal[index] ?? 0) ** 2;
  sigma8Mesh = Math.sqrt(sigma8Mesh / Math.max(1, cells));
  const targetSigma8 = config.cosmology.sigma8 * config.powerSpectrumAmplitudeScale;
  const z0Normalization = targetSigma8 / Math.max(sigma8Mesh, 1e-20);
  const initialScaleFactor = 1 / (1 + config.initialRedshift);
  const growth = linearGrowthFactor(initialScaleFactor, config.cosmology);
  const totalFourierScale = z0Normalization * growth;

  const displacementXReal = new Float64Array(cells);
  const displacementXImaginary = new Float64Array(cells);
  const displacementYReal = new Float64Array(cells);
  const displacementYImaginary = new Float64Array(cells);
  const displacementZReal = new Float64Array(cells);
  const displacementZImaginary = new Float64Array(cells);

  for (let iz = 0; iz < gridSize; iz += 1) {
    const nz = signedFourierMode(iz, gridSize);
    const kz = (2 * Math.PI * nz) / config.boxSize;
    for (let iy = 0; iy < gridSize; iy += 1) {
      const ny = signedFourierMode(iy, gridSize);
      const ky = (2 * Math.PI * ny) / config.boxSize;
      for (let ix = 0; ix < gridSize; ix += 1) {
        const nx = signedFourierMode(ix, gridSize);
        const kx = (2 * Math.PI * nx) / config.boxSize;
        const index = periodicGridIndex(ix, iy, iz, gridSize);
        const k2 = kx * kx + ky * ky + kz * kz;
        if (!(k2 > 0)) continue;
        const real = (deltaReal[index] ?? 0) * totalFourierScale;
        const imaginary = (deltaImaginary[index] ?? 0) * totalFourierScale;
        const assign = (
          component: number,
          outputReal: Float64Array,
          outputImaginary: Float64Array,
        ) => {
          const factor = component / k2;
          outputReal[index] = -factor * imaginary;
          outputImaginary[index] = factor * real;
        };
        assign(kx, displacementXReal, displacementXImaginary);
        assign(ky, displacementYReal, displacementYImaginary);
        assign(kz, displacementZReal, displacementZImaginary);
      }
    }
  }
  transformPeriodicMesh(displacementXReal, displacementXImaginary, gridSize, 3, true);
  transformPeriodicMesh(displacementYReal, displacementYImaginary, gridSize, 3, true);
  transformPeriodicMesh(displacementZReal, displacementZImaginary, gridSize, 3, true);

  const positions = new Float64Array(3 * actualCount);
  const velocities = new Float64Array(3 * actualCount);
  const masses = new Float64Array(actualCount);
  const types = new Uint8Array(actualCount); // one collisionless dark-matter species
  const meanDensity = meanMatterDensityCode(config.cosmology, config.gravityConstant);
  const particleMass = (meanDensity * config.boxSize ** 3) / actualCount;
  const growthRate = approximateGrowthRate(initialScaleFactor, config.cosmology);
  const expansion = expansionE(initialScaleFactor, config.cosmology);

  let particleIndex = 0;
  for (let iz = 0; iz < side; iz += 1) {
    for (let iy = 0; iy < side; iy += 1) {
      for (let ix = 0; ix < side; ix += 1) {
        const qx = (ix + 0.5) * spacing - config.boxSize / 2;
        const qy = (iy + 0.5) * spacing - config.boxSize / 2;
        const qz = (iz + 0.5) * spacing - config.boxSize / 2;
        const displacementX = interpolatePeriodicField(displacementXReal, qx, qy, qz, config.boxSize, gridSize);
        const displacementY = interpolatePeriodicField(displacementYReal, qx, qy, qz, config.boxSize, gridSize);
        const displacementZ = interpolatePeriodicField(displacementZReal, qx, qy, qz, config.boxSize, gridSize);
        const offset = 3 * particleIndex;
        positions[offset] = wrapCoordinate(qx + displacementX, config.boxSize / 2);
        positions[offset + 1] = wrapCoordinate(qy + displacementY, config.boxSize / 2);
        positions[offset + 2] = wrapCoordinate(qz + displacementZ, config.boxSize / 2);
        // dx/d(H0 t) = E(a) f(a) Psi(a); the renderer converts this to peculiar km/s.
        velocities[offset] = expansion * growthRate * displacementX;
        velocities[offset + 1] = expansion * growthRate * displacementY;
        velocities[offset + 2] = expansion * growthRate * displacementZ;
        masses[particleIndex] = particleMass;
        types[particleIndex] = 0;
        particleIndex += 1;
      }
    }
  }

  subtractCenterOfMassVelocity(velocities, masses, actualCount, 3);
  return {
    positions,
    velocities,
    masses,
    particleTypes: types,
    dimension: 3,
    boxSize: config.boxSize,
    actualCount,
  };
}

export function createNBodyInitialState(config: NBodyConfig): NBodyInitialState {
  const random = new Random(config.seed);
  switch (config.scenario) {
    case 'two-body':
      return createTwoBody(config);
    case 'gravity-assist':
      return createGravityAssist(config);
    case 'figure-eight':
      return createFigureEight(config);
    case 'cold-collapse':
      return createColdCollapse(config, random);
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
