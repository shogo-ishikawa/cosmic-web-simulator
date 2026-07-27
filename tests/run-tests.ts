declare const process: { exitCode?: number };

import {
  defaultVisualizationConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
  sanitizeConfig,
} from '../src/core/config.js';
import { prepareSphThermodynamics } from '../src/core/compute.js';
import { getCosmologyPreset, warmDarkMatterTransfer } from '../src/core/cosmology.js';
import { Random } from '../src/core/random.js';
import { estimateResources } from '../src/core/resources.js';
import type { HardwareProfile, NBodyConfig, RuntimeConfig } from '../src/core/types.js';
import { computeBarnesHutGravity, computeBarnesHutGravityRange } from '../src/nbody/barnesHut.js';
import { computeDirectGravity, computeDirectGravityPairRange } from '../src/nbody/direct.js';
import { NBodyEngine } from '../src/nbody/engine.js';
import {
  computeParticleMeshGravity,
  depositCicMass,
  fftRadix2Line,
} from '../src/nbody/particleMesh.js';
import { SphEngine } from '../src/sph/engine.js';
import { cubicSplineKernel } from '../src/sph/kernel.js';
import { computeSphDensityRange, computeSphHydroRange } from '../src/sph/parallelKernels.js';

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
    name: 'Cosmology defaults to a compatible periodic Particle–Mesh configuration',
    run: () => {
      const threeDimensional = getDefaultNBodyConfig('cosmology', 3);
      assert(threeDimensional.boundary === 'periodic', '3D cosmology must use periodic boundaries');
      assert(threeDimensional.solver === 'particle-mesh', '3D cosmology should default to Particle–Mesh');
      assert(threeDimensional.gravityLaw === 'newton-3d', '3D PM must use the Newtonian Poisson equation');

      const twoDimensional = getDefaultNBodyConfig('cosmology', 2);
      assert(twoDimensional.solver === 'particle-mesh', '2D cosmology should default to Particle–Mesh');
      assert(twoDimensional.gravityLaw === 'poisson-2d-log', '2D PM must represent the true 2D Poisson equation');

      threeDimensional.pmGridSize = 45;
      assert((sanitizeConfig(threeDimensional) as NBodyConfig).pmGridSize === 32, 'PM mesh size should round to the nearest power of two');
      threeDimensional.boundary = 'open';
      assert((sanitizeConfig(threeDimensional) as NBodyConfig).solver === 'direct', 'PM must fall back when periodic compatibility is lost');
    },
  },
  {
    name: 'Cosmological Particle–Mesh engine advances with finite density diagnostics and conserved mass',
    run: async () => {
      const config = getDefaultNBodyConfig('cosmology', 3);
      config.particleCount = 216;
      config.pmGridSize = 16;
      config.timeStep = 0.002;
      const engine = new NBodyEngine(sanitizeConfig(config) as NBodyConfig);
      await engine.initialize();
      const initial = engine.getDiagnostics();
      assert(Number.isFinite(initial.maximumDensity) && initial.maximumDensity > 0, 'initial PM density must be finite');
      assert(Number.isFinite(initial.densityContrastRms) && initial.densityContrastRms > 0, 'initial density contrast must be finite');
      assert(Number.isNaN(initial.potentialEnergy), 'PM pair potential should not be reported as a mismatched diagnostic');
      await engine.step();
      const evolved = engine.getDiagnostics();
      assert(evolved.step === 1, `expected one PM step, got ${evolved.step}`);
      assert(Number.isFinite(evolved.maximumAcceleration), 'PM acceleration must remain finite');
      assert(Math.abs(evolved.relativeMassError) < 1e-14, `PM mass drift is ${evolved.relativeMassError}`);
      assert(evolved.scaleFactor !== null && evolved.scaleFactor > (initial.scaleFactor ?? 0), 'scale factor should advance');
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
