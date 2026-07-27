import { type ComputeBackend, SerialComputeBackend } from '../core/compute.js';
import { applyBoundary, vectorMagnitude } from '../core/math.js';
import type { DiagnosticsSnapshot, SimulationEngine, SimulationFrame, SphConfig } from '../core/types.js';
import { computePairPotentialEnergy } from '../nbody/direct.js';
import { createSphInitialState } from './initialConditions.js';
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
  private initialTotalMass = Number.NaN;
  private initialCenterOfMass: [number, number, number] = [0, 0, 0];
  private readonly computeBackend: ComputeBackend;

  public constructor(config: SphConfig, computeBackend: ComputeBackend = new SerialComputeBackend()) {
    this.config = config;
    this.computeBackend = computeBackend;
  }

  public async initialize(): Promise<void> {
    const initial = createSphInitialState(this.config);
    this.state = new SphState(initial);
    this.config.particleCount = initial.actualCount;
    this.smoothingLength = this.config.smoothingLength > 0 ? this.config.smoothingLength : initial.suggestedSmoothingLength;
    this.config.smoothingLength = this.smoothingLength;
    this.stepCount = 0;
    this.time = 0;
    this.lastDtUsed = 0;
    this.derivatives = await this.computeDerivatives();
    this.initialTotalEnergy = this.computeEnergies().total;
    const initialMassCenter = this.computeMassCenter();
    this.initialTotalMass = initialMassCenter.totalMass;
    this.initialCenterOfMass = initialMassCenter.centerOfMass;
  }

  private computeMassCenter(): {
    totalMass: number;
    centerOfMass: [number, number, number];
  } {
    let totalMass = 0;
    let weightedX = 0;
    let weightedY = 0;
    let weightedZ = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const mass = this.state.masses[i] ?? 0;
      const offset = 3 * i;
      totalMass += mass;
      weightedX += mass * (this.state.positions[offset] ?? 0);
      weightedY += mass * (this.state.positions[offset + 1] ?? 0);
      weightedZ += mass * (this.state.positions[offset + 2] ?? 0);
    }
    if (!(totalMass > 0)) return { totalMass, centerOfMass: [0, 0, 0] };
    return {
      totalMass,
      centerOfMass: [weightedX / totalMass, weightedY / totalMass, weightedZ / totalMass],
    };
  }

  private particleTypeLabels(): string[] {
    switch (this.config.scenario) {
      case 'sod-shock':
        return ['初期左側状態', '初期右側状態'];
      case 'kelvin-helmholtz':
        return ['初期中央高密度層', '初期外側低密度層'];
      case 'blast-wave':
        return ['周囲ガス', '初期高温領域'];
      case 'gas-cloud':
        return ['ガス粒子'];
      case 'rotating-disk':
        return ['初期外縁', '初期中間域', '初期中心域'];
    }
  }

  private frameMetadata(): SimulationFrame['metadata'] {
    const densityLabel = this.config.dimension === 2 ? 'SPH面密度 Σ' : 'SPH体積密度 ρ';
    return {
      positionLabel: 'SPH粒子位置',
      positionUnit: 'code length',
      scalarLabels: {
        speed: '流体粒子速度 |v|',
        mass: 'SPH粒子質量 m',
        density: densityLabel,
        internalEnergy: '比内部エネルギー u',
        type: '初期成分ラベル',
      },
      scalarUnits: {
        speed: 'code velocity',
        mass: 'code mass',
        density: this.config.dimension === 2 ? 'code mass/area' : 'code mass/volume',
        internalEnergy: 'code energy/mass',
        type: 'categorical',
      },
      logarithmicChannels: ['mass', 'density', 'internalEnergy'],
      particleTypeLabels: this.particleTypeLabels(),
      particleRepresentation:
        '各点は計算で時間発展させる個々のSPH粒子です。連続流体をLagrange的にサンプリングしており、複数粒子を一つにまとめた表示ではありません。',
      densityInterpretation:
        this.config.dimension === 2
          ? '近傍粒子を2次元kernelで平滑化した面密度Σです。'
          : '近傍粒子を3次元kernelで平滑化した体積密度ρです。',
    };
  }

  private terminationDescription(): string {
    return `t=${this.config.endTime.toFixed(3)}、または安全上限 ${this.config.maxSteps.toLocaleString()} step。波面到達などの現象イベントでは自動停止しません。`;
  }

  private scenarioStatus(): string {
    return `進行率=${Math.min(100, (100 * this.time) / Math.max(this.config.endTime, 1e-20)).toFixed(1)}%、平均近傍数=${this.derivatives.averageNeighbors.toFixed(1)}。`;
  }

  private async computeDerivatives(): Promise<SphDerivatives> {
    const count = this.state.count;
    const hydro = await this.computeBackend.computeSphHydrodynamics({
      positions: this.state.positions,
      velocities: this.state.velocities,
      masses: this.state.masses,
      internalEnergy: this.state.internalEnergy,
      count,
      gamma: this.config.gamma,
      minimumInternalEnergy: this.config.minimumInternalEnergy,
      cfl: this.config.cfl,
      options: {
        dimension: this.config.dimension,
        boundary: this.config.boundary,
        boxSize: this.config.boxSize,
        smoothingLength: this.smoothingLength,
        viscosityAlpha: this.config.viscosityAlpha,
        viscosityBeta: this.config.viscosityBeta,
      },
    });

    this.state.density.set(hydro.density);
    this.state.pressure.set(hydro.pressure);
    this.state.soundSpeed.set(hydro.soundSpeed);
    const acceleration = hydro.acceleration;

    if (this.config.selfGravity) {
      const gravity =
        this.config.boundary === 'open'
          ? await this.computeBackend.computeBarnesHutGravity(
              this.state.positions,
              this.state.masses,
              count,
              {
                dimension: this.config.dimension,
                gravityLaw: 'newton-3d',
                gravityConstant: this.config.gravityConstant,
                softening: this.config.gravitySoftening,
                openingAngle: 0.65,
              },
            )
          : await this.computeBackend.computeDirectGravity(
              this.state.positions,
              this.state.masses,
              count,
              {
                dimension: this.config.dimension,
                boundary: this.config.boundary,
                boxSize: this.config.boxSize,
                gravityLaw: 'newton-3d',
                gravityConstant: this.config.gravityConstant,
                softening: this.config.gravitySoftening,
              },
            );
      for (let i = 0; i < acceleration.length; i += 1) {
        acceleration[i] = (acceleration[i] ?? 0) + (gravity.accelerations[i] ?? 0);
      }
    }

    let maximumAcceleration = 0;
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      maximumAcceleration = Math.max(
        maximumAcceleration,
        vectorMagnitude(
          acceleration[offset] ?? 0,
          acceleration[offset + 1] ?? 0,
          acceleration[offset + 2] ?? 0,
        ),
      );
    }

    return {
      acceleration,
      internalEnergyRate: hydro.internalEnergyRate,
      neighborCounts: hydro.neighborCounts,
      maximumAcceleration,
      maximumMachNumber: hydro.maximumMachNumber,
      averageNeighbors: hydro.averageNeighbors,
      cflTimeStep: hydro.cflTimeStep,
    };
  }

  public async step(): Promise<number> {
    if (this.stepCount >= this.config.maxSteps || this.time >= this.config.endTime - 1e-12) return 0;
    const accelerationLimit =
      this.derivatives.maximumAcceleration > 0
        ? 0.25 * Math.sqrt(this.smoothingLength / this.derivatives.maximumAcceleration)
        : this.config.timeStep;
    const dt = Math.min(
      Math.max(1e-8, Math.min(this.config.timeStep, this.derivatives.cflTimeStep, accelerationLimit)),
      Math.max(0, this.config.endTime - this.time),
    );
    if (!(dt > 0)) return 0;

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
    this.derivatives = await this.computeDerivatives();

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

  public getRuntimeInfo() {
    return this.computeBackend.getRuntimeInfo();
  }

  public dispose(): void {
    this.computeBackend.dispose();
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
      metadata: this.frameMetadata(),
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
    let totalMass = 0;
    let weightedX = 0;
    let weightedY = 0;
    let weightedZ = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const mass = this.state.masses[i] ?? 0;
      const x = this.state.positions[offset] ?? 0;
      const y = this.state.positions[offset + 1] ?? 0;
      const z = this.state.positions[offset + 2] ?? 0;
      const vx = this.state.velocities[offset] ?? 0;
      const vy = this.state.velocities[offset + 1] ?? 0;
      const vz = this.state.velocities[offset + 2] ?? 0;
      totalMass += mass;
      weightedX += mass * x;
      weightedY += mass * y;
      weightedZ += mass * z;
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
    const relativeMassError =
      Number.isFinite(this.initialTotalMass) && Math.abs(this.initialTotalMass) > 0
        ? (totalMass - this.initialTotalMass) / Math.abs(this.initialTotalMass)
        : Number.NaN;
    const currentCenterOfMass: [number, number, number] =
      totalMass > 0
        ? [weightedX / totalMass, weightedY / totalMass, weightedZ / totalMass]
        : [0, 0, 0];
    const centerOfMassDrift =
      this.config.boundary === 'open'
        ? vectorMagnitude(
            currentCenterOfMass[0] - this.initialCenterOfMass[0],
            currentCenterOfMass[1] - this.initialCenterOfMass[1],
            currentCenterOfMass[2] - this.initialCenterOfMass[2],
          )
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
      totalMass,
      relativeMassError,
      centerOfMassDrift,
      momentumMagnitude: vectorMagnitude(px, py, pz),
      angularMomentumMagnitude: vectorMagnitude(lx, ly, lz),
      virialRatio:
        this.config.selfGravity && Math.abs(energies.potential) > 0
          ? (2 * energies.kinetic) / Math.abs(energies.potential)
          : Number.NaN,
      maximumAcceleration: this.derivatives.maximumAcceleration,
      maximumDensity,
      densityContrastRms: Number.NaN,
      averageNeighbors: this.derivatives.averageNeighbors,
      maximumMachNumber: this.derivatives.maximumMachNumber,
      scaleFactor: null,
      redshift: null,
      terminationDescription: this.terminationDescription(),
      scenarioStatus: this.scenarioStatus(),
      note: dimensionalNote,
    };
  }
}
