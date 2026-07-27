import { type ComputeBackend, SerialComputeBackend } from '../core/compute.js';
import { cosmologicalParticleMassMsunH, expansionE } from '../core/cosmology.js';
import { applyBoundary, minimumImage, vectorMagnitude } from '../core/math.js';
import type { DiagnosticsSnapshot, NBodyConfig, ScenarioMetric, SimulationEngine, SimulationFrame } from '../core/types.js';
import { computePairPotentialEnergy } from './direct.js';
import { createNBodyInitialState } from './initialConditions.js';
import { computeParticleMeshGravity } from './particleMesh.js';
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
  private initialTotalMass = Number.NaN;
  private initialCenterOfMass: [number, number, number] = [0, 0, 0];
  private lastDtUsed = 0;
  private lastTreeNodeCount = 0;
  private particleDensity = new Float64Array(0);
  private maximumMeshDensity = Number.NaN;
  private densityContrastRms = Number.NaN;
  private initialParticleCount = 0;
  private minimumGalaxySeparation = Number.POSITIVE_INFINITY;
  private previousGalaxySeparation = Number.NaN;
  private currentGalaxySeparation = Number.NaN;
  private galaxyApproaching = true;
  private readonly computeBackend: ComputeBackend;

  public constructor(config: NBodyConfig, computeBackend: ComputeBackend = new SerialComputeBackend()) {
    this.config = config;
    this.computeBackend = computeBackend;
  }

  public async initialize(): Promise<void> {
    const initial = createNBodyInitialState(this.config);
    this.state = new NBodyState(initial);
    this.config.particleCount = this.state.count;
    this.stepCount = 0;
    this.time = 0;
    this.initialParticleCount = this.state.count;
    this.minimumGalaxySeparation = Number.POSITIVE_INFINITY;
    this.previousGalaxySeparation = Number.NaN;
    this.currentGalaxySeparation = Number.NaN;
    this.galaxyApproaching = true;
    this.lastDtUsed = 0;
    this.lastTreeNodeCount = 0;
    this.particleDensity = new Float64Array(this.state.count);
    this.maximumMeshDensity = Number.NaN;
    this.densityContrastRms = Number.NaN;
    this.scaleFactor = this.config.scenario === 'cosmology' ? 1 / (1 + this.config.initialRedshift) : 1;
    this.canonicalMomenta = null;

    if (this.config.scenario === 'cosmology') {
      this.canonicalMomenta = new Float64Array(this.state.velocities.length);
      const a2 = this.scaleFactor * this.scaleFactor;
      for (let i = 0; i < this.state.velocities.length; i += 1) {
        this.canonicalMomenta[i] = (this.state.velocities[i] ?? 0) * a2;
      }
    }

    await this.recomputeAccelerations();
    this.updateEncounterMetrics();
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


  private positionOfType(type: number): [number, number, number] | null {
    for (let i = 0; i < this.state.count; i += 1) {
      if ((this.state.particleTypes[i] ?? -1) !== type) continue;
      const offset = 3 * i;
      return [
        this.state.positions[offset] ?? 0,
        this.state.positions[offset + 1] ?? 0,
        this.state.positions[offset + 2] ?? 0,
      ];
    }
    return null;
  }

  private updateEncounterMetrics(): void {
    if (this.config.scenario !== 'galaxy-encounter') return;
    const first = this.positionOfType(1);
    const second = this.positionOfType(3);
    if (!first || !second) return;
    const separation = vectorMagnitude(second[0] - first[0], second[1] - first[1], second[2] - first[2]);
    this.galaxyApproaching = !Number.isFinite(this.previousGalaxySeparation) || separation <= this.previousGalaxySeparation;
    this.previousGalaxySeparation = separation;
    this.currentGalaxySeparation = separation;
    this.minimumGalaxySeparation = Math.min(this.minimumGalaxySeparation, separation);
  }

  private particleTypeLabels(): string[] {
    switch (this.config.scenario) {
      case 'two-body':
        return ['天体A', '天体B'];
      case 'gravity-assist':
        return ['恒星', '惑星', '探査機'];
      case 'figure-eight':
        return ['天体1', '天体2', '天体3'];
      case 'cold-collapse':
        return ['初期外層', '初期中間層', '初期中心層'];
      case 'plummer':
        return ['等質量の星粒子'];
      case 'disk-galaxy':
        return ['円盤粒子', '中心核'];
      case 'galaxy-encounter':
        return ['銀河A：円盤', '銀河A：中心核', '銀河B：円盤', '銀河B：中心核'];
      case 'planetesimal-ring':
        return ['微惑星', '中心星', '合体成長体'];
      case 'cosmology':
        return [this.config.cosmology.warmDarkMatterMassKeV ? 'WDM macro-particle' : 'CDM macro-particle'];
    }
  }

  private frameMetadata(): SimulationFrame['metadata'] {
    const cosmology = this.config.scenario === 'cosmology';
    const densityLabel = cosmology
      ? '局所密度比 ρ/ρ̄'
      : this.config.dimension === 2 ? '局所面密度 Σ' : '局所密度 ρ';
    const available = this.config.solver === 'particle-mesh'
      ? ['speed', 'radialVelocity', 'mass', 'density', 'type'] as const
      : ['speed', 'radialVelocity', 'mass', 'type'] as const;
    return {
      positionLabel: cosmology ? 'comoving position' : '粒子位置',
      positionUnit: cosmology ? 'Mpc/h' : 'code length',
      scalarLabels: {
        speed: cosmology ? 'peculiar speed |vpec|' : '粒子速度 |v|',
        radialVelocity: '重心基準の半径方向速度 vᵣ',
        mass: cosmology ? 'macro-particle mass' : '粒子質量 m',
        density: densityLabel,
        pressure: '圧力 P（N-bodyでは未定義）',
        temperature: '温度（N-bodyでは未定義）',
        mach: 'Mach数（N-bodyでは未定義）',
        divergence: '速度発散（N-bodyでは未定義）',
        internalEnergy: '内部エネルギー（N-bodyでは未定義）',
        type: '成分ラベル',
      },
      scalarUnits: {
        speed: cosmology ? 'km/s' : 'code velocity', radialVelocity: cosmology ? 'km/s' : 'code velocity',
        mass: cosmology ? 'Msun/h' : 'code mass',
        density: cosmology ? 'dimensionless' : this.config.dimension === 2 ? 'code mass/area' : 'code mass/volume',
        pressure: 'not available', temperature: 'not available', mach: 'not available', divergence: 'not available',
        internalEnergy: 'not available', type: 'categorical',
      },
      logarithmicChannels: ['mass', 'density'],
      divergingChannels: ['radialVelocity'],
      availableChannels: [...available],
      particleTypeLabels: this.particleTypeLabels(),
      particleRepresentation: cosmology
        ? '各点は暗黒物質位相空間分布をサンプリングする等質量macro-particleです。複数粒子を一つにまとめた表示ではありません。'
        : '各点は計算で時間発展させている個々のN-body particleです。',
      densityInterpretation: cosmology
        ? 'PM mesh上のCIC密度を粒子位置へ補間したρ/ρ̄です。位相空間密度ではありません。'
        : this.config.solver === 'particle-mesh'
          ? 'CICでmeshへ割り当てたconfiguration-space密度を粒子位置へ再補間しています。'
          : 'Direct/Barnes–Hut N-bodyでは密度推定を行わないため、この色は利用できません。',
      renderPrimitive: 'particles',
    };
  }

  private terminationDescription(): string {
    if (this.config.scenario === 'cosmology') {
      return `final redshift z=${this.config.finalRedshift}（a=${(1 / (1 + this.config.finalRedshift)).toFixed(4)}）到達、または安全上限 ${this.config.maxSteps.toLocaleString()} step。`;
    }
    if (this.config.scenario === 'gravity-assist') {
      return `t=${this.config.endTime.toFixed(3)}、または安全上限 ${this.config.maxSteps.toLocaleString()} step。探査機がbox外へ出てもopen boundaryでは計算を継続します。`;
    }
    if (this.config.scenario === 'planetesimal-ring') {
      return `r=1の基準軌道を${this.config.ringOrbitCount.toLocaleString(undefined, { maximumFractionDigits: 2 })}周（t=${this.config.endTime.toFixed(3)}）した時点、または安全上限 ${this.config.maxSteps.toLocaleString()} step。粒子数が1になるまで自動延長はしません。`;
    }
    if (this.config.scenario === 'galaxy-encounter') {
      return `t=${this.config.endTime.toFixed(3)}、または安全上限 ${this.config.maxSteps.toLocaleString()} step。collisionless近接遭遇なので「核が接触した瞬間」には停止しません。`;
    }
    return `t=${this.config.endTime.toFixed(3)}、または安全上限 ${this.config.maxSteps.toLocaleString()} step。`;
  }

  private scenarioStatus(): string {
    if (this.config.scenario === 'cosmology') {
      return `基本周期box 1個のみ表示。N=${this.config.cosmologyParticlesPerAxis}³、PM=${this.config.pmGridSize}³、RMS δ=${Number.isFinite(this.densityContrastRms) ? this.densityContrastRms.toFixed(3) : '—'}。`;
    }
    if (this.config.scenario === 'galaxy-encounter') {
      const firstPassageOccurred =
        Number.isFinite(this.currentGalaxySeparation) &&
        Number.isFinite(this.minimumGalaxySeparation) &&
        this.minimumGalaxySeparation < 0.5 * Math.min(6, 0.3 * this.config.boxSize) &&
        this.currentGalaxySeparation > 1.05 * this.minimumGalaxySeparation;
      const phase = this.galaxyApproaching
        ? firstPassageOccurred ? '再接近中（最初の近点通過済み）' : '接近中'
        : firstPassageOccurred ? '離反中（近点通過後）' : '離反中';
      return `中心核間距離=${Number.isFinite(this.currentGalaxySeparation) ? this.currentGalaxySeparation.toFixed(3) : '—'}、最小距離=${Number.isFinite(this.minimumGalaxySeparation) ? this.minimumGalaxySeparation.toFixed(3) : '—'}（${phase}）。`;
    }
    if (this.config.scenario === 'gravity-assist') {
      return `進行率=${Math.min(100, (100 * this.time) / Math.max(this.config.endTime, 1e-20)).toFixed(1)}%。探査機の速度と惑星距離は追加診断に表示します。`;
    }
    if (this.config.scenario === 'planetesimal-ring') {
      const referencePeriod = 2 * Math.PI / Math.sqrt(Math.max(this.config.gravityConstant, 1e-12));
      const orbits = this.time / referencePeriod;
      const merged = Math.max(0, this.initialParticleCount - this.state.count);
      return `基準軌道=${orbits.toFixed(2)}/${this.config.ringOrbitCount.toFixed(2)}周、合体で減少した粒子=${merged}。`;
    }
    return `進行率=${Math.min(100, (100 * this.time) / Math.max(this.config.endTime, 1e-20)).toFixed(1)}%。`;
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

  private async recomputeAccelerations(): Promise<void> {
    if (this.config.solver === 'particle-mesh') {
      const result = computeParticleMeshGravity(
        this.state.positions,
        this.state.masses,
        this.state.count,
        {
          dimension: this.config.dimension,
          boxSize: this.config.boxSize,
          gridSize: this.config.pmGridSize,
          gravityLaw: this.config.gravityLaw,
          gravityConstant: this.config.gravityConstant,
        },
        this.accelerations,
      );
      this.accelerations = result.accelerations;
      this.particleDensity = result.particleDensity;
      if (this.config.scenario === 'cosmology' && result.meanDensity > 0) {
        for (let i = 0; i < this.particleDensity.length; i += 1) {
          this.particleDensity[i] = (this.particleDensity[i] ?? 0) / result.meanDensity;
        }
        this.maximumMeshDensity = result.maximumDensityRatio;
      } else {
        this.maximumMeshDensity = result.maximumDensity;
      }
      this.maximumAcceleration = result.maximumAcceleration;
      this.densityContrastRms = result.densityContrastRms;
      this.lastTreeNodeCount = 0;
      return;
    }

    this.maximumMeshDensity = Number.NaN;
    this.densityContrastRms = Number.NaN;
    if (this.particleDensity.length !== this.state.count) this.particleDensity = new Float64Array(this.state.count);
    else this.particleDensity.fill(0);
    if (this.config.solver === 'barnes-hut' && this.config.boundary === 'open') {
      const result = await this.computeBackend.computeBarnesHutGravity(this.state.positions, this.state.masses, this.state.count, {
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

    const result = await this.computeBackend.computeDirectGravity(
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

  private async stepNewtonian(): Promise<number> {
    const dt = Math.min(this.selectNewtonianTimeStep(), Math.max(0, this.config.endTime - this.time));
    if (!(dt > 0)) return 0;
    const count = this.state.count;
    if (this.config.integrator === 'euler') {
      for (let i = 0; i < count; i += 1) {
        const offset = 3 * i;
        for (let axis = 0; axis < this.config.dimension; axis += 1) {
          const index = offset + axis;
          this.state.positions[index] = (this.state.positions[index] ?? 0) + dt * (this.state.velocities[index] ?? 0);
          this.state.velocities[index] = (this.state.velocities[index] ?? 0) + dt * (this.accelerations[index] ?? 0);
        }
        if (this.config.dimension === 2) { this.state.positions[offset + 2] = 0; this.state.velocities[offset + 2] = 0; }
      }
      applyBoundary(this.state.positions, this.state.velocities, this.state.count, this.config.dimension, this.config.boxSize, this.config.boundary);
      if (this.config.contactModel === 'merge' && this.config.collisionRadius > 0) this.mergeContacts();
      await this.recomputeAccelerations();
      this.time += dt;
      this.updateEncounterMetrics();
      return dt;
    }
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
    await this.recomputeAccelerations();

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
    this.updateEncounterMetrics();
    return dt;
  }

  private async stepCosmology(): Promise<number> {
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
    await this.recomputeAccelerations();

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
        if (this.config.scenario === 'planetesimal-ring') {
          const firstType = this.state.particleTypes[i] ?? 0;
          const secondType = this.state.particleTypes[j] ?? 0;
          this.state.particleTypes[i] = firstType === 1 || secondType === 1 ? 1 : 2;
        } else {
          this.state.particleTypes[i] = Math.max(this.state.particleTypes[i] ?? 0, this.state.particleTypes[j] ?? 0);
        }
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

  public async step(): Promise<number> {
    if (this.stepCount >= this.config.maxSteps) return 0;
    if (this.config.scenario !== 'cosmology' && this.time >= this.config.endTime - 1e-12) return 0;
    const dtUsed = this.config.scenario === 'cosmology' ? await this.stepCosmology() : await this.stepNewtonian();
    if (dtUsed <= 0) return 0;
    this.stepCount += 1;
    this.lastDtUsed = dtUsed;
    return dtUsed;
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
    const radialVelocity = new Float32Array(count);
    const cosmological = this.config.scenario === 'cosmology';
    const physicalParticleMass = cosmological
      ? cosmologicalParticleMassMsunH(this.config.boxSize, count, this.config.cosmology)
      : 0;
    const peculiarVelocityScale = cosmological ? 100 * this.scaleFactor : 1;
    const center = this.computeMassCenter().centerOfMass;

    for (let i = 0; i < 3 * count; i += 1) {
      positions[i] = this.state.positions[i] ?? 0;
      velocities[i] = (this.state.velocities[i] ?? 0) * peculiarVelocityScale;
    }
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      masses[i] = cosmological ? physicalParticleMass : (this.state.masses[i] ?? 0);
      density[i] = this.particleDensity[i] ?? 0;
      const x = (this.state.positions[offset] ?? 0) - center[0];
      const y = (this.state.positions[offset + 1] ?? 0) - center[1];
      const z = (this.state.positions[offset + 2] ?? 0) - center[2];
      const radius = Math.max(vectorMagnitude(x, y, z), 1e-12);
      radialVelocity[i] = peculiarVelocityScale * (x * (this.state.velocities[offset] ?? 0) + y * (this.state.velocities[offset + 1] ?? 0) + z * (this.state.velocities[offset + 2] ?? 0)) / radius;
    }
    return {
      positions, velocities, masses, density,
      pressure: new Float32Array(count), temperature: new Float32Array(count), machNumber: new Float32Array(count),
      radialVelocity, divergence: new Float32Array(count), internalEnergy: new Float32Array(count),
      particleTypes: this.state.particleTypes.slice(), cellWidths: new Float32Array(count), annotations: [],
      count, dimension: this.config.dimension, boxSize: this.config.boxSize, metadata: this.frameMetadata(),
    };
  }

  private computeEnergies(): { kinetic: number; potential: number; total: number } {
    // A plain Newtonian total energy is not the conserved diagnostic in an expanding
    // comoving cosmological calculation, so avoid presenting a misleading value.
    if (this.config.scenario === 'cosmology') {
      return { kinetic: Number.NaN, potential: Number.NaN, total: Number.NaN };
    }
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
      this.config.solver !== 'particle-mesh' && this.state.count <= 2500
        ? computePairPotentialEnergy(this.state.positions, this.state.masses, this.state.count, this.gravityOptions())
        : Number.NaN;
    return { kinetic, potential, total: Number.isFinite(potential) ? kinetic + potential : Number.NaN };
  }

  private halfMassRadius(center: [number, number, number]): number {
    const rows: Array<{ r: number; m: number }> = [];
    let total = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const m = this.state.masses[i] ?? 0;
      rows.push({ r: vectorMagnitude((this.state.positions[offset] ?? 0) - center[0], (this.state.positions[offset + 1] ?? 0) - center[1], (this.state.positions[offset + 2] ?? 0) - center[2]), m });
      total += m;
    }
    rows.sort((a, b) => a.r - b.r);
    let cumulative = 0;
    for (const row of rows) { cumulative += row.m; if (cumulative >= 0.5 * total) return row.r; }
    return rows.at(-1)?.r ?? 0;
  }

  private scenarioMetrics(center: [number, number, number]): ScenarioMetric[] {
    const metrics: ScenarioMetric[] = [];
    if (this.config.scenario === 'two-body') {
      const dx = (this.state.positions[3] ?? 0) - (this.state.positions[0] ?? 0);
      const dy = (this.state.positions[4] ?? 0) - (this.state.positions[1] ?? 0);
      const dz = (this.state.positions[5] ?? 0) - (this.state.positions[2] ?? 0);
      metrics.push({ label: '二体間距離', value: vectorMagnitude(dx, dy, dz).toFixed(5), interpretation: '円軌道ならほぼ一定です。積分誤差が大きいと変動します。' });
    }
    if (this.config.scenario === 'gravity-assist' && this.state.count >= 3) {
      const probe = 6; const planet = 3;
      const probeSpeed = vectorMagnitude(this.state.velocities[probe] ?? 0, this.state.velocities[probe + 1] ?? 0, this.state.velocities[probe + 2] ?? 0);
      const separation = vectorMagnitude((this.state.positions[probe] ?? 0) - (this.state.positions[planet] ?? 0), (this.state.positions[probe + 1] ?? 0) - (this.state.positions[planet + 1] ?? 0), (this.state.positions[probe + 2] ?? 0) - (this.state.positions[planet + 2] ?? 0));
      metrics.push({ label: '探査機速度', value: probeSpeed.toFixed(4), interpretation: '恒星基準系での速度です。惑星とのエネルギー交換を観察します。' }, { label: '惑星–探査機距離', value: separation.toFixed(4) });
    }
    if (['cold-collapse', 'plummer', 'disk-galaxy'].includes(this.config.scenario)) {
      metrics.push({ label: '半質量半径 R50', value: this.halfMassRadius(center).toFixed(4), interpretation: '粒子質量の半分を含む半径です。収縮・膨張の定量指標です。' });
    }
    if (this.config.scenario === 'planetesimal-ring') {
      let maxMass = 0; let total = 0;
      for (const mass of this.state.masses) { maxMass = Math.max(maxMass, mass); total += mass; }
      metrics.push({ label: '最大成長体の質量比', value: `${(100 * maxMass / Math.max(total, 1e-12)).toFixed(2)}%`, interpretation: '中心星を含む場合は成分ラベルと併せて解釈してください。' });
    }
    if (this.config.scenario === 'cosmology') {
      metrics.push({ label: 'RMS δ', value: Number.isFinite(this.densityContrastRms) ? this.densityContrastRms.toFixed(4) : '—', interpretation: '密度contrastのbox内RMS。非線形成長の目安です。' }, { label: 'PM cell幅', value: `${(this.config.boxSize / this.config.pmGridSize).toFixed(3)} Mpc/h`, interpretation: '力分解能は粒子間隔とmesh cell幅の粗い方に制限されます。' });
    }
    return metrics;
  }

  public getDiagnostics(computeMilliseconds = 0): DiagnosticsSnapshot {
    const energies = this.computeEnergies();
    let px = 0;
    let py = 0;
    let pz = 0;
    let lx = 0;
    let ly = 0;
    let lz = 0;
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
    }

    const cosmological = this.config.scenario === 'cosmology';
    const redshift = cosmological ? 1 / this.scaleFactor - 1 : null;
    let note = '';
    if (cosmological) {
      note =
        `Gaussian random field + smooth transfer shape + σ₈ normalization + 1LPT (Zel’dovich) IC。` +
        `CIC + ${this.config.pmGridSize}³ periodic FFT Particle–Meshで、基本周期boxを1個だけ表示します。` +
        '粒子が境界を越えると反対側へwrapされます。';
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
      totalMass: cosmological
        ? cosmologicalParticleMassMsunH(this.config.boxSize, this.state.count, this.config.cosmology) * this.state.count
        : totalMass,
      relativeMassError,
      centerOfMassDrift,
      momentumMagnitude: vectorMagnitude(px, py, pz),
      angularMomentumMagnitude: vectorMagnitude(lx, ly, lz),
      virialRatio:
        Number.isFinite(energies.potential) && Math.abs(energies.potential) > 0
          ? (2 * energies.kinetic) / Math.abs(energies.potential)
          : Number.NaN,
      maximumAcceleration: this.maximumAcceleration,
      maximumDensity: this.maximumMeshDensity,
      minimumDensity: Number.NaN,
      densityContrastRms: this.densityContrastRms,
      averageNeighbors: Number.NaN,
      maximumMachNumber: Number.NaN,
      smoothingLength: Number.NaN,
      scaleFactor: cosmological ? this.scaleFactor : null,
      redshift,
      terminationDescription: this.terminationDescription(),
      scenarioStatus: this.scenarioStatus(),
      scenarioMetrics: this.scenarioMetrics(currentCenterOfMass),
      note: `${note}${note ? ' ' : ''}Integrator=${this.config.integrator}.`,
    };
  }
}
