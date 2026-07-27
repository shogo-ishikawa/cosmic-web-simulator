import { expansionE } from '../core/cosmology.js';
import { applyBoundary, minimumImage, vectorMagnitude } from '../core/math.js';
import type { DiagnosticsSnapshot, NBodyConfig, SimulationEngine, SimulationFrame } from '../core/types.js';
import { computeBarnesHutGravity } from './barnesHut.js';
import { computeDirectGravity, computePairPotentialEnergy } from './direct.js';
import { createNBodyInitialState } from './initialConditions.js';
import { NBodyState } from './state.js';

export class NBodyEngine implements SimulationEngine {
  public readonly config: NBodyConfig;
  private state!: NBodyState;
  private accelerations = new Float64Array(0);
  private canonicalMomenta: Float64Array | null = null;
  private stepCount = 0;
  private time = 0;
  private scaleFactor = 1;
  private maximumAcceleration = 0;
  private initialTotalEnergy = Number.NaN;
  private lastDtUsed = 0;
  private lastTreeNodeCount = 0;

  public constructor(config: NBodyConfig) {
    this.config = config;
  }

  public initialize(): void {
    const initial = createNBodyInitialState(this.config);
    this.state = new NBodyState(initial);
    this.config.particleCount = this.state.count;
    this.stepCount = 0;
    this.time = 0;
    this.lastDtUsed = 0;
    this.lastTreeNodeCount = 0;
    this.scaleFactor = this.config.scenario === 'cosmology' ? 1 / (1 + this.config.initialRedshift) : 1;
    this.canonicalMomenta = null;

    if (this.config.scenario === 'cosmology') {
      this.canonicalMomenta = new Float64Array(this.state.velocities.length);
      const a2 = this.scaleFactor * this.scaleFactor;
      for (let i = 0; i < this.state.velocities.length; i += 1) {
        this.canonicalMomenta[i] = (this.state.velocities[i] ?? 0) * a2;
      }
    }

    this.recomputeAccelerations();
    this.initialTotalEnergy = this.computeEnergies().total;
  }

  private gravityOptions() {
    return {
      dimension: this.config.dimension,
      boundary: this.config.boundary,
      boxSize: this.config.boxSize,
      gravityLaw: this.config.gravityLaw,
      gravityConstant: this.config.gravityConstant,
      softening: this.config.softening,
    } as const;
  }

  private recomputeAccelerations(): void {
    if (this.config.solver === 'barnes-hut' && this.config.boundary === 'open') {
      const result = computeBarnesHutGravity(this.state.positions, this.state.masses, this.state.count, {
        dimension: this.config.dimension,
        gravityLaw: this.config.gravityLaw,
        gravityConstant: this.config.gravityConstant,
        softening: this.config.softening,
        openingAngle: this.config.openingAngle,
      }, this.accelerations);
      this.accelerations = result.accelerations;
      this.maximumAcceleration = result.maximumAcceleration;
      this.lastTreeNodeCount = result.nodeCount;
      return;
    }

    const result = computeDirectGravity(
      this.state.positions,
      this.state.masses,
      this.state.count,
      this.gravityOptions(),
      this.accelerations,
    );
    this.accelerations = result.accelerations;
    this.maximumAcceleration = result.maximumAcceleration;
    this.lastTreeNodeCount = 0;
  }

  private selectNewtonianTimeStep(): number {
    if (!this.config.adaptiveTimeStep) return this.config.timeStep;
    const encounterScale = Math.max(
      this.config.softening,
      this.config.contactModel === 'merge' ? this.config.collisionRadius : 0,
      this.config.boxSize * 1e-6,
    );
    const acceleration = Math.max(this.maximumAcceleration, 1e-30);
    const criterion = Math.sqrt((2 * this.config.timeStepEta * encounterScale) / acceleration);
    return Math.max(1e-8, Math.min(this.config.timeStep, criterion));
  }

  private stepNewtonian(): number {
    const dt = this.selectNewtonianTimeStep();
    const count = this.state.count;
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      this.state.velocities[offset] = (this.state.velocities[offset] ?? 0) + 0.5 * dt * (this.accelerations[offset] ?? 0);
      this.state.velocities[offset + 1] =
        (this.state.velocities[offset + 1] ?? 0) + 0.5 * dt * (this.accelerations[offset + 1] ?? 0);
      this.state.velocities[offset + 2] =
        this.config.dimension === 3
          ? (this.state.velocities[offset + 2] ?? 0) + 0.5 * dt * (this.accelerations[offset + 2] ?? 0)
          : 0;

      this.state.positions[offset] = (this.state.positions[offset] ?? 0) + dt * (this.state.velocities[offset] ?? 0);
      this.state.positions[offset + 1] =
        (this.state.positions[offset + 1] ?? 0) + dt * (this.state.velocities[offset + 1] ?? 0);
      this.state.positions[offset + 2] =
        this.config.dimension === 3
          ? (this.state.positions[offset + 2] ?? 0) + dt * (this.state.velocities[offset + 2] ?? 0)
          : 0;
    }

