declare const process: { exitCode?: number };

import {
  MESH_SCENARIOS,
  N_BODY_SCENARIOS,
  SPH_SCENARIOS,
  automaticPmGridSize,
  defaultVisualizationConfig,
  getDefaultMeshConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
  sanitizeConfig,
  sanitizeVisualizationConfig,
} from '../src/core/config.js';
import { prepareSphThermodynamics } from '../src/core/compute.js';
import {
  getCosmologyPreset,
  meanMatterDensityCode,
  warmDarkMatterTransfer,
} from '../src/core/cosmology.js';
import { Random } from '../src/core/random.js';
import { estimateResources } from '../src/core/resources.js';
import type {
  HardwareProfile,
  NBodyConfig,
  RuntimeConfig,
  SimulationConfig,
  SphScenario,
  WorkerRequest,
  WorkerResponse,
} from '../src/core/types.js';
import { computeBarnesHutGravity, computeBarnesHutGravityRange } from '../src/nbody/barnesHut.js';
import { computeDirectGravity, computeDirectGravityPairRange } from '../src/nbody/direct.js';
import { NBodyEngine } from '../src/nbody/engine.js';
import { createNBodyInitialState } from '../src/nbody/initialConditions.js';
import {
  computeParticleMeshGravity,
  depositCicMass,
  fftRadix2Line,
} from '../src/nbody/particleMesh.js';
import { SphEngine } from '../src/sph/engine.js';
import { createSphInitialState } from '../src/sph/initialConditions.js';
import { cubicSplineKernel } from '../src/sph/kernel.js';
import { computeSphDensityRange, computeSphHydroRange } from '../src/sph/parallelKernels.js';
import { estimateCompactRemnant } from '../src/sph/remnant.js';
import { MovingMeshEngine, hllAleFlux } from '../src/mesh/engine.js';
import { GUIDED_LABS } from '../src/education/lessons.js';

