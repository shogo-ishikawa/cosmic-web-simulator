import { applyBoundary, vectorMagnitude } from '../core/math.js';
import type { DiagnosticsSnapshot, SimulationEngine, SimulationFrame, SphConfig } from '../core/types.js';
import { computeBarnesHutGravity } from '../nbody/barnesHut.js';
import { computeDirectGravity, computePairPotentialEnergy } from '../nbody/direct.js';
import { createSphInitialState } from './initialConditions.js';
import { cubicSplineKernel, cubicSplineKernelDerivative } from './kernel.js';
import { NeighborGrid } from './neighborGrid.js';
import { SphState } from './state.js';

interface SphDerivatives {
  acceleration: Float64Array;
  internalEnergyRate: Float64Array;
  neighborCounts: Uint16Array;
  maximumAcceleration: number;
  maximumMachNumber: number;
  averageNeighbors: number;
  cflTimeStep: number;
}

export class SphEngine implements SimulationEngine {
  public readonly config: SphConfig;
  private state!: SphState;
  private derivatives!: SphDerivatives;
  private smoothingLength = 0;
  private stepCount = 0;
  private time = 0;
  private lastDtUsed = 0;
  private initialTotalEnergy = Number.NaN;

  public constructor(config: SphConfig) {
    this.config = config;
  }

  public initialize(): void {
    const initial = createSphInitialState(this.config);
    this.state = new SphState(initial);
    this.config.particleCount = initial.actualCount;
    this.smoothingLength = this.config.smoothingLength > 0 ? this.config.smoothingLength : initial.suggestedSmoothingLength;
    this.config.smoothingLength = this.smoothingLength;
    this.stepCount = 0;
    this.time = 0;
    this.lastDtUsed = 0;
    this.derivatives = this.computeDerivatives();
    this.initialTotalEnergy = this.computeEnergies().total;
  }