    applyBoundary(
      this.state.positions,
      this.state.velocities,
      this.state.count,
      this.config.dimension,
      this.config.boxSize,
      this.config.boundary,
    );

    if (this.config.contactModel === 'merge' && this.config.collisionRadius > 0) this.mergeContacts();
    this.recomputeAccelerations();

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      this.state.velocities[offset] = (this.state.velocities[offset] ?? 0) + 0.5 * dt * (this.accelerations[offset] ?? 0);
      this.state.velocities[offset + 1] =
        (this.state.velocities[offset + 1] ?? 0) + 0.5 * dt * (this.accelerations[offset + 1] ?? 0);
      this.state.velocities[offset + 2] =
        this.config.dimension === 3
          ? (this.state.velocities[offset + 2] ?? 0) + 0.5 * dt * (this.accelerations[offset + 2] ?? 0)
          : 0;
    }

    this.time += dt;
    return dt;
  }

  private stepCosmology(): number {
    const finalScaleFactor = 1 / (1 + this.config.finalRedshift);
    if (this.scaleFactor >= finalScaleFactor - 1e-12) return 0;
    const da = Math.min(this.config.timeStep, finalScaleFactor - this.scaleFactor);
    const a0 = this.scaleFactor;
    const aMid = a0 + 0.5 * da;
    const a1 = a0 + da;
    const e0 = expansionE(a0, this.config.cosmology);
    const eMid = expansionE(aMid, this.config.cosmology);
    const e1 = expansionE(a1, this.config.cosmology);
    const momenta = this.canonicalMomenta;
    if (!momenta) throw new Error('Cosmological canonical momenta are not initialized.');

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        momenta[index] = (momenta[index] ?? 0) + (0.5 * da * (this.accelerations[index] ?? 0)) / (a0 * a0 * e0);
        this.state.positions[index] =
          (this.state.positions[index] ?? 0) + (da * (momenta[index] ?? 0)) / (aMid ** 3 * eMid);
      }
      if (this.config.dimension === 2) {
        this.state.positions[offset + 2] = 0;
        momenta[offset + 2] = 0;
      }
    }

    applyBoundary(
      this.state.positions,
      this.state.velocities,
      this.state.count,
      this.config.dimension,
      this.config.boxSize,
      'periodic',
    );
    this.scaleFactor = a1;
    this.recomputeAccelerations();

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        momenta[index] = (momenta[index] ?? 0) + (0.5 * da * (this.accelerations[index] ?? 0)) / (a1 * a1 * e1);
        this.state.velocities[index] = (momenta[index] ?? 0) / (a1 * a1);
      }
      if (this.config.dimension === 2) this.state.velocities[offset + 2] = 0;
    }

    this.time = this.scaleFactor;
    return da;
  }

  private mergeContacts(): void {
    const count = this.state.count;
    if (count < 2) return;
    const alive = new Uint8Array(count);
    alive.fill(1);
    const threshold2 = (2 * this.config.collisionRadius) ** 2;
    const periodic = this.config.boundary === 'periodic';

    for (let i = 0; i < count; i += 1) {
      if ((alive[i] ?? 0) === 0) continue;
      const io = 3 * i;
      for (let j = i + 1; j < count; j += 1) {
        if ((alive[j] ?? 0) === 0) continue;
        const jo = 3 * j;
        let dx = (this.state.positions[jo] ?? 0) - (this.state.positions[io] ?? 0);
        let dy = (this.state.positions[jo + 1] ?? 0) - (this.state.positions[io + 1] ?? 0);
        let dz = this.config.dimension === 3 ? (this.state.positions[jo + 2] ?? 0) - (this.state.positions[io + 2] ?? 0) : 0;
        if (periodic) {
          dx = minimumImage(dx, this.config.boxSize);
          dy = minimumImage(dy, this.config.boxSize);
          if (this.config.dimension === 3) dz = minimumImage(dz, this.config.boxSize);
        }
        if (dx * dx + dy * dy + dz * dz > threshold2) continue;

        const mi = this.state.masses[i] ?? 0;
        const mj = this.state.masses[j] ?? 0;
        const totalMass = mi + mj;
        if (totalMass <= 0) continue;
        for (let axis = 0; axis < this.config.dimension; axis += 1) {
          const ii = io + axis;
          const ji = jo + axis;
          this.state.positions[ii] = ((this.state.positions[ii] ?? 0) * mi + (this.state.positions[ji] ?? 0) * mj) / totalMass;
          this.state.velocities[ii] = ((this.state.velocities[ii] ?? 0) * mi + (this.state.velocities[ji] ?? 0) * mj) / totalMass;
        }
        this.state.masses[i] = totalMass;
        this.state.particleTypes[i] = Math.max(this.state.particleTypes[i] ?? 0, this.state.particleTypes[j] ?? 0);
        alive[j] = 0;
      }
    }

    const before = this.state.count;
    this.state.compact(alive);
    if (this.state.count !== before) {
      this.accelerations = new Float64Array(3 * this.state.count);
      this.config.particleCount = this.state.count;
    }
  }

  public step(): number {
    if (this.stepCount >= this.config.maxSteps) return 0;
    const dtUsed = this.config.scenario === 'cosmology' ? this.stepCosmology() : this.stepNewtonian();
    if (dtUsed <= 0) return 0;
    this.stepCount += 1;
    this.lastDtUsed = dtUsed;
    return dtUsed;
  }

  public getFrame(): SimulationFrame {
    const count = this.state.count;
    const positions = new Float32Array(3 * count);
    const velocities = new Float32Array(3 * count);
    const masses = new Float32Array(count);
    for (let i = 0; i < 3 * count; i += 1) {
      positions[i] = this.state.positions[i] ?? 0;
      velocities[i] = this.state.velocities[i] ?? 0;
    }
    for (let i = 0; i < count; i += 1) masses[i] = this.state.masses[i] ?? 0;
    return {
      positions,
      velocities,
      masses,
      density: new Float32Array(count),
      internalEnergy: new Float32Array(count),
      particleTypes: this.state.particleTypes.slice(),
      count,
      dimension: this.config.dimension,
      boxSize: this.config.boxSize,
    };
  }

  private computeEnergies(): { kinetic: number; potential: number; total: number } {
    let kinetic = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const speed2 =
        (this.state.velocities[offset] ?? 0) ** 2 +
        (this.state.velocities[offset + 1] ?? 0) ** 2 +
        (this.state.velocities[offset + 2] ?? 0) ** 2;
      kinetic += 0.5 * (this.state.masses[i] ?? 0) * speed2;
    }
    const potential =
      this.state.count <= 2500
        ? computePairPotentialEnergy(this.state.positions, this.state.masses, this.state.count, this.gravityOptions())
        : Number.NaN;
    return { kinetic, potential, total: Number.isFinite(potential) ? kinetic + potential : Number.NaN };
  }

  public getDiagnostics(computeMilliseconds = 0): DiagnosticsSnapshot {
    const energies = this.computeEnergies();
    let px = 0;
    let py = 0;
    let pz = 0;
    let lx = 0;
    let ly = 0;
    let lz = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const mass = this.state.masses[i] ?? 0;
      const x = this.state.positions[offset] ?? 0;
      const y = this.state.positions[offset + 1] ?? 0;
      const z = this.state.positions[offset + 2] ?? 0;
      const vx = this.state.velocities[offset] ?? 0;
      const vy = this.state.velocities[offset + 1] ?? 0;
      const vz = this.state.velocities[offset + 2] ?? 0;
      px += mass * vx;
      py += mass * vy;
      pz += mass * vz;
      lx += mass * (y * vz - z * vy);
      ly += mass * (z * vx - x * vz);
      lz += mass * (x * vy - y * vx);
    }

    const cosmological = this.config.scenario === 'cosmology';
    const redshift = cosmological ? 1 / this.scaleFactor - 1 : null;
    let note = '';
    if (cosmological) {
      note = '有限Fourierモード、minimum-image重力、背景差し引きなしの教育用comoving toy modelです。';
    } else if (this.config.gravityLaw === 'poisson-2d-log') {
      note = '真の2次元Poisson Green関数（対数ポテンシャル）。3次元宇宙論の低コスト代替ではありません。';
    } else if (this.config.regime === 'collisional') {
      note = `Collisional educational mode: direct summation${
        this.config.adaptiveTimeStep ? `, adaptive global dt=${this.lastDtUsed.toExponential(2)}` : ', fixed global dt'
      }; close-encounter regularization is not implemented.`;
    } else if (this.config.solver === 'barnes-hut') {
      note = `Barnes–Hut tree nodes: ${this.lastTreeNodeCount.toLocaleString()}`;
    }

    const relativeEnergyError =
      !cosmological && Number.isFinite(energies.total) && Number.isFinite(this.initialTotalEnergy) && Math.abs(this.initialTotalEnergy) > 0
        ? (energies.total - this.initialTotalEnergy) / Math.abs(this.initialTotalEnergy)
        : Number.NaN;

    return {
      engine: 'nbody',
      step: this.stepCount,
      time: cosmological ? this.scaleFactor : this.time,
      timeLabel: cosmological ? `a=${this.scaleFactor.toFixed(4)}, z=${redshift?.toFixed(3)}` : `t=${this.time.toFixed(4)}`,
      dtUsed: this.lastDtUsed,
      particleCount: this.state.count,
      computeMilliseconds,
      kineticEnergy: energies.kinetic,
      potentialEnergy: energies.potential,
      internalEnergy: 0,
      totalEnergy: energies.total,
      relativeEnergyError,
      momentumMagnitude: vectorMagnitude(px, py, pz),
      angularMomentumMagnitude: vectorMagnitude(lx, ly, lz),
      virialRatio:
        Number.isFinite(energies.potential) && Math.abs(energies.potential) > 0
          ? (2 * energies.kinetic) / Math.abs(energies.potential)
          : Number.NaN,
      maximumAcceleration: this.maximumAcceleration,
      maximumDensity: Number.NaN,
      averageNeighbors: Number.NaN,
      maximumMachNumber: Number.NaN,
      scaleFactor: cosmological ? this.scaleFactor : null,
      redshift,
      note,
    };
  }
}
