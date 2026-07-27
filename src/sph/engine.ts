import { type ComputeBackend, SerialComputeBackend } from '../core/compute.js';
import { applyBoundary, vectorMagnitude } from '../core/math.js';
import type {
  DiagnosticsSnapshot,
  FrameAnnotation,
  ScenarioMetric,
  SimulationEngine,
  SimulationFrame,
  SphConfig,
} from '../core/types.js';
import { computePairPotentialEnergy } from '../nbody/direct.js';
import { createSphInitialState } from './initialConditions.js';
import { estimateCompactRemnant, remnantAnnotation, type CompactRemnantEstimate } from './remnant.js';
import { SphState } from './state.js';

interface SphDerivatives {
  acceleration: Float64Array;
  internalEnergyRate: Float64Array;
  divergence: Float64Array;
  neighborCounts: Uint16Array;
  maximumAcceleration: number;
  maximumMachNumber: number;
  averageNeighbors: number;
  cflTimeStep: number;
}

function finite(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const absolute = Math.abs(value);
  if ((absolute > 0 && absolute < 1e-3) || absolute >= 1e4) return value.toExponential(3);
  return value.toLocaleString(undefined, { maximumSignificantDigits: 5 });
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
  private initialHalfMassRadius = Number.NaN;
  private freeFallTime = Number.NaN;
  private remnant: CompactRemnantEstimate | null = null;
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
    this.remnant = this.config.scenario === 'supernova-remnant'
      ? estimateCompactRemnant(this.config.progenitorMassSolar, this.config.explosionEnergyBethe, this.config.remnantPrescription)
      : null;
    this.derivatives = await this.computeDerivatives();
    this.initialTotalEnergy = this.computeEnergies().total;
    const initialMassCenter = this.computeMassCenter();
    this.initialTotalMass = initialMassCenter.totalMass;
    this.initialCenterOfMass = initialMassCenter.centerOfMass;
    this.initialHalfMassRadius = this.computeHalfMassRadius(initialMassCenter.centerOfMass);
    const volume = this.config.dimension === 3
      ? (4 / 3) * Math.PI * (0.34 * this.config.boxSize) ** 3
      : Math.PI * (0.34 * this.config.boxSize) ** 2;
    const meanDensity = initialMassCenter.totalMass / Math.max(volume, 1e-12);
    this.freeFallTime = Math.sqrt((3 * Math.PI) / Math.max(32 * this.config.gravityConstant * meanDensity, 1e-12));
  }

  private computeMassCenter(): { totalMass: number; centerOfMass: [number, number, number] } {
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
    return totalMass > 0
      ? { totalMass, centerOfMass: [weightedX / totalMass, weightedY / totalMass, weightedZ / totalMass] }
      : { totalMass, centerOfMass: [0, 0, 0] };
  }

  private computeHalfMassRadius(center: [number, number, number]): number {
    const entries: Array<{ radius: number; mass: number }> = [];
    let totalMass = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const radius = vectorMagnitude(
        (this.state.positions[offset] ?? 0) - center[0],
        (this.state.positions[offset + 1] ?? 0) - center[1],
        (this.state.positions[offset + 2] ?? 0) - center[2],
      );
      const mass = this.state.masses[i] ?? 0;
      entries.push({ radius, mass });
      totalMass += mass;
    }
    entries.sort((a, b) => a.radius - b.radius);
    let cumulative = 0;
    for (const entry of entries) {
      cumulative += entry.mass;
      if (cumulative >= 0.5 * totalMass) return entry.radius;
    }
    return entries.at(-1)?.radius ?? 0;
  }

  private particleTypeLabels(): string[] {
    switch (this.config.scenario) {
      case 'sod-shock': return ['初期左側：高密度・高圧', '初期右側：低密度・低圧'];
      case 'kelvin-helmholtz': return ['初期中央層', '初期外側層'];
      case 'rayleigh-taylor': return ['初期上層：重い流体', '初期下層：軽い流体'];
      case 'blast-wave': return ['周囲ガス', '初期高温領域'];
      case 'cloud-crushing': return ['高速wind', '初期高密度cloud'];
      case 'stable-cloud':
      case 'jeans-collapse': return ['初期外層', '初期中間層', '初期中心層'];
      case 'rotating-cloud':
      case 'keplerian-disk':
      case 'self-gravitating-disk': return ['初期方位0', '初期方位1', '初期方位2', '初期方位3', '初期方位4', '初期方位5'];
      case 'supernova-remnant': return ['星間媒質', '初期ejecta'];
      case 'dam-break': return ['液体bulk', '初期自由表面付近'];
    }
  }

  private frameMetadata(): SimulationFrame['metadata'] {
    const liquid = this.config.equationOfState === 'tait-liquid';
    return {
      positionLabel: 'SPH particle position',
      positionUnit: liquid ? 'code length (container)' : 'code length',
      scalarLabels: {
        speed: '速さ |v|',
        radialVelocity: '半径方向速度 vᵣ',
        mass: 'SPH粒子質量 m',
        density: this.config.dimension === 2 ? '面密度 Σ' : '密度 ρ',
        pressure: '圧力 P',
        temperature: liquid ? '密度比 ρ/ρ₀' : '温度proxy P/ρ',
        mach: 'Mach数 |v|/cₛ',
        divergence: '速度発散 ∇·v',
        internalEnergy: '比内部エネルギー u',
        type: '初期成分・passive label',
      },
      scalarUnits: {
        speed: 'code velocity', radialVelocity: 'code velocity', mass: 'code mass',
        density: this.config.dimension === 2 ? 'code mass/area' : 'code mass/volume',
        pressure: 'code pressure', temperature: 'dimensionless', mach: 'dimensionless',
        divergence: '1/code time', internalEnergy: 'code energy/mass', type: 'categorical',
      },
      logarithmicChannels: ['mass', 'density', 'pressure', 'temperature', 'internalEnergy'],
      divergingChannels: ['radialVelocity', 'divergence'],
      availableChannels: ['speed', 'radialVelocity', 'mass', 'density', 'pressure', 'temperature', 'mach', 'divergence', 'internalEnergy', 'type'],
      particleTypeLabels: this.particleTypeLabels(),
      particleRepresentation: liquid
        ? '各点は弱圧縮性液体を離散化するSPH particleです。壁は反射境界で近似され、実在の水分子ではありません。'
        : '各点はLagrangian流体要素を表すSPH particleです。色の成分ラベルは初期領域を追跡するpassive labelです。',
      densityInterpretation: this.config.dimension === 2
        ? '近傍粒子を2次元cubic-spline kernelで平滑化した面密度Σです。'
        : '近傍粒子を3次元cubic-spline kernelで平滑化した体積密度ρです。',
      renderPrimitive: 'particles',
    };
  }

  private annotations(): FrameAnnotation[] {
    if (this.config.scenario === 'supernova-remnant' && this.remnant) return [remnantAnnotation(this.remnant)];
    if ((this.config.scenario === 'keplerian-disk' || this.config.scenario === 'self-gravitating-disk') && this.config.centralPointMass > 0) {
      return [{ x: 0, y: 0, z: 0, label: `中心天体 M=${this.config.centralPointMass.toFixed(2)}`, kind: 'star', radius: 0.045 }];
    }
    return [];
  }

  private terminationDescription(): string {
    const base = `t=${this.config.endTime.toFixed(3)}、または安全上限 ${this.config.maxSteps.toLocaleString()} step。`;
    switch (this.config.scenario) {
      case 'stable-cloud':
      case 'jeans-collapse':
      case 'rotating-cloud': return `${base} sink particle生成や密度閾値による自動停止は行いません。`;
      case 'keplerian-disk':
      case 'self-gravitating-disk': return `${base} r=1での基準軌道数を進行状況に併記します。`;
      case 'supernova-remnant': return `${base} shockがbox端に達しても自動停止しないため、端到達後はopen boundaryの影響に注意してください。`;
      case 'dam-break': return `${base} 液体frontが壁に衝突した後も反射境界で継続します。`;
      default: return base;
    }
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
      equationOfState: this.config.equationOfState,
      liquidRestDensity: this.config.liquidRestDensity,
      liquidSoundSpeed: this.config.liquidSoundSpeed,
      liquidGamma: this.config.liquidGamma,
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
    this.state.divergence.set(hydro.divergence);
    const acceleration = hydro.acceleration;

    if (this.config.selfGravity) {
      const gravity = this.config.boundary === 'open'
        ? await this.computeBackend.computeBarnesHutGravity(this.state.positions, this.state.masses, count, {
            dimension: this.config.dimension, gravityLaw: 'newton-3d', gravityConstant: this.config.gravityConstant,
            softening: this.config.gravitySoftening, openingAngle: 0.65,
          })
        : await this.computeBackend.computeDirectGravity(this.state.positions, this.state.masses, count, {
            dimension: this.config.dimension, boundary: this.config.boundary, boxSize: this.config.boxSize,
            gravityLaw: 'newton-3d', gravityConstant: this.config.gravityConstant, softening: this.config.gravitySoftening,
          });
      for (let i = 0; i < acceleration.length; i += 1) acceleration[i] = (acceleration[i] ?? 0) + (gravity.accelerations[i] ?? 0);
    }

    if (this.config.centralPointMass > 0) {
      const epsilon2 = this.config.gravitySoftening ** 2;
      for (let i = 0; i < count; i += 1) {
        const offset = 3 * i;
        const x = this.state.positions[offset] ?? 0;
        const y = this.state.positions[offset + 1] ?? 0;
        const z = this.config.dimension === 3 ? this.state.positions[offset + 2] ?? 0 : 0;
        const denominator = (x * x + y * y + z * z + epsilon2) ** 1.5;
        const factor = denominator > 0 ? -this.config.gravityConstant * this.config.centralPointMass / denominator : 0;
        acceleration[offset] = (acceleration[offset] ?? 0) + factor * x;
        acceleration[offset + 1] = (acceleration[offset + 1] ?? 0) + factor * y;
        if (this.config.dimension === 3) acceleration[offset + 2] = (acceleration[offset + 2] ?? 0) + factor * z;
      }
    }

    if (this.config.externalGravity > 0) {
      for (let i = 0; i < count; i += 1) acceleration[3 * i + 1] = (acceleration[3 * i + 1] ?? 0) - this.config.externalGravity;
    }

    if (this.config.coolingTime > 0 && this.config.equationOfState === 'ideal-gas') {
      for (let i = 0; i < count; i += 1) {
        hydro.internalEnergyRate[i] = (hydro.internalEnergyRate[i] ?? 0)
          - ((this.state.internalEnergy[i] ?? 0) - this.config.minimumInternalEnergy) / this.config.coolingTime;
      }
    }
    if (this.config.equationOfState === 'tait-liquid') hydro.internalEnergyRate.fill(0);

    let maximumAcceleration = 0;
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      maximumAcceleration = Math.max(maximumAcceleration, vectorMagnitude(acceleration[offset] ?? 0, acceleration[offset + 1] ?? 0, acceleration[offset + 2] ?? 0));
    }

    if (this.config.adaptiveSmoothing && hydro.averageNeighbors > 1) {
      const exponent = 1 / this.config.dimension;
      const desiredFactor = (this.config.targetNeighbors / hydro.averageNeighbors) ** exponent;
      const factor = Math.max(0.94, Math.min(1.06, desiredFactor));
      const minimum = this.config.boxSize / 500;
      const maximum = this.config.boxSize / 8;
      this.smoothingLength = Math.max(minimum, Math.min(maximum, this.smoothingLength * factor));
      this.config.smoothingLength = this.smoothingLength;
    }

    return {
      acceleration, internalEnergyRate: hydro.internalEnergyRate, divergence: hydro.divergence,
      neighborCounts: hydro.neighborCounts, maximumAcceleration, maximumMachNumber: hydro.maximumMachNumber,
      averageNeighbors: hydro.averageNeighbors, cflTimeStep: hydro.cflTimeStep,
    };
  }

  public async step(): Promise<number> {
    if (this.stepCount >= this.config.maxSteps || this.time >= this.config.endTime - 1e-12) return 0;
    const accelerationLimit = this.derivatives.maximumAcceleration > 0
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
        this.state.velocities[index] = (this.state.velocities[index] ?? 0) + 0.5 * dt * (this.derivatives.acceleration[index] ?? 0);
      }
      if (this.config.equationOfState === 'ideal-gas') {
        this.state.internalEnergy[i] = Math.max(this.config.minimumInternalEnergy, (this.state.internalEnergy[i] ?? 0) + 0.5 * dt * (this.derivatives.internalEnergyRate[i] ?? 0));
      }
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        this.state.positions[index] = (this.state.positions[index] ?? 0) + dt * (this.state.velocities[index] ?? 0);
      }
      if (this.config.dimension === 2) { this.state.positions[offset + 2] = 0; this.state.velocities[offset + 2] = 0; }
    }

    applyBoundary(this.state.positions, this.state.velocities, this.state.count, this.config.dimension, this.config.boxSize, this.config.boundary);
    this.derivatives = await this.computeDerivatives();

    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      for (let axis = 0; axis < this.config.dimension; axis += 1) {
        const index = offset + axis;
        this.state.velocities[index] = (this.state.velocities[index] ?? 0) + 0.5 * dt * (this.derivatives.acceleration[index] ?? 0);
      }
      if (this.config.equationOfState === 'ideal-gas') {
        this.state.internalEnergy[i] = Math.max(this.config.minimumInternalEnergy, (this.state.internalEnergy[i] ?? 0) + 0.5 * dt * (this.derivatives.internalEnergyRate[i] ?? 0));
      }
    }

    this.time += dt;
    this.stepCount += 1;
    this.lastDtUsed = dt;
    return dt;
  }

  public getRuntimeInfo() { return this.computeBackend.getRuntimeInfo(); }
  public dispose(): void { this.computeBackend.dispose(); }

  public getFrame(): SimulationFrame {
    const count = this.state.count;
    const positions = new Float32Array(3 * count);
    const velocities = new Float32Array(3 * count);
    const masses = new Float32Array(count);
    const density = new Float32Array(count);
    const pressure = new Float32Array(count);
    const temperature = new Float32Array(count);
    const machNumber = new Float32Array(count);
    const radialVelocity = new Float32Array(count);
    const divergence = new Float32Array(count);
    const internalEnergy = new Float32Array(count);
    const center = this.computeMassCenter().centerOfMass;
    for (let i = 0; i < 3 * count; i += 1) { positions[i] = this.state.positions[i] ?? 0; velocities[i] = this.state.velocities[i] ?? 0; }
    for (let i = 0; i < count; i += 1) {
      const offset = 3 * i;
      const x = (this.state.positions[offset] ?? 0) - center[0];
      const y = (this.state.positions[offset + 1] ?? 0) - center[1];
      const z = (this.state.positions[offset + 2] ?? 0) - center[2];
      const radius = Math.max(vectorMagnitude(x, y, z), 1e-12);
      const vx = this.state.velocities[offset] ?? 0;
      const vy = this.state.velocities[offset + 1] ?? 0;
      const vz = this.state.velocities[offset + 2] ?? 0;
      const speed = vectorMagnitude(vx, vy, vz);
      const rho = this.state.density[i] ?? 0;
      masses[i] = this.state.masses[i] ?? 0;
      density[i] = rho;
      pressure[i] = this.state.pressure[i] ?? 0;
      temperature[i] = this.config.equationOfState === 'tait-liquid'
        ? rho / Math.max(this.config.liquidRestDensity, 1e-12)
        : (this.state.pressure[i] ?? 0) / Math.max(rho, 1e-12);
      machNumber[i] = speed / Math.max(this.state.soundSpeed[i] ?? 0, 1e-12);
      radialVelocity[i] = (x * vx + y * vy + z * vz) / radius;
      divergence[i] = this.state.divergence[i] ?? 0;
      internalEnergy[i] = this.state.internalEnergy[i] ?? 0;
    }
    return {
      positions, velocities, masses, density, pressure, temperature, machNumber, radialVelocity, divergence,
      internalEnergy, particleTypes: this.state.particleTypes.slice(), cellWidths: new Float32Array(count),
      annotations: this.annotations(), count, dimension: this.config.dimension, boxSize: this.config.boxSize,
      metadata: this.frameMetadata(),
    };
  }

  private computeEnergies(): { kinetic: number; potential: number; internal: number; total: number } {
    let kinetic = 0;
    let internal = 0;
    let externalPotential = 0;
    let centralPotential = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const speed2 = (this.state.velocities[offset] ?? 0) ** 2 + (this.state.velocities[offset + 1] ?? 0) ** 2 + (this.state.velocities[offset + 2] ?? 0) ** 2;
      const mass = this.state.masses[i] ?? 0;
      kinetic += 0.5 * mass * speed2;
      internal += mass * (this.state.internalEnergy[i] ?? 0);
      if (this.config.externalGravity > 0) externalPotential += mass * this.config.externalGravity * (this.state.positions[offset + 1] ?? 0);
      if (this.config.centralPointMass > 0) {
        const radius = Math.sqrt((this.state.positions[offset] ?? 0) ** 2 + (this.state.positions[offset + 1] ?? 0) ** 2 + (this.state.positions[offset + 2] ?? 0) ** 2 + this.config.gravitySoftening ** 2);
        centralPotential -= this.config.gravityConstant * this.config.centralPointMass * mass / Math.max(radius, 1e-12);
      }
    }
    const selfPotential = this.config.selfGravity && this.state.count <= 2600
      ? computePairPotentialEnergy(this.state.positions, this.state.masses, this.state.count, {
          dimension: this.config.dimension, boundary: this.config.boundary, boxSize: this.config.boxSize,
          gravityLaw: 'newton-3d', gravityConstant: this.config.gravityConstant, softening: this.config.gravitySoftening,
        })
      : 0;
    const potential = selfPotential + externalPotential + centralPotential;
    return { kinetic, potential, internal, total: kinetic + potential + internal };
  }

  private shockRadius(): number {
    const pressureValues = Array.from(this.state.pressure).filter(Number.isFinite).sort((a, b) => a - b);
    const threshold = pressureValues[Math.floor(0.8 * Math.max(0, pressureValues.length - 1))] ?? Number.POSITIVE_INFINITY;
    const radii: number[] = [];
    for (let i = 0; i < this.state.count; i += 1) {
      if ((this.state.pressure[i] ?? 0) < threshold) continue;
      const offset = 3 * i;
      radii.push(vectorMagnitude(this.state.positions[offset] ?? 0, this.state.positions[offset + 1] ?? 0, this.state.positions[offset + 2] ?? 0));
    }
    radii.sort((a, b) => a - b);
    return radii[Math.floor(0.9 * Math.max(0, radii.length - 1))] ?? 0;
  }

  private scenarioMetrics(center: [number, number, number]): ScenarioMetric[] {
    const metrics: ScenarioMetric[] = [];
    const halfMassRadius = this.computeHalfMassRadius(center);
    let inward = 0;
    let outward = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const x = (this.state.positions[offset] ?? 0) - center[0];
      const y = (this.state.positions[offset + 1] ?? 0) - center[1];
      const z = (this.state.positions[offset + 2] ?? 0) - center[2];
      const radius = Math.max(vectorMagnitude(x, y, z), 1e-12);
      const vr = (x * (this.state.velocities[offset] ?? 0) + y * (this.state.velocities[offset + 1] ?? 0) + z * (this.state.velocities[offset + 2] ?? 0)) / radius;
      if (vr < 0) inward += 1; else outward += 1;
    }

    if (['stable-cloud', 'jeans-collapse', 'rotating-cloud'].includes(this.config.scenario)) {
      metrics.push(
        { label: 't / tff', value: finite(this.time / Math.max(this.freeFallTime, 1e-12)), interpretation: '1に近いほど初期平均密度から見た自由落下時間に達しています。' },
        { label: 'R50 / R50,0', value: finite(halfMassRadius / Math.max(this.initialHalfMassRadius, 1e-12)), interpretation: '1未満なら質量の半分を含む半径が縮小しています。' },
        { label: '内向き粒子率', value: `${(100 * inward / Math.max(1, inward + outward)).toFixed(1)}%`, interpretation: '半径方向速度vᵣ<0の粒子割合です。' },
      );
    }
    if (this.config.scenario === 'keplerian-disk' || this.config.scenario === 'self-gravitating-disk') {
      const period = 2 * Math.PI / Math.sqrt(Math.max(this.config.gravityConstant * this.config.centralPointMass, 1e-12));
      metrics.push(
        { label: 'r=1基準軌道', value: `${(this.time / period).toFixed(2)} 周`, interpretation: '中心質量だけから計算したr=1のKepler周期です。' },
        { label: 'R50', value: finite(halfMassRadius), interpretation: '円盤の半質量半径です。数値粘性による拡散・収縮の目安になります。' },
        { label: '設定Q目安', value: this.config.diskQTarget.toFixed(2), interpretation: '初期温度設定に使った教育用の安定度目安で、局所的に厳密計算したToomre Qではありません。' },
      );
    }
    if (this.config.scenario === 'blast-wave' || this.config.scenario === 'supernova-remnant') {
      metrics.push({ label: 'shock半径proxy', value: finite(this.shockRadius()), interpretation: '高圧粒子の外側90 percentile半径です。厳密なshock finderではありません。' });
    }
    if (this.config.scenario === 'supernova-remnant' && this.remnant) {
      metrics.push(
        { label: 'compact remnant', value: `${this.remnant.label} ${this.remnant.remnantMassSolar.toFixed(2)} M☉`, interpretation: this.remnant.outcomeExplanation },
        { label: 'ejecta mass', value: `${this.remnant.ejectaMassSolar.toFixed(2)} M☉`, interpretation: '選択した教育用prescriptionから得た値です。SPH粒子のcode massとは別の物理ラベルです。' },
      );
    }
    if (this.config.scenario === 'dam-break') {
      let front = -Number.POSITIVE_INFINITY;
      let top = -Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.state.count; i += 1) { front = Math.max(front, this.state.positions[3 * i] ?? -Infinity); top = Math.max(top, this.state.positions[3 * i + 1] ?? -Infinity); }
      metrics.push({ label: '液体front x', value: finite(front), interpretation: '最も右へ進んだSPH particleの位置です。' }, { label: '自由表面最高点 y', value: finite(top) });
    }
    if (this.config.scenario === 'kelvin-helmholtz' || this.config.scenario === 'rayleigh-taylor') {
      let crossed = 0;
      for (let i = 0; i < this.state.count; i += 1) {
        const y = this.state.positions[3 * i + 1] ?? 0;
        const type = this.state.particleTypes[i] ?? 0;
        if (this.config.scenario === 'rayleigh-taylor') {
          if ((type === 0 && y < 0) || (type === 1 && y > 0)) crossed += 1;
        } else {
          const middle = Math.abs(y) < 0.18 * this.config.boxSize;
          if ((type === 0 && !middle) || (type === 1 && middle)) crossed += 1;
        }
      }
      metrics.push({ label: '界面横断率', value: `${(100 * crossed / Math.max(1, this.state.count)).toFixed(1)}%`, interpretation: '初期成分ラベルが元の層領域を越えた割合で、簡易mixing proxyです。' });
    }
    if (this.config.scenario === 'cloud-crushing') {
      let cloudCount = 0;
      let denseCloud = 0;
      for (let i = 0; i < this.state.count; i += 1) {
        if ((this.state.particleTypes[i] ?? 0) !== 1) continue;
        cloudCount += 1;
        if ((this.state.density[i] ?? 0) > 2) denseCloud += 1;
      }
      metrics.push({ label: 'dense cloud survival', value: `${(100 * denseCloud / Math.max(1, cloudCount)).toFixed(1)}%`, interpretation: '初期cloud粒子のうちdensity>2を保つ割合です。' });
    }
    return metrics;
  }

  public getDiagnostics(computeMilliseconds = 0): DiagnosticsSnapshot {
    const energies = this.computeEnergies();
    let px = 0; let py = 0; let pz = 0; let lx = 0; let ly = 0; let lz = 0;
    let maximumDensity = 0; let minimumDensity = Number.POSITIVE_INFINITY;
    let totalMass = 0; let weightedX = 0; let weightedY = 0; let weightedZ = 0;
    for (let i = 0; i < this.state.count; i += 1) {
      const offset = 3 * i;
      const mass = this.state.masses[i] ?? 0;
      const x = this.state.positions[offset] ?? 0; const y = this.state.positions[offset + 1] ?? 0; const z = this.state.positions[offset + 2] ?? 0;
      const vx = this.state.velocities[offset] ?? 0; const vy = this.state.velocities[offset + 1] ?? 0; const vz = this.state.velocities[offset + 2] ?? 0;
      totalMass += mass; weightedX += mass * x; weightedY += mass * y; weightedZ += mass * z;
      px += mass * vx; py += mass * vy; pz += mass * vz;
      lx += mass * (y * vz - z * vy); ly += mass * (z * vx - x * vz); lz += mass * (x * vy - y * vx);
      maximumDensity = Math.max(maximumDensity, this.state.density[i] ?? 0);
      minimumDensity = Math.min(minimumDensity, this.state.density[i] ?? Number.POSITIVE_INFINITY);
    }
    const relativeEnergyError = Number.isFinite(this.initialTotalEnergy) && Math.abs(this.initialTotalEnergy) > 0
      ? (energies.total - this.initialTotalEnergy) / Math.abs(this.initialTotalEnergy) : Number.NaN;
    const relativeMassError = Number.isFinite(this.initialTotalMass) && Math.abs(this.initialTotalMass) > 0
      ? (totalMass - this.initialTotalMass) / Math.abs(this.initialTotalMass) : Number.NaN;
    const center: [number, number, number] = totalMass > 0 ? [weightedX / totalMass, weightedY / totalMass, weightedZ / totalMass] : [0, 0, 0];
    const centerOfMassDrift = this.config.boundary === 'open'
      ? vectorMagnitude(center[0] - this.initialCenterOfMass[0], center[1] - this.initialCenterOfMass[1], center[2] - this.initialCenterOfMass[2])
      : Number.NaN;
    const potential = energies.potential;
    const virialRatio = Number.isFinite(potential) && Math.abs(potential) > 0 ? (2 * (energies.kinetic + energies.internal)) / Math.abs(potential) : Number.NaN;
    const noteParts = [
      `SPH: cubic-spline kernel, ${this.config.adaptiveSmoothing ? 'global adaptive' : 'fixed'} h, Monaghan型人工粘性, global CFL timestep.`,
      this.config.equationOfState === 'tait-liquid'
        ? '液体modeはTait EOSと反射境界による定性的なweakly-compressible demoで、壁ghost particleや非圧縮性projection法は未実装です。'
        : '天体ガスmodeは理想気体EOSです。',
    ];
    if (this.config.coolingTime > 0) noteParts.push(`内部エネルギーをtcool=${this.config.coolingTime}で指数冷却するtoy modelを使用。`);
    if (this.remnant) noteParts.push(this.remnant.warning);
    return {
      engine: 'sph', step: this.stepCount, time: this.time, timeLabel: `t=${this.time.toFixed(4)}`,
      dtUsed: this.lastDtUsed, particleCount: this.state.count, computeMilliseconds,
      kineticEnergy: energies.kinetic, potentialEnergy: energies.potential, internalEnergy: energies.internal,
      totalEnergy: energies.total, relativeEnergyError, totalMass, relativeMassError, centerOfMassDrift,
      momentumMagnitude: vectorMagnitude(px, py, pz), angularMomentumMagnitude: vectorMagnitude(lx, ly, lz),
      virialRatio, maximumAcceleration: this.derivatives.maximumAcceleration, maximumDensity,
      minimumDensity: Number.isFinite(minimumDensity) ? minimumDensity : Number.NaN, densityContrastRms: Number.NaN,
      averageNeighbors: this.derivatives.averageNeighbors, maximumMachNumber: this.derivatives.maximumMachNumber,
      smoothingLength: this.smoothingLength, scaleFactor: null, redshift: null,
      terminationDescription: this.terminationDescription(),
      scenarioStatus: `進行率=${Math.min(100, 100 * this.time / Math.max(this.config.endTime, 1e-12)).toFixed(1)}%、平均近傍数=${this.derivatives.averageNeighbors.toFixed(1)}、h=${this.smoothingLength.toPrecision(3)}。`,
      scenarioMetrics: this.scenarioMetrics(center), note: noteParts.join(' '),
    };
  }
}