interface TestCase {
  name: string;
  run: () => void | Promise<void>;
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function approximately(actual: number, expected: number, tolerance: number, label: string): void {
  assert(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual}`);
}

function arraysApproximately(
  actual: ArrayLike<number>,
  expected: ArrayLike<number>,
  tolerance: number,
  label: string,
): void {
  assert(actual.length === expected.length, `${label}: length mismatch ${actual.length} != ${expected.length}`);
  for (let i = 0; i < actual.length; i += 1) {
    const a = actual[i] ?? 0;
    const e = expected[i] ?? 0;
    const scale = Math.max(1, Math.abs(e));
    assert(Math.abs(a - e) <= tolerance * scale, `${label}[${i}]: expected ${e}, got ${a}`);
  }
}

function kernelIntegral(dimension: 2 | 3): number {
  const h = 1.7;
  const steps = 20000;
  const dr = (2 * h) / steps;
  let integral = 0;
  for (let i = 0; i < steps; i += 1) {
    const r = (i + 0.5) * dr;
    const shell = dimension === 3 ? 4 * Math.PI * r * r : 2 * Math.PI * r;
    integral += shell * cubicSplineKernel(r, h, dimension) * dr;
  }
  return integral;
}

const tests: TestCase[] = [
  {
    name: 'Planck 2018 preset contains the intended representative parameters',
    run: () => {
      const parameters = getCosmologyPreset('planck18').parameters;
      approximately(parameters.H0, 67.4, 1e-12, 'H0');
      approximately(parameters.omegaM, 0.315, 1e-12, 'omegaM');
      approximately(parameters.sigma8, 0.811, 1e-12, 'sigma8');
      approximately(parameters.ns, 0.965, 1e-12, 'ns');
    },
  },
  {
    name: 'WDM transfer tends to one at low k and suppresses high k',
    run: () => {
      const parameters = getCosmologyPreset('wdm-2kev').parameters;
      const low = warmDarkMatterTransfer(1e-4, parameters);
      const high = warmDarkMatterTransfer(100, parameters);
      assert(low > 0.999, `low-k transfer should be close to one, got ${low}`);
      assert(high < low, `high-k transfer should be suppressed: low=${low}, high=${high}`);
    },
  },
  {
    name: '2D and 3D cubic-spline kernels are normalized',
    run: () => {
      approximately(kernelIntegral(2), 1, 2e-5, '2D kernel integral');
      approximately(kernelIntegral(3), 1, 2e-5, '3D kernel integral');
    },
  },
  {
    name: 'Direct Newtonian pair force obeys momentum symmetry',
    run: () => {
      const positions = Float64Array.from([-0.5, 0, 0, 0.5, 0, 0]);
      const masses = Float64Array.from([2, 3]);
      const result = computeDirectGravity(positions, masses, 2, {
        dimension: 3,
        boundary: 'open',
        boxSize: 4,
        gravityLaw: 'newton-3d',
        gravityConstant: 1,
        softening: 0,
      });
      const forceOnFirst = masses[0]! * result.accelerations[0]!;
      const forceOnSecond = masses[1]! * result.accelerations[3]!;
      approximately(forceOnFirst + forceOnSecond, 0, 1e-12, 'net pair force');
      assert(result.accelerations[0]! > 0 && result.accelerations[3]! < 0, 'particles should attract each other');
    },
  },
  {
    name: 'True 2D Poisson point force scales as 1/r',
    run: () => {
      const accelerationAt = (separation: number): number => {
        const positions = Float64Array.from([0, 0, 0, separation, 0, 0]);
        const masses = Float64Array.from([1, 1]);
        return computeDirectGravity(positions, masses, 2, {
          dimension: 2,
          boundary: 'open',
          boxSize: 8,
          gravityLaw: 'poisson-2d-log',
          gravityConstant: 1,
          softening: 0,
        }).accelerations[0]!;
      };
      approximately(accelerationAt(1) / accelerationAt(2), 2, 1e-12, 'force ratio');
    },
  },
  {
    name: 'Radix-2 FFT round trip restores complex input',
    run: () => {
      const random = new Random(8172);
      const real = new Float64Array(32);
      const imaginary = new Float64Array(32);
      for (let i = 0; i < real.length; i += 1) {
        real[i] = random.gaussian();
        imaginary[i] = random.gaussian();
      }
      const expectedReal = real.slice();
      const expectedImaginary = imaginary.slice();
      fftRadix2Line(real, imaginary, 0, 1, real.length, false);
      fftRadix2Line(real, imaginary, 0, 1, real.length, true);
      arraysApproximately(real, expectedReal, 2e-14, 'FFT real round trip');
      arraysApproximately(imaginary, expectedImaginary, 2e-14, 'FFT imaginary round trip');
    },
  },
  {
    name: 'CIC deposition conserves mass in 2D and 3D periodic meshes',
    run: () => {
      const random = new Random(1908);
      for (const dimension of [2, 3] as const) {
        const count = 173;
        const positions = new Float64Array(3 * count);
        const masses = new Float64Array(count);
        let expectedMass = 0;
        for (let i = 0; i < count; i += 1) {
          positions[3 * i] = random.range(-5, 5);
          positions[3 * i + 1] = random.range(-5, 5);
          positions[3 * i + 2] = dimension === 3 ? random.range(-5, 5) : 0;
          masses[i] = 0.1 + random.uniform();
          expectedMass += masses[i] ?? 0;
        }
        const deposited = depositCicMass(positions, masses, count, dimension, 10, 16);
        let meshMass = 0;
        for (const value of deposited.cellMass) meshMass += value;
        approximately(deposited.totalMass, expectedMass, 2e-13, `${dimension}D input mass`);
        approximately(meshMass, expectedMass, 2e-12, `${dimension}D CIC mesh mass`);
      }
    },
  },
  {
    name: 'Periodic Particle–Mesh gives negligible force for a uniform lattice',
    run: () => {
      for (const dimension of [2, 3] as const) {
        const side = dimension === 3 ? 8 : 16;
        const count = dimension === 3 ? side ** 3 : side ** 2;
        const positions = new Float64Array(3 * count);
        const masses = new Float64Array(count);
        let particle = 0;
        for (let z = 0; z < (dimension === 3 ? side : 1); z += 1) {
          for (let y = 0; y < side; y += 1) {
            for (let x = 0; x < side; x += 1) {
              positions[3 * particle] = (x + 0.5) / side - 0.5;
              positions[3 * particle + 1] = (y + 0.5) / side - 0.5;
              positions[3 * particle + 2] = dimension === 3 ? (z + 0.5) / side - 0.5 : 0;
              masses[particle] = 1 / count;
              particle += 1;
            }
          }
        }
        const result = computeParticleMeshGravity(positions, masses, count, {
          dimension,
          boxSize: 1,
          gridSize: side,
          gravityLaw: dimension === 3 ? 'newton-3d' : 'poisson-2d-log',
          gravityConstant: 1,
        });
        assert(result.maximumAcceleration < 2e-12, `${dimension}D uniform mesh force is ${result.maximumAcceleration}`);
        assert(result.densityContrastRms < 2e-14, `${dimension}D density RMS is ${result.densityContrastRms}`);
        approximately(result.totalMeshMass, 1, 2e-13, `${dimension}D PM mesh mass`);
      }
    },
  },
  {
    name: 'Particle–Mesh perturbation preserves zero net force and returns finite density diagnostics',
    run: () => {
      const side = 12;
      const count = side ** 3;
      const positions = new Float64Array(3 * count);
      const masses = new Float64Array(count);
      let particle = 0;
      for (let z = 0; z < side; z += 1) {
        for (let y = 0; y < side; y += 1) {
          for (let x = 0; x < side; x += 1) {
            const qx = (x + 0.5) / side - 0.5;
            positions[3 * particle] = qx + 0.018 * Math.sin(2 * Math.PI * qx);
            positions[3 * particle + 1] = (y + 0.5) / side - 0.5;
            positions[3 * particle + 2] = (z + 0.5) / side - 0.5;
            masses[particle] = 1 / count;
            particle += 1;
          }
        }
      }
      const result = computeParticleMeshGravity(positions, masses, count, {
        dimension: 3,
        boxSize: 1,
        gridSize: 32,
        gravityLaw: 'newton-3d',
        gravityConstant: 1,
      });
      let forceX = 0;
      let forceY = 0;
      let forceZ = 0;
      for (let i = 0; i < count; i += 1) {
        forceX += (masses[i] ?? 0) * (result.accelerations[3 * i] ?? 0);
        forceY += (masses[i] ?? 0) * (result.accelerations[3 * i + 1] ?? 0);
        forceZ += (masses[i] ?? 0) * (result.accelerations[3 * i + 2] ?? 0);
      }
      assert(result.maximumAcceleration > 0, 'perturbed PM lattice should generate force');
      assert(result.maximumDensity > 0 && result.densityContrastRms > 0, 'PM density diagnostics must be positive');
      assert(Math.hypot(forceX, forceY, forceZ) < 2e-12, `PM net force is ${Math.hypot(forceX, forceY, forceZ)}`);
    },
  },
  {
    name: 'Cosmology enforces a 3D n-cubed particle lattice and compatible periodic PM mesh',
    run: () => {
      const config = getDefaultNBodyConfig('cosmology', 2);
      assert(config.dimension === 3, 'cosmology must be a 3D calculation even when requested from a 2D UI state');
      assert(config.boundary === 'periodic', 'cosmology must use periodic boundaries');
      assert(config.solver === 'particle-mesh', 'cosmology should default to Particle–Mesh');
      assert(config.gravityLaw === 'newton-3d', '3D PM must use the Newtonian Poisson equation');
      assert(config.cosmologyParticlesPerAxis === 32, 'public cosmology default should use 32 particles per axis');
      assert(config.particleCount === config.cosmologyParticlesPerAxis ** 3, 'particle count must be n^3');
      assert(config.pmGridMode === 'auto' && config.pmGridSize === config.cosmologyParticlesPerAxis, 'automatic PM should match particle lattice per axis');

      const highResolution = getDefaultNBodyConfig('cosmology', 3);
      highResolution.cosmologyParticlesPerAxis = 64;
      highResolution.pmGridMode = 'auto';
      const highResolutionSanitized = sanitizeConfig(highResolution) as NBodyConfig;
      assert(highResolutionSanitized.particleCount === 64 ** 3, '64^3 cosmology option should remain available after sanitization');
      assert(highResolutionSanitized.pmGridSize === 64, 'automatic 64^3 cosmology should use a 64^3 PM mesh');

      config.cosmologyParticlesPerAxis = 31;
      config.pmGridMode = 'manual';
      config.pmGridSize = 45;
      config.boundary = 'open';
      const sanitized = sanitizeConfig(config) as NBodyConfig;
      assert(sanitized.cosmologyParticlesPerAxis === 31, 'arbitrary integer particle side should be retained');
      assert(sanitized.particleCount === 31 ** 3, 'sanitized particle count must remain n^3');
      assert(sanitized.pmGridSize === 32, 'manual PM mesh should round to the nearest power of two');
      assert(sanitized.boundary === 'periodic' && sanitized.solver === 'particle-mesh', 'cosmology must restore periodic PM compatibility');
    },
  },

  {
    name: 'Meaningful component labels use contiguous particle-type indices',
    run: () => {
      const twoBody = createNBodyInitialState(getDefaultNBodyConfig('two-body', 3));
      assert(twoBody.particleTypes[0] === 0 && twoBody.particleTypes[1] === 1, 'two-body components should map to legend entries 0 and 1');
      const plummer = createNBodyInitialState(getDefaultNBodyConfig('plummer', 3));
      assert(Array.from(plummer.particleTypes).every((value) => value === 0), 'single-component Plummer particles should not receive arbitrary labels');
      const blast = createSphInitialState(getDefaultSphConfig('blast-wave', 2));
      const blastTypes = new Set(Array.from(blast.particleTypes));
      assert(blastTypes.has(0) && blastTypes.has(1) && blastTypes.size === 2, 'blast-wave component labels should be contiguous 0/1');
    },
  },
  {
    name: 'Cosmological IC mass matches the mean matter density and uses one meaningful component',
    run: () => {
      const config = getDefaultNBodyConfig('cosmology', 3);
      config.cosmologyParticlesPerAxis = 8;
      config.pmGridMode = 'auto';
      const sanitized = sanitizeConfig(config) as NBodyConfig;
      const initial = createNBodyInitialState(sanitized);
      let totalMass = 0;
      for (const mass of initial.masses) totalMass += mass;
      const expected = meanMatterDensityCode(sanitized.cosmology, sanitized.gravityConstant) * sanitized.boxSize ** 3;
      approximately(totalMass, expected, 2e-12 * expected, 'cosmological code mass');
      assert(initial.actualCount === 8 ** 3, 'IC particle count must be 8^3');
      assert(Array.from(initial.particleTypes).every((value) => value === 0), 'cosmology should have one CDM/WDM component label');
    },
  },
  {
    name: 'Cosmological Particle–Mesh growth becomes nonlinear by z=0 while conserving mass',
    run: async () => {
      const config = getDefaultNBodyConfig('cosmology', 3);
      // Use the public default spatial sampling: 16^3 particles on a 16^3 PM mesh.
      // The intentionally coarse 8^3 option is useful for demonstrations but
      // cannot represent a robust nonlinear density field in a 50 Mpc/h box.
      config.cosmologyParticlesPerAxis = 16;
      config.pmGridMode = 'auto';
      config.initialRedshift = 49;
      config.finalRedshift = 0;
      config.timeStep = 0.02;
      const engine = new NBodyEngine(sanitizeConfig(config) as NBodyConfig);
      await engine.initialize();
      const initial = engine.getDiagnostics();
      assert(initial.densityContrastRms > 0 && initial.densityContrastRms < 0.2, `initial RMS should be linear, got ${initial.densityContrastRms}`);
      const frame = engine.getFrame();
      assert(frame.metadata.densityInterpretation.includes('位相空間密度ではありません'), 'density metadata must distinguish configuration and phase space');
      assert(Number.isNaN(initial.totalEnergy), 'plain Newtonian total energy should not be presented for cosmology');
      while (await engine.step()) { /* evolve to final redshift */ }
      const evolved = engine.getDiagnostics();
      assert(evolved.redshift !== null && Math.abs(evolved.redshift) < 1e-10, `final redshift is ${evolved.redshift}`);
      assert(evolved.densityContrastRms > Math.max(0.8, 8 * initial.densityContrastRms), `structure did not grow enough: ${initial.densityContrastRms} -> ${evolved.densityContrastRms}`);
      assert(evolved.maximumDensity > 2, `maximum rho/rhobar should exceed two, got ${evolved.maximumDensity}`);
      assert(Math.abs(evolved.relativeMassError) < 1e-14, `PM mass drift is ${evolved.relativeMassError}`);
    },
  },
  {
    name: 'Galaxy encounter preset reaches a close overlapping passage before its end time',
    run: async () => {
      const config = getDefaultNBodyConfig('galaxy-encounter', 3);
      config.particleCount = 256;
      config.timeStep = 0.02;
      config.endTime = 14;
      const engine = new NBodyEngine(config);
      await engine.initialize();
      const nucleusSeparation = (): number => {
        const frame = engine.getFrame();
        const locate = (type: number): [number, number, number] => {
          for (let i = 0; i < frame.count; i += 1) {
            if ((frame.particleTypes[i] ?? -1) !== type) continue;
            return [frame.positions[3 * i] ?? 0, frame.positions[3 * i + 1] ?? 0, frame.positions[3 * i + 2] ?? 0];
          }
          throw new Error(`nucleus type ${type} not found`);
        };
        const first = locate(1);
        const second = locate(3);
        return Math.hypot(second[0] - first[0], second[1] - first[1], second[2] - first[2]);
      };
      const initialSeparation = nucleusSeparation();
      let minimum = initialSeparation;
      while (await engine.step()) minimum = Math.min(minimum, nucleusSeparation());
      assert(initialSeparation > 5, `initial separation should be clearly detached, got ${initialSeparation}`);
      assert(minimum < 1.5, `galaxy nuclei never reached a close passage: min=${minimum}`);
      assert(engine.getDiagnostics().terminationDescription.includes('collisionless'), 'termination text should explain collisionless encounter behavior');
    },
  },
  {
    name: 'Barnes-Hut acceleration tracks direct summation for a random cloud',
    run: () => {
      const count = 256;
      const random = new Random(1234);
      const positions = new Float64Array(3 * count);
      const masses = new Float64Array(count);
      for (let i = 0; i < count; i += 1) {
        positions[3 * i] = random.gaussian();
        positions[3 * i + 1] = random.gaussian();
        positions[3 * i + 2] = random.gaussian();
        masses[i] = 1 / count;
      }
      const direct = computeDirectGravity(positions, masses, count, {
        dimension: 3,
        boundary: 'open',
        boxSize: 10,
        gravityLaw: 'newton-3d',
        gravityConstant: 1,
        softening: 0.03,
      }).accelerations;
      const tree = computeBarnesHutGravity(positions, masses, count, {
        dimension: 3,
        gravityLaw: 'newton-3d',
        gravityConstant: 1,
        softening: 0.03,
        openingAngle: 0.5,
      }).accelerations;
      let numerator = 0;
      let denominator = 0;
      for (let i = 0; i < direct.length; i += 1) {
        numerator += (tree[i]! - direct[i]!) ** 2;
        denominator += direct[i]! ** 2;
      }
      const relativeRms = Math.sqrt(numerator / denominator);
      assert(relativeRms < 0.04, `Barnes-Hut relative RMS error is ${relativeRms}`);
    },
  },
  {
    name: 'Disjoint direct-gravity pair ranges reduce to the serial result',
    run: () => {
      const count = 79;
      const random = new Random(5501);
      const positions = new Float64Array(3 * count);
      const masses = new Float64Array(count);
      for (let i = 0; i < count; i += 1) {
        positions[3 * i] = random.gaussian();
        positions[3 * i + 1] = random.gaussian();
        positions[3 * i + 2] = random.gaussian();
        masses[i] = 0.1 + random.uniform();
      }
      const options = {
        dimension: 3 as const,
        boundary: 'open' as const,
        boxSize: 12,
        gravityLaw: 'newton-3d' as const,
        gravityConstant: 0.8,
        softening: 0.025,
      };
      const serial = computeDirectGravity(positions, masses, count, options).accelerations;
      const reduced = new Float64Array(3 * count);
      for (const [start, end] of [[0, 9], [9, 25], [25, 49], [49, count]] as const) {
        const partial = computeDirectGravityPairRange(positions, masses, count, options, start, end);
        for (let i = 0; i < reduced.length; i += 1) reduced[i] = (reduced[i] ?? 0) + (partial[i] ?? 0);
      }
      arraysApproximately(reduced, serial, 2e-14, 'direct range reduction');
    },
  },
  {
    name: 'Barnes-Hut target ranges assemble to the full-tree result',
    run: () => {
      const count = 193;
      const random = new Random(90210);
      const positions = new Float64Array(3 * count);
      const masses = new Float64Array(count);
      for (let i = 0; i < count; i += 1) {
        positions[3 * i] = random.gaussian();
        positions[3 * i + 1] = random.gaussian();
        positions[3 * i + 2] = random.gaussian();
        masses[i] = 1 / count;
      }
      const options = {
        dimension: 3 as const,
        gravityLaw: 'newton-3d' as const,
        gravityConstant: 1,
        softening: 0.04,
        openingAngle: 0.55,
      };
      const full = computeBarnesHutGravity(positions, masses, count, options).accelerations;
      const assembled = new Float64Array(3 * count);
      for (const [start, end] of [[0, 31], [31, 83], [83, 141], [141, count]] as const) {
        const range = computeBarnesHutGravityRange(positions, masses, count, options, start, end);
        assembled.set(range.accelerations, 3 * range.startIndex);
      }
      arraysApproximately(assembled, full, 1e-15, 'Barnes-Hut range assembly');
    },
  },
  {
    name: 'SPH density and hydrodynamic target ranges assemble to the serial kernels',
    run: () => {
      const side = 12;
      const count = side * side;
      const positions = new Float64Array(3 * count);
      const velocities = new Float64Array(3 * count);
      const masses = new Float64Array(count);
      const internalEnergy = new Float64Array(count);
      for (let y = 0; y < side; y += 1) {
        for (let x = 0; x < side; x += 1) {
          const i = y * side + x;
          positions[3 * i] = (x + 0.5) / side;
          positions[3 * i + 1] = (y + 0.5) / side;
          velocities[3 * i] = 0.03 * Math.sin((2 * Math.PI * y) / side);
          velocities[3 * i + 1] = 0.02 * Math.cos((2 * Math.PI * x) / side);
          masses[i] = 1 / count;
          internalEnergy[i] = 1 + 0.1 * Math.sin((2 * Math.PI * x) / side);
        }
      }
      const options = {
        dimension: 2 as const,
        boundary: 'periodic' as const,
        boxSize: 1,
        smoothingLength: 0.13,
        viscosityAlpha: 1,
        viscosityBeta: 2,
      };
      const fullDensity = computeSphDensityRange(positions, masses, count, options, 0, count);
      const density = new Float64Array(count);
      const neighbors = new Uint16Array(count);
      for (const [start, end] of [[0, 31], [31, 76], [76, 109], [109, count]] as const) {
        const range = computeSphDensityRange(positions, masses, count, options, start, end);
        density.set(range.density, range.startIndex);
        neighbors.set(range.neighborCounts, range.startIndex);
      }
      arraysApproximately(density, fullDensity.density, 1e-15, 'SPH density ranges');
      arraysApproximately(neighbors, fullDensity.neighborCounts, 0, 'SPH neighbor ranges');

      const input = {
        positions,
        velocities,
        masses,
        internalEnergy,
        count,
        gamma: 5 / 3,
        minimumInternalEnergy: 1e-4,
        cfl: 0.25,
        equationOfState: 'ideal-gas' as const,
        liquidRestDensity: 1000,
        liquidSoundSpeed: 20,
        liquidGamma: 7,
        options,
      };
      const thermo = prepareSphThermodynamics(input, density, neighbors);
      const fullHydro = computeSphHydroRange(
        positions, velocities, masses, density, thermo.pressure, thermo.soundSpeed, count, options, 0, count,
      );
      const acceleration = new Float64Array(3 * count);
      const energyRate = new Float64Array(count);
      for (const [start, end] of [[0, 37], [37, 80], [80, 121], [121, count]] as const) {
        const range = computeSphHydroRange(
          positions, velocities, masses, density, thermo.pressure, thermo.soundSpeed, count, options, start, end,
        );
        acceleration.set(range.acceleration, 3 * range.startIndex);
        energyRate.set(range.internalEnergyRate, range.startIndex);
      }
      arraysApproximately(acceleration, fullHydro.acceleration, 1e-15, 'SPH acceleration ranges');
      arraysApproximately(energyRate, fullHydro.internalEnergyRate, 1e-15, 'SPH energy-rate ranges');
    },
  },
  {
    name: 'Resource estimator accounts for particle count, Worker copies, RAM percentage and safety blocking',
    run: () => {
      const hardware: HardwareProfile = {
        logicalProcessors: 12,
        browserDeviceMemoryGiB: 16,
        jsHeapLimitBytes: 4 * 1024 ** 3,
        crossOriginIsolated: false,
        preciseMemoryMeasurementAvailable: false,
      };
      const visualization = defaultVisualizationConfig();
      const config = getDefaultNBodyConfig('plummer', 3);
      config.particleCount = 10000;
      config.solver = 'barnes-hut';
      const oneWorker: RuntimeConfig = {
        requestedComputeWorkers: 1,
        systemMemoryGiB: 16,
        memorySource: 'manual',
        unsafeMemoryOverride: false,
      };
      const fourWorkers: RuntimeConfig = { ...oneWorker, requestedComputeWorkers: 4 };
      const one = estimateResources(config, oneWorker, hardware, visualization);
      const four = estimateResources(config, fourWorkers, hardware, visualization);
      assert(four.peakBytes > one.peakBytes, 'Worker copies must increase the estimated peak memory');
      approximately(four.memoryPercent ?? 0, (100 * four.peakGiB) / 16, 1e-12, 'RAM percentage');
      assert(four.effectiveComputeWorkers === 4, `expected four effective Workers, got ${four.effectiveComputeWorkers}`);
      assert(four.theoreticalThreadSharePercent === 100 / 3, 'thread-share calculation is incorrect');

      const larger = { ...config, particleCount: 50000 };
      const largerEstimate = estimateResources(larger, fourWorkers, hardware, visualization);
      assert(largerEstimate.peakBytes > four.peakBytes, 'more particles must require more estimated memory');
      const unsafe = estimateResources(
        larger,
        { ...fourWorkers, systemMemoryGiB: 0.05 },
        { ...hardware, jsHeapLimitBytes: null },
        visualization,
      );
      assert(unsafe.risk === 'blocked', `tiny RAM budget should block initialization, got ${unsafe.risk}`);

      const twoBody = getDefaultNBodyConfig('two-body', 3);
      const twoBodyEstimate = estimateResources(
        twoBody,
        { ...fourWorkers, requestedComputeWorkers: 8 },
        hardware,
        visualization,
      );
      assert(twoBodyEstimate.effectiveComputeWorkers === 1, 'one particle pair cannot use multiple compute lanes');
    },
  },
  {
    name: 'Collisional mode selects direct summation and adaptive timestep can shrink below the maximum',
    run: async () => {
      const selected = getDefaultNBodyConfig('plummer', 3);
      selected.regime = 'collisional';
      selected.solver = 'barnes-hut';
      const sanitized = sanitizeConfig(selected);
      assert(sanitized.engine === 'nbody' && sanitized.solver === 'direct', 'collisional mode must use direct summation');

      const config = getDefaultNBodyConfig('two-body', 3);
      config.timeStep = 1;
      config.adaptiveTimeStep = true;
      config.timeStepEta = 0.025;
      const engine = new NBodyEngine(config);
      await engine.initialize();
      const used = await engine.step();
      assert(used > 0 && used < config.timeStep, `adaptive timestep should shrink, got ${used}`);
    },
  },
  {
    name: 'Leapfrog keeps a softened two-body orbit energetically stable',
    run: async () => {
      const config = getDefaultNBodyConfig('two-body', 3);
      config.timeStep = 0.001;
      config.softening = 1e-4;
      const engine = new NBodyEngine(config);
      await engine.initialize();
      for (let i = 0; i < 6000; i += 1) await engine.step();
      const diagnostics = engine.getDiagnostics();
      assert(Math.abs(diagnostics.relativeEnergyError) < 2e-5, `energy drift is ${diagnostics.relativeEnergyError}`);
      assert(Math.abs(diagnostics.relativeMassError) < 1e-14, `mass drift is ${diagnostics.relativeMassError}`);
      assert(diagnostics.centerOfMassDrift < 1e-12, `center-of-mass drift is ${diagnostics.centerOfMassDrift}`);
      assert(diagnostics.momentumMagnitude < 1e-12, `momentum drift is ${diagnostics.momentumMagnitude}`);
    },
  },
  {
    name: 'SPH initializes finite density, pressure and diagnostics in 2D and 3D',
    run: async () => {
      for (const dimension of [2, 3] as const) {
        const config = getDefaultSphConfig('blast-wave', dimension);
        config.particleCount = dimension === 2 ? 400 : 216;
        const engine = new SphEngine(config);
        await engine.initialize();
        const frame = engine.getFrame();
        const diagnostics = engine.getDiagnostics();
        assert(frame.count > 0, 'SPH frame is empty');
        assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), 'density must be positive');
        assert(Number.isFinite(diagnostics.totalEnergy), 'total energy must be finite');
        assert(Math.abs(diagnostics.relativeMassError) < 1e-14, `mass drift is ${diagnostics.relativeMassError}`);
        assert(diagnostics.averageNeighbors > 5, `too few neighbors: ${diagnostics.averageNeighbors}`);
      }
    },
  },
  {
    name: 'Automatic PM policies support arbitrary n-cubed particle lattices',
    run: () => {
      assert(automaticPmGridSize(40, 'speed') === 32, 'speed policy should use the lower radix-2 mesh');
      assert(automaticPmGridSize(40, 'balanced') === 32, 'balanced policy should choose the nearest radix-2 mesh');
      assert(automaticPmGridSize(40, 'resolution') === 64, 'resolution policy should use the upper radix-2 mesh');
      const config = getDefaultNBodyConfig('cosmology', 3);
      config.cosmologyParticlesPerAxis = 47;
      config.pmGridMode = 'auto';
      config.pmGridPolicy = 'resolution';
      const sanitized = sanitizeConfig(config) as NBodyConfig;
      assert(sanitized.particleCount === 47 ** 3, '47^3 particles should be accepted');
      assert(sanitized.pmGridSize === 64, '47 particles per axis should use a 64^3 resolution mesh');
    },
  },
  {
    name: 'Every public scenario has a finite, internally consistent initial state',
    run: () => {
      for (const entry of N_BODY_SCENARIOS) {
        const config = getDefaultNBodyConfig(entry.key, entry.key === 'planetesimal-ring' ? 2 : 3);
        if (entry.key === 'cosmology') config.cosmologyParticlesPerAxis = 8;
        else config.particleCount = Math.min(config.particleCount, 180);
        const sanitized = sanitizeConfig(config) as NBodyConfig;
        const state = createNBodyInitialState(sanitized);
        assert(state.actualCount > 0, `${entry.key}: empty N-body state`);
        assert(state.positions.length === 3 * state.actualCount, `${entry.key}: position length mismatch`);
        assert(Array.from(state.positions).every(Number.isFinite), `${entry.key}: non-finite position`);
        assert(Array.from(state.velocities).every(Number.isFinite), `${entry.key}: non-finite velocity`);
        assert(Array.from(state.masses).every((value) => Number.isFinite(value) && value > 0), `${entry.key}: invalid mass`);
      }
      for (const entry of SPH_SCENARIOS) {
        const config = getDefaultSphConfig(entry.key, ['stable-cloud', 'jeans-collapse', 'rotating-cloud'].includes(entry.key) ? 3 : 2);
        config.particleCount = config.dimension === 3 ? 125 : 196;
        const sanitized = sanitizeConfig(config);
        assert(sanitized.engine === 'sph', `${entry.key}: sanitization changed engine`);
        const state = createSphInitialState(sanitized as ReturnType<typeof getDefaultSphConfig>);
        assert(state.actualCount > 0, `${entry.key}: empty SPH state`);
        assert(Array.from(state.positions).every(Number.isFinite), `${entry.key}: non-finite position`);
        assert(Array.from(state.velocities).every(Number.isFinite), `${entry.key}: non-finite velocity`);
        assert(Array.from(state.masses).every((value) => Number.isFinite(value) && value > 0), `${entry.key}: invalid mass`);
        assert(Array.from(state.internalEnergy).every((value) => Number.isFinite(value) && value >= 0), `${entry.key}: invalid internal energy`);
      }
      for (const entry of MESH_SCENARIOS) {
        const config = getDefaultMeshConfig(entry.key);
        config.cellCount = 64;
        const engine = new MovingMeshEngine(config);
        engine.initialize();
        const frame = engine.getFrame();
        assert(frame.count === 64, `${entry.key}: wrong cell count`);
        assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), `${entry.key}: invalid cell density`);
      }
    },
  },
  {
    name: 'All SPH scenarios advance one finite hydrodynamic step at reduced resolution',
    run: async () => {
      for (const entry of SPH_SCENARIOS) {
        const dimension = (['stable-cloud', 'jeans-collapse', 'rotating-cloud'] as SphScenario[]).includes(entry.key) ? 3 : 2;
        const config = getDefaultSphConfig(entry.key, dimension);
        config.particleCount = dimension === 3 ? 125 : 196;
        config.computeWorkers = 1;
        config.timeStep = Math.min(config.timeStep, 2e-4);
        const engine = new SphEngine(config);
        await engine.initialize();
        const dt = await engine.step();
        const diagnostics = engine.getDiagnostics();
        assert(dt > 0 && Number.isFinite(dt), `${entry.key}: invalid timestep ${dt}`);
        assert(Number.isFinite(diagnostics.totalMass) && diagnostics.totalMass > 0, `${entry.key}: invalid total mass`);
        assert(Number.isFinite(diagnostics.totalEnergy), `${entry.key}: invalid total energy`);
        assert(Number.isFinite(diagnostics.maximumDensity) && diagnostics.maximumDensity > 0, `${entry.key}: invalid maximum density`);
        engine.dispose();
      }
    },
  },
  {
    name: 'Tait liquid equation of state produces finite positive pressure',
    run: async () => {
      const config = getDefaultSphConfig('dam-break', 2);
      config.particleCount = 196;
      const engine = new SphEngine(config);
      await engine.initialize();
      const frame = engine.getFrame();
      assert(frame.metadata.availableChannels.includes('pressure'), 'liquid pressure channel should be available');
      assert(Array.from(frame.pressure).every((value) => Number.isFinite(value) && value >= 0), 'Tait pressure must be non-negative and finite');
      assert(Math.max(...frame.pressure) > 0, 'compressed liquid particles should carry positive pressure');
      await engine.step();
      assert(Number.isFinite(engine.getDiagnostics().totalEnergy), 'liquid diagnostics should remain finite after a step');
      engine.dispose();
    },
  },
  {
    name: 'Compact-remnant explorer is explicit, finite and non-monotonic in the islands mode',
    run: () => {
      const eighteen = estimateCompactRemnant(18, 1, 'illustrative-islands');
      const twenty = estimateCompactRemnant(20, 1, 'illustrative-islands');
      assert(eighteen.kind === 'black-hole', '18 Msun illustrative point should form a black hole');
      assert(twenty.kind === 'neutron-star', '20 Msun illustrative point should return to a neutron-star island');
      assert(eighteen.remnantMassSolar > twenty.remnantMassSolar, 'non-monotonic illustrative outcome should be visible');
      const energetic = estimateCompactRemnant(25, 2, 'rapid-fallback-toy');
      const weak = estimateCompactRemnant(25, 0.4, 'rapid-fallback-toy');
      assert(weak.fallbackFraction > energetic.fallbackFraction, 'weaker explosion should produce more fallback in the toy model');
      assert(weak.warning.includes('教育用'), 'model warning must be explicit');
    },
  },
  {
    name: 'ALE HLLC flux is Galilean-consistent for a uniform state moving with the face',
    run: () => {
      const state = { rho: 1.7, velocity: 0.8, pressure: 2.2 };
      const flux = hllAleFlux(state, state, 1.4, 0.8);
      approximately(flux.mass, 0, 1e-12, 'co-moving mass flux');
      approximately(flux.energy, 0.8 * state.pressure, 1e-12, 'co-moving energy flux');
      approximately(flux.momentum, state.pressure, 1e-12, 'co-moving momentum flux');
    },
  },
  {
    name: 'Fixed and moving finite-volume meshes conserve periodic contact-test totals',
    run: () => {
      const widths: Record<string, number> = {};
      for (const motion of ['fixed', 'moving'] as const) {
        const config = getDefaultMeshConfig('advected-contact');
        config.cellCount = 128;
        config.meshMotion = motion;
        config.endTime = 0.25;
        const engine = new MovingMeshEngine(config);
        engine.initialize();
        while (engine.getDiagnostics().time < config.endTime - 1e-12) engine.step();
        const diagnostics = engine.getDiagnostics();
        assert(Math.abs(diagnostics.relativeMassError) < 2e-11, `${motion}: mass drift ${diagnostics.relativeMassError}`);
        assert(Math.abs(diagnostics.relativeEnergyError) < 2e-10, `${motion}: energy drift ${diagnostics.relativeEnergyError}`);
        assert(engine.getFrame().cellWidths.every((width) => width > 0), `${motion}: crossed mesh faces`);
        const metric = diagnostics.scenarioMetrics.find((item) => item.label === '接触面の数値幅');
        if (!metric) throw new Error(`${motion}: missing contact-width metric`);
        widths[motion] = Number(metric.value);
      }
      assert((widths.moving ?? Infinity) <= (widths.fixed ?? 0), `moving contact width ${widths.moving} should not exceed fixed ${widths.fixed}`);
    },
  },
  {
    name: 'Resource panel can report low, high and blocked configurations',
    run: () => {
      const hardware: HardwareProfile = { logicalProcessors: 8, browserDeviceMemoryGiB: 8, jsHeapLimitBytes: 2 * 1024 ** 3, crossOriginIsolated: false, preciseMemoryMeasurementAvailable: false };
      const runtime: RuntimeConfig = { requestedComputeWorkers: 1, systemMemoryGiB: 8, memorySource: 'manual', unsafeMemoryOverride: false };
      const visualization = defaultVisualizationConfig();
      const low = estimateResources(getDefaultMeshConfig('sod-shock'), runtime, hardware, visualization);
      assert(low.risk === 'low', `small mesh should be low risk, got ${low.risk}`);
      const highConfig = getDefaultNBodyConfig('plummer', 3);
      highConfig.solver = 'direct'; highConfig.particleCount = 50000; highConfig.endTime = 20;
      const high = estimateResources(highConfig, { ...runtime, requestedComputeWorkers: 4 }, hardware, visualization);
      assert(high.risk === 'high', `large direct run should be high risk, got ${high.risk}`);
      const blocked = estimateResources(highConfig, { ...runtime, systemMemoryGiB: 0.05 }, { ...hardware, jsHeapLimitBytes: null }, visualization);
      assert(blocked.risk === 'blocked', `tiny RAM should block, got ${blocked.risk}`);
      assert(high.estimatedRuntimeSeconds > low.estimatedRuntimeSeconds, 'runtime estimate should distinguish workloads');
    },
  },
  {
    name: 'Euler orbit drifts more than leapfrog under the same timestep',
    run: async () => {
      const errors: Record<string, number> = {};
      for (const integrator of ['leapfrog-kdk', 'euler'] as const) {
        const config = getDefaultNBodyConfig('two-body', 2);
        config.integrator = integrator;
        config.adaptiveTimeStep = false;
        config.timeStep = 0.003;
        const engine = new NBodyEngine(config);
        await engine.initialize();
        for (let i = 0; i < 1800; i += 1) await engine.step();
        errors[integrator] = Math.abs(engine.getDiagnostics().relativeEnergyError);
        engine.dispose();
      }
      assert((errors.euler ?? 0) > 5 * (errors['leapfrog-kdk'] ?? Infinity), `Euler ${errors.euler} should drift more than leapfrog ${errors['leapfrog-kdk']}`);
    },
  },
  {
    name: 'Every N-body scenario advances multiple finite steps at classroom resolution',
    run: async () => {
      for (const entry of N_BODY_SCENARIOS) {
        const dimension = entry.key === 'planetesimal-ring' ? 2 : 3;
        const config = getDefaultNBodyConfig(entry.key, dimension);
        config.computeWorkers = 1;
        if (entry.key === 'cosmology') {
          config.cosmologyParticlesPerAxis = 8;
          config.pmGridMode = 'auto';
          config.pmGridPolicy = 'balanced';
        } else {
          config.particleCount = Math.min(config.particleCount, 96);
          config.timeStep = Math.min(config.timeStep, 0.002);
        }
        const engine = new NBodyEngine(config);
        await engine.initialize();
        for (let step = 0; step < (entry.key === 'cosmology' ? 3 : 8); step += 1) {
          const dt = await engine.step();
          assert(Number.isFinite(dt) && dt > 0, `${entry.key}: invalid dt at step ${step}`);
        }
        const frame = engine.getFrame();
        const diagnostics = engine.getDiagnostics();
        assert(frame.count > 0, `${entry.key}: empty frame after stepping`);
        assert(Array.from(frame.positions).every(Number.isFinite), `${entry.key}: non-finite stepped position`);
        assert(Array.from(frame.velocities).every(Number.isFinite), `${entry.key}: non-finite stepped velocity`);
        assert(Number.isFinite(diagnostics.totalMass) && diagnostics.totalMass > 0, `${entry.key}: invalid stepped mass`);
        assert(Number.isFinite(diagnostics.relativeMassError), `${entry.key}: non-finite mass error`);
        engine.dispose();
      }
    },
  },
  {
    name: 'Every SPH scenario remains finite over a short multi-step stability sweep',
    run: async () => {
      for (const entry of SPH_SCENARIOS) {
        const dimension = (['stable-cloud', 'jeans-collapse', 'rotating-cloud'] as SphScenario[]).includes(entry.key) ? 3 : 2;
        const config = getDefaultSphConfig(entry.key, dimension);
        config.particleCount = dimension === 3 ? 125 : 144;
        config.computeWorkers = 1;
        config.timeStep = Math.min(config.timeStep, 1.5e-4);
        const engine = new SphEngine(config);
        await engine.initialize();
        for (let step = 0; step < 8; step += 1) {
          const dt = await engine.step();
          assert(Number.isFinite(dt) && dt > 0, `${entry.key}: invalid multi-step dt ${dt}`);
        }
        const frame = engine.getFrame();
        const diagnostics = engine.getDiagnostics();
        assert(Array.from(frame.positions).every(Number.isFinite), `${entry.key}: non-finite multi-step position`);
        assert(Array.from(frame.velocities).every(Number.isFinite), `${entry.key}: non-finite multi-step velocity`);
        assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), `${entry.key}: invalid multi-step density`);
        assert(Array.from(frame.pressure).every((value) => Number.isFinite(value) && value >= 0), `${entry.key}: invalid multi-step pressure`);
        assert(Number.isFinite(diagnostics.totalEnergy), `${entry.key}: non-finite multi-step energy`);
        assert(Math.abs(diagnostics.relativeMassError) < 1e-10, `${entry.key}: mass drift ${diagnostics.relativeMassError}`);
        engine.dispose();
      }
    },
  },
  {
    name: 'Every moving-mesh scenario advances conservatively with positive cells',
    run: () => {
      for (const entry of MESH_SCENARIOS) {
        for (const motion of ['fixed', 'moving'] as const) {
          const config = getDefaultMeshConfig(entry.key);
          config.cellCount = 64;
          config.meshMotion = motion;
          config.endTime = Math.min(config.endTime, 0.025);
          const engine = new MovingMeshEngine(config);
          engine.initialize();
          for (let step = 0; step < 12 && engine.getDiagnostics().time < config.endTime; step += 1) {
            const dt = engine.step();
            assert(Number.isFinite(dt) && dt > 0, `${entry.key}/${motion}: invalid dt`);
          }
          const frame = engine.getFrame();
          const diagnostics = engine.getDiagnostics();
          assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), `${entry.key}/${motion}: invalid density`);
          assert(Array.from(frame.pressure).every((value) => Number.isFinite(value) && value > 0), `${entry.key}/${motion}: invalid pressure`);
          assert(Array.from(frame.cellWidths).every((value) => Number.isFinite(value) && value > 0), `${entry.key}/${motion}: invalid cell width`);
          assert(Math.abs(diagnostics.relativeMassError) < 1e-10, `${entry.key}/${motion}: mass drift ${diagnostics.relativeMassError}`);
          assert(Number.isFinite(diagnostics.totalEnergy), `${entry.key}/${motion}: non-finite energy`);
        }
      }
    },
  },
  {
    name: 'Every guided-lab variant sanitizes and yields a finite resource estimate',
    run: () => {
      const hardware: HardwareProfile = { logicalProcessors: 8, browserDeviceMemoryGiB: 16, jsHeapLimitBytes: 4 * 1024 ** 3, crossOriginIsolated: false, preciseMemoryMeasurementAvailable: false };
      const runtime: RuntimeConfig = { requestedComputeWorkers: 2, systemMemoryGiB: 16, memorySource: 'manual', unsafeMemoryOverride: false };
      for (const lab of GUIDED_LABS) {
        const base = sanitizeConfig(lab.createConfig());
        const configurations = [base, ...lab.variants.map((variant) => sanitizeConfig(variant.apply(base)))];
        for (const config of configurations) {
          const estimate = estimateResources(config, runtime, hardware, defaultVisualizationConfig());
          assert(Number.isFinite(estimate.peakBytes) && estimate.peakBytes > 0, `${lab.id}: invalid peak estimate`);
          assert(Number.isFinite(estimate.predictedStepMilliseconds) && estimate.predictedStepMilliseconds >= 0, `${lab.id}: invalid step estimate`);
          assert(Number.isFinite(estimate.estimatedRuntimeSeconds) && estimate.estimatedRuntimeSeconds >= 0, `${lab.id}: invalid runtime estimate`);
          assert(['low', 'moderate', 'high', 'blocked'].includes(estimate.risk), `${lab.id}: invalid risk ${estimate.risk}`);
        }
      }
    },
  },
  {
    name: 'Every guided-lab base and variant initializes and advances at smoke-test resolution',
    run: async () => {
      const reduced = (input: SimulationConfig): SimulationConfig => {
        const config = sanitizeConfig(structuredClone(input));
        config.computeWorkers = 1;
        config.stepsPerFrame = 1;
        if (config.engine === 'nbody') {
          if (config.scenario === 'cosmology') {
            config.cosmologyParticlesPerAxis = 8;
            config.pmGridMode = 'auto';
            config.pmGridPolicy = 'balanced';
          } else {
            config.particleCount = Math.min(config.particleCount, 64);
            config.timeStep = Math.min(config.timeStep, 0.0015);
          }
        } else if (config.engine === 'sph') {
          config.particleCount = config.dimension === 3 ? 125 : 144;
          config.timeStep = Math.min(config.timeStep, 1.5e-4);
        } else {
          config.cellCount = 64;
          config.particleCount = 64;
          config.timeStep = Math.min(config.timeStep, 5e-4);
        }
        return sanitizeConfig(config);
      };

      for (const lab of GUIDED_LABS) {
        const source = lab.createConfig();
        const configurations = [source, ...lab.variants.map((variant) => variant.apply(source))];
        for (let index = 0; index < configurations.length; index += 1) {
          const config = reduced(configurations[index]!);
          const label = index === 0 ? 'base' : lab.variants[index - 1]?.id ?? `variant-${index}`;
          if (config.engine === 'nbody') {
            const engine = new NBodyEngine(config);
            await engine.initialize();
            const dt = await engine.step();
            assert(Number.isFinite(dt) && dt > 0, `${lab.id}/${label}: N-body did not advance`);
            const frame = engine.getFrame();
            assert(Array.from(frame.positions).every(Number.isFinite), `${lab.id}/${label}: non-finite N-body frame`);
            engine.dispose();
          } else if (config.engine === 'sph') {
            const engine = new SphEngine(config);
            await engine.initialize();
            const dt = await engine.step();
            assert(Number.isFinite(dt) && dt > 0, `${lab.id}/${label}: SPH did not advance`);
            const frame = engine.getFrame();
            assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), `${lab.id}/${label}: invalid SPH density`);
            engine.dispose();
          } else {
            const engine = new MovingMeshEngine(config);
            engine.initialize();
            const dt = engine.step();
            assert(Number.isFinite(dt) && dt > 0, `${lab.id}/${label}: ALE did not advance`);
            const frame = engine.getFrame();
            assert(Array.from(frame.cellWidths).every((value) => Number.isFinite(value) && value > 0), `${lab.id}/${label}: invalid ALE cell width`);
          }
        }
      }
    },
  },
  {
    name: 'Coordinator Worker protocol initializes and steps N-body, SPH and ALE engines',
    run: async () => {
      type WorkerScopeMock = {
        onmessage: ((event: { data: WorkerRequest }) => void) | null;
        postMessage: (message: WorkerResponse, transfer?: unknown[]) => void;
      };
      const globalRecord = globalThis as unknown as Record<string, unknown>;
      const previousSelf = globalRecord.self;
      let pendingResolve: ((message: WorkerResponse) => void) | null = null;
      const scope: WorkerScopeMock = {
        onmessage: null,
        postMessage: (message) => {
          const resolve = pendingResolve;
          pendingResolve = null;
          resolve?.(message);
        },
      };
      globalRecord.self = scope;
      await import('../src/workers/simulation.worker.js');
      assert(typeof scope.onmessage === 'function', 'coordinator Worker did not install onmessage');

      const send = (request: WorkerRequest): Promise<WorkerResponse> => new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingResolve = null;
          reject(new Error(`Worker protocol timeout for ${request.type}`));
        }, 10000);
        pendingResolve = (message) => {
          clearTimeout(timer);
          resolve(message);
        };
        scope.onmessage?.({ data: request });
      });
      const runtime: RuntimeConfig = { requestedComputeWorkers: 1, systemMemoryGiB: 8, memorySource: 'manual', unsafeMemoryOverride: false };
      const configs = [
        (() => { const config = getDefaultNBodyConfig('plummer', 3); config.particleCount = 64; return config; })(),
        (() => { const config = getDefaultSphConfig('sod-shock', 2); config.particleCount = 100; return config; })(),
        (() => { const config = getDefaultMeshConfig('advected-contact'); config.cellCount = 64; return config; })(),
      ];
      for (const config of configs) {
        const initialized = await send({ type: 'init', config, runtime });
        assert(initialized.type === 'frame', `${config.engine}: init returned an error`);
        if (initialized.type !== 'frame') continue;
        assert(initialized.diagnostics.engine === config.engine, `${config.engine}: wrong engine in diagnostics`);
        assert(initialized.frame.count > 0, `${config.engine}: empty Worker frame`);
        const stepped = await send({ type: 'step', steps: 2 });
        assert(stepped.type === 'frame', `${config.engine}: step returned an error`);
        if (stepped.type === 'frame') {
          assert(stepped.diagnostics.step > initialized.diagnostics.step, `${config.engine}: Worker step did not advance`);
          assert(Array.from(stepped.frame.positions).every(Number.isFinite), `${config.engine}: non-finite Worker frame`);
        }
      }
      scope.onmessage?.({ data: { type: 'dispose' } });
      globalRecord.self = previousSelf;
    },
  },
  {
    name: 'Guided laboratory catalogue is complete and contains answerable prompts',
    run: () => {
      assert(GUIDED_LABS.length >= 15, `expected at least 15 guided labs, got ${GUIDED_LABS.length}`);
      assert(new Set(GUIDED_LABS.map((lab) => lab.id)).size === GUIDED_LABS.length, 'lab IDs must be unique');
      for (const lab of GUIDED_LABS) {
        assert(lab.objective.length > 20, `${lab.id}: objective is too short`);
        assert(lab.procedure.length >= 2, `${lab.id}: procedure is incomplete`);
        assert(lab.questions.length >= 1, `${lab.id}: no practice question`);
        assert(lab.questions.every((question) => question.hint.length > 0 && question.answer.length > 0), `${lab.id}: missing hint or answer`);
        const config = sanitizeConfig(lab.createConfig());
        assert(config.engine === lab.createConfig().engine, `${lab.id}: lab config changes engine during sanitization`);
      }
      const visualization = sanitizeVisualizationConfig({ displayMode: 'density', densityResolution: 190, colorChannel: 'divergence' });
      assert(visualization.densityResolution === 192, 'density grid should sanitize to a multiple of 16');
    },
  },

];

let failures = 0;
for (const test of tests) {
  try {
    await test.run();
    console.log(`✓ ${test.name}`);
  } catch (error) {
    failures += 1;
    console.error(`✗ ${test.name}`);
    console.error(error instanceof Error ? error.stack : error);
  }
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${tests.length} tests passed.`);
}