  private computeDerivatives(): SphDerivatives {
    const count = this.state.count;
    const h = this.smoothingLength;
    const supportRadius = 2 * h;
    const grid = new NeighborGrid(
      this.state.positions,
      count,
      this.config.dimension,
      this.config.boundary,
      this.config.boxSize,
      supportRadius,
    );
    const neighborCounts = new Uint16Array(count);

    for (let i = 0; i < count; i += 1) {
      let density = 0;
      let neighbors = 0;
      grid.forEachNeighbor(i, (j, dx, dy, dz) => {
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (distance >= supportRadius) return;
        density += (this.state.masses[j] ?? 0) * cubicSplineKernel(distance, h, this.config.dimension);
        neighbors += 1;
      });
      this.state.density[i] = Math.max(density, 1e-10);
      neighborCounts[i] = Math.min(neighbors, 65535);
    }

    let maximumMachNumber = 0;
    let maximumSignalSpeed = 0;
    for (let i = 0; i < count; i += 1) {
      const density = this.state.density[i] ?? 1e-10;
      const u = Math.max(this.state.internalEnergy[i] ?? 0, this.config.minimumInternalEnergy);
      this.state.internalEnergy[i] = u;
      const pressure = (this.config.gamma - 1) * density * u;
      const soundSpeed = Math.sqrt(Math.max(this.config.gamma * pressure / density, 1e-12));
      this.state.pressure[i] = pressure;
      this.state.soundSpeed[i] = soundSpeed;
      const offset = 3 * i;
      const speed = vectorMagnitude(
        this.state.velocities[offset] ?? 0,
        this.state.velocities[offset + 1] ?? 0,
        this.state.velocities[offset + 2] ?? 0,
      );
      maximumMachNumber = Math.max(maximumMachNumber, speed / Math.max(soundSpeed, 1e-12));
      maximumSignalSpeed = Math.max(maximumSignalSpeed, 2 * soundSpeed);
    }

    const acceleration = new Float64Array(3 * count);
    const internalEnergyRate = new Float64Array(count);
    grid.forEachPair((i, j, dx, dy, dz) => {
      const distance2 = dx * dx + dy * dy + dz * dz;
      const distance = Math.sqrt(distance2);
      if (distance <= 1e-12 || distance >= supportRadius) return;
      const derivative = cubicSplineKernelDerivative(distance, h, this.config.dimension);
      const gradientX = (-derivative * dx) / distance;
      const gradientY = (-derivative * dy) / distance;
      const gradientZ = this.config.dimension === 3 ? (-derivative * dz) / distance : 0;
      const io = 3 * i;
      const jo = 3 * j;
      const vix = this.state.velocities[io] ?? 0;
      const viy = this.state.velocities[io + 1] ?? 0;
      const viz = this.state.velocities[io + 2] ?? 0;
      const vjx = this.state.velocities[jo] ?? 0;
      const vjy = this.state.velocities[jo + 1] ?? 0;
      const vjz = this.state.velocities[jo + 2] ?? 0;
      const velocityDifferenceX = vix - vjx;
      const velocityDifferenceY = viy - vjy;
      const velocityDifferenceZ = viz - vjz;
      const separationX = -dx;
      const separationY = -dy;
      const separationZ = -dz;
      const approach =
        separationX * velocityDifferenceX + separationY * velocityDifferenceY + separationZ * velocityDifferenceZ;
      const approachingSpeed = Math.max(0, -approach / distance);
      const pairSignalSpeed =
        (this.state.soundSpeed[i] ?? 0) +
        (this.state.soundSpeed[j] ?? 0) +
        this.config.viscosityBeta * approachingSpeed;
      maximumSignalSpeed = Math.max(maximumSignalSpeed, pairSignalSpeed);

      const rhoi = Math.max(this.state.density[i] ?? 0, 1e-10);
      const rhoj = Math.max(this.state.density[j] ?? 0, 1e-10);
      let artificialViscosity = 0;
      if (approach < 0 && this.config.viscosityAlpha > 0) {
        const mu = (h * approach) / (distance2 + 0.01 * h * h);
        const meanSoundSpeed = 0.5 * ((this.state.soundSpeed[i] ?? 0) + (this.state.soundSpeed[j] ?? 0));
        const meanDensity = 0.5 * (rhoi + rhoj);
        artificialViscosity =
          (-this.config.viscosityAlpha * meanSoundSpeed * mu + this.config.viscosityBeta * mu * mu) /
          Math.max(meanDensity, 1e-10);
      }

      const common =
        (this.state.pressure[i] ?? 0) / (rhoi * rhoi) +
        (this.state.pressure[j] ?? 0) / (rhoj * rhoj) +
        artificialViscosity;
      const mi = this.state.masses[i] ?? 0;
      const mj = this.state.masses[j] ?? 0;

      acceleration[io] = (acceleration[io] ?? 0) - mj * common * gradientX;
      acceleration[io + 1] = (acceleration[io + 1] ?? 0) - mj * common * gradientY;
      acceleration[io + 2] = (acceleration[io + 2] ?? 0) - mj * common * gradientZ;
      acceleration[jo] = (acceleration[jo] ?? 0) + mi * common * gradientX;
      acceleration[jo + 1] = (acceleration[jo + 1] ?? 0) + mi * common * gradientY;
      acceleration[jo + 2] = (acceleration[jo + 2] ?? 0) + mi * common * gradientZ;

      const velocityDotGradient =
        velocityDifferenceX * gradientX + velocityDifferenceY * gradientY + velocityDifferenceZ * gradientZ;
      internalEnergyRate[i] = (internalEnergyRate[i] ?? 0) + 0.5 * mj * common * velocityDotGradient;
      internalEnergyRate[j] = (internalEnergyRate[j] ?? 0) + 0.5 * mi * common * velocityDotGradient;
    });

    if (this.config.selfGravity) {
      const gravity =
        this.config.boundary === 'open'
          ? computeBarnesHutGravity(this.state.positions, this.state.masses, count, {
              dimension: this.config.dimension,
              gravityLaw: 'newton-3d',
              gravityConstant: this.config.gravityConstant,
              softening: this.config.gravitySoftening,
              openingAngle: 0.65,
            }).accelerations
          : computeDirectGravity(this.state.positions, this.state.masses, count, {
              dimension: this.config.dimension,
              boundary: this.config.boundary,
              boxSize: this.config.boxSize,
              gravityLaw: 'newton-3d',
              gravityConstant: this.config.gravityConstant,
              softening: this.config.gravitySoftening,
            }).accelerations;
      for (let i = 0; i < acceleration.length; i += 1) acceleration[i] = (acceleration[i] ?? 0) + (gravity[i] ?? 0);
    }

    let maximumAcceleration = 0;
    let neighborTotal = 0;
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      const magnitude = vectorMagnitude(acceleration[offset] ?? 0, acceleration[offset + 1] ?? 0, acceleration[offset + 2] ?? 0);
      maximumAcceleration = Math.max(maximumAcceleration, magnitude);
      neighborTotal += neighborCounts[i] ?? 0;
    }

