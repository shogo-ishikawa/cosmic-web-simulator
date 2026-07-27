declare const process: { exitCode?: number };

import { getDefaultNBodyConfig, getDefaultSphConfig, sanitizeConfig } from '../src/core/config.js';
import { getCosmologyPreset, warmDarkMatterTransfer } from '../src/core/cosmology.js';
import { Random } from '../src/core/random.js';
import { computeBarnesHutGravity } from '../src/nbody/barnesHut.js';
import { computeDirectGravity } from '../src/nbody/direct.js';
import { NBodyEngine } from '../src/nbody/engine.js';
import { SphEngine } from '../src/sph/engine.js';
import { cubicSplineKernel } from '../src/sph/kernel.js';

interface TestCase {
  name: string;
  run: () => void;
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function approximately(actual: number, expected: number, tolerance: number, label: string): void {
  assert(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual}`);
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
    name: 'Collisional mode selects direct summation and adaptive timestep can shrink below the maximum',
    run: () => {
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
      engine.initialize();
      const used = engine.step();
      assert(used > 0 && used < config.timeStep, `adaptive timestep should shrink, got ${used}`);
    },
  },
  {
    name: 'Leapfrog keeps a softened two-body orbit energetically stable',
    run: () => {
      const config = getDefaultNBodyConfig('two-body', 3);
      config.timeStep = 0.001;
      config.softening = 1e-4;
      const engine = new NBodyEngine(config);
      engine.initialize();
      for (let i = 0; i < 6000; i += 1) engine.step();
      const diagnostics = engine.getDiagnostics();
      assert(Math.abs(diagnostics.relativeEnergyError) < 2e-5, `energy drift is ${diagnostics.relativeEnergyError}`);
      assert(diagnostics.momentumMagnitude < 1e-12, `momentum drift is ${diagnostics.momentumMagnitude}`);
    },
  },
  {
    name: 'SPH initializes finite density, pressure and diagnostics in 2D and 3D',
    run: () => {
      for (const dimension of [2, 3] as const) {
        const config = getDefaultSphConfig('blast-wave', dimension);
        config.particleCount = dimension === 2 ? 400 : 216;
        const engine = new SphEngine(config);
        engine.initialize();
        const frame = engine.getFrame();
        const diagnostics = engine.getDiagnostics();
        assert(frame.count > 0, 'SPH frame is empty');
        assert(Array.from(frame.density).every((value) => Number.isFinite(value) && value > 0), 'density must be positive');
        assert(Number.isFinite(diagnostics.totalEnergy), 'total energy must be finite');
        assert(diagnostics.averageNeighbors > 5, `too few neighbors: ${diagnostics.averageNeighbors}`);
      }
    },
  },
];

let failures = 0;
for (const test of tests) {
  try {
    test.run();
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