    const cflTimeStep =
      maximumSignalSpeed > 0 ? (this.config.cfl * h) / maximumSignalSpeed : this.config.timeStep;
    return {
      acceleration,
      internalEnergyRate,
      neighborCounts,
      maximumAcceleration,
      maximumMachNumber,
      averageNeighbors: count > 0 ? neighborTotal / count : 0,
      cflTimeStep,
    };
  }

  public step(): number {
    if (this.stepCount >= this.config.maxSteps) return 0;
    const accelerationLimit =
      this.derivatives.maximumAcceleration > 0
        ? 0.25 * Math.sqrt(this.smoothingLength / this.derivatives.maximumAcceleration)
        : this.config.timeStep;
    const dt = Math.max(
      1e-8,
      Math.min(this.config.timeStep, this.derivatives.cflTimeStep, accelerationLimit),
    );

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        this.state.velocities[index] =
          (this.state.velocities[index] ?? 0) + 0.5 * dt * (this.derivatives.acceleration[index] ?? 0);
      }
      this.state.internalEnergy[i] = Math.max(
        this.config.minimumInternalEnergy,
        (this.state.internalEnergy[i] ?? 0) + 0.5 * dt * (this.derivatives.internalEnergyRate[i] ?? 0),
      );
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        this.state.positions[index] = (this.state.positions[index] ?? 0) + dt * (this.state.velocities[index] ?? 0);
      }
      if (this.config.dimension === 2) {
        this.state.positions[offset + 2] = 0;
        this.state.velocities[offset + 2] = 0;
      }
    }

    applyBoundary(
      this.state.positions,
      this.state.velocities,
      this.state.count,
      this.config.dimension,
      this.config.boxSize,
      this.config.boundary,
    );
    this.derivatives = this.computeDerivatives();

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        this.state.velocities[index] =
          (this.state.velocities[index] ?? 0) + 0.5 * dt * (this.derivatives.acceleration[index] ?? 0);
      }
      this.state.internalEnergy[i] = Math.max(
        this.config.minimumInternalEnergy,
        (this.state.internalEnergy[i] ?? 0) + 0.5 * dt * (this.derivatives.internalEnergyRate[i] ?? 0),
      );
    }

    this.time += dt;
    this.stepCount += 1;
    this.lastDtUsed = dt;
    return dt;
  }

  public getFrame(): SimulationFrame {
    const count = this.state.count;
    const positions = new Float32Array(3 * count);
    const velocities = new Float32Array(3 * count);
    const masses = new Float32Array(count);
    const density = new Float32Array(count);
    const internalEnergy = new Float32Array(count);
    for (let i = 0; i < 3 * count; i += 1) {
      positions[i] = this.state.positions[i] ?? 0;
      velocities[i] = this.state.velocities[i] ?? 0;
    }
    for (let i = 0; i < count; i += 1) {
      masses[i] = this.state.masses[i] ?? 0;
      density[i] = this.state.density[i] ?? 0;
      internalEnergy[i] = this.state.internalEnergy[i] ?? 0;
    }
    return {
      positions,
      velocities,
      masses,
      density,
      internalEnergy,
      particleTypes: this.state.particleTypes.slice(),
      count,
      dimension: this.config.dimension,
      boxSize: this.config.boxSize,
    };
  }

  private computeEnergies(): { kinetic: number; potential: number; internal: number; total: number } {
    let kinetic = 0;
    let internal = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const speed2 =
        (this.state.velocities[offset] ?? 0) ** 2 +
        (this.state.velocities[offset + 1] ?? 0) ** 2 +
        (this.state.velocities[offset + 2] ?? 0) ** 2;
      const mass = this.state.masses[i] ?? 0;
      kinetic += 0.5 * mass * speed2;
      internal += mass * (this.state.internalEnergy[i] ?? 0);
    }
    const potential =
      this.config.selfGravity && this.state.count <= 2200
        ? computePairPotentialEnergy(this.state.positions, this.state.masses, this.state.count, {
            dimension: this.config.dimension,
            boundary: this.config.boundary,
            boxSize: this.config.boxSize,
            gravityLaw: 'newton-3d',
            gravityConstant: this.config.gravityConstant,
            softening: this.config.gravitySoftening,
          })
        : 0;
    return { kinetic, potential, internal, total: kinetic + potential + internal };
  }

  public getDiagnostics(computeMilliseconds = 0): DiagnosticsSnapshot {
    const energies = this.computeEnergies();
    let px = 0;
    let py = 0;
    let pz = 0;
    let lx = 0;
    let ly = 0;
    let lz = 0;
    let maximumDensity = 0;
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
      maximumDensity = Math.max(maximumDensity, this.state.density[i] ?? 0);
    }

    const relativeEnergyError =
      Number.isFinite(this.initialTotalEnergy) && Math.abs(this.initialTotalEnergy) > 0
        ? (energies.total - this.initialTotalEnergy) / Math.abs(this.initialTotalEnergy)
        : Number.NaN;
    const dimensionalNote =
      this.config.dimension === 2
        ? '2次元SPHではkernelを2次元規格化し、密度は体積密度ではなく面密度です。'
        : '3次元SPH。固定smoothing lengthとcubic-spline kernelを使用しています。';

    return {
      engine: 'sph',
      step: this.stepCount,
      time: this.time,
      timeLabel: `t=${this.time.toFixed(4)}`,
      dtUsed: this.lastDtUsed,
      particleCount: this.state.count,
      computeMilliseconds,
      kineticEnergy: energies.kinetic,
      potentialEnergy: energies.potential,
      internalEnergy: energies.internal,
      totalEnergy: energies.total,
      relativeEnergyError,
      momentumMagnitude: vectorMagnitude(px, py, pz),
      angularMomentumMagnitude: vectorMagnitude(lx, ly, lz),
      virialRatio:
        this.config.selfGravity && Math.abs(energies.potential) > 0
          ? (2 * energies.kinetic) / Math.abs(energies.potential)
          : Number.NaN,
      maximumAcceleration: this.derivatives.maximumAcceleration,
      maximumDensity,
      averageNeighbors: this.derivatives.averageNeighbors,
      maximumMachNumber: this.derivatives.maximumMachNumber,
      scaleFactor: null,
      redshift: null,
      note: dimensionalNote,
    };
  }
}
