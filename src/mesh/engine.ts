import type {
  DiagnosticsSnapshot,
  MeshConfig,
  ScenarioMetric,
  SimulationEngine,
  SimulationFrame,
} from '../core/types.js';

interface Primitive {
  rho: number;
  velocity: number;
  pressure: number;
}

interface ConservedDensity {
  mass: number;
  momentum: number;
  energy: number;
}

interface AleFlux extends ConservedDensity {}

const DENSITY_FLOOR = 1e-8;
const PRESSURE_FLOOR = 1e-8;

function primitiveToDensity(state: Primitive, gamma: number): ConservedDensity {
  const rho = Math.max(state.rho, DENSITY_FLOOR);
  const pressure = Math.max(state.pressure, PRESSURE_FLOOR);
  return {
    mass: rho,
    momentum: rho * state.velocity,
    energy: pressure / (gamma - 1) + 0.5 * rho * state.velocity ** 2,
  };
}

function densityToPrimitive(state: ConservedDensity, gamma: number): Primitive {
  const rho = Math.max(state.mass, DENSITY_FLOOR);
  const velocity = state.momentum / rho;
  const pressure = Math.max(PRESSURE_FLOOR, (gamma - 1) * (state.energy - 0.5 * rho * velocity ** 2));
  return { rho, velocity, pressure };
}

function physicalFlux(state: Primitive, gamma: number): AleFlux {
  const conserved = primitiveToDensity(state, gamma);
  return {
    mass: conserved.momentum,
    momentum: conserved.momentum * state.velocity + state.pressure,
    energy: state.velocity * (conserved.energy + state.pressure),
  };
}

/**
 * First-order HLLC flux through a face moving at speed w.
 *
 * The branch is sampled at x/t=w and returns the laboratory-frame conserved
 * flux relative to the moving face, F(U)-wU. Unlike two-wave HLL, HLLC keeps
 * the contact wave and therefore makes the advection benefit of a co-moving
 * mesh visible in the contact-discontinuity laboratory.
 */
export function hllcAleFlux(left: Primitive, right: Primitive, gamma: number, faceVelocity: number): AleFlux {
  const ul = primitiveToDensity(left, gamma);
  const ur = primitiveToDensity(right, gamma);
  const fl = physicalFlux(left, gamma);
  const fr = physicalFlux(right, gamma);
  const cl = Math.sqrt(Math.max(gamma * left.pressure / Math.max(left.rho, DENSITY_FLOOR), 0));
  const cr = Math.sqrt(Math.max(gamma * right.pressure / Math.max(right.rho, DENSITY_FLOOR), 0));
  const sl = Math.min(left.velocity - cl, right.velocity - cr);
  const sr = Math.max(left.velocity + cl, right.velocity + cr);

  const relative = (flux: AleFlux, state: ConservedDensity): AleFlux => ({
    mass: flux.mass - faceVelocity * state.mass,
    momentum: flux.momentum - faceVelocity * state.momentum,
    energy: flux.energy - faceVelocity * state.energy,
  });
  if (faceVelocity <= sl) return relative(fl, ul);
  if (faceVelocity >= sr) return relative(fr, ur);

  const denominator = left.rho * (sl - left.velocity) - right.rho * (sr - right.velocity);
  if (Math.abs(denominator) < 1e-12 || !(sr > sl)) {
    const inverse = 1 / Math.max(sr - sl, 1e-12);
    const hllState: ConservedDensity = {
      mass: (sr * ur.mass - sl * ul.mass - (fr.mass - fl.mass)) * inverse,
      momentum: (sr * ur.momentum - sl * ul.momentum - (fr.momentum - fl.momentum)) * inverse,
      energy: (sr * ur.energy - sl * ul.energy - (fr.energy - fl.energy)) * inverse,
    };
    const hllFlux: AleFlux = {
      mass: (sr * fl.mass - sl * fr.mass + sl * sr * (ur.mass - ul.mass)) * inverse,
      momentum: (sr * fl.momentum - sl * fr.momentum + sl * sr * (ur.momentum - ul.momentum)) * inverse,
      energy: (sr * fl.energy - sl * fr.energy + sl * sr * (ur.energy - ul.energy)) * inverse,
    };
    return relative(hllFlux, hllState);
  }

  const sm = (
    right.pressure - left.pressure
    + left.rho * left.velocity * (sl - left.velocity)
    - right.rho * right.velocity * (sr - right.velocity)
  ) / denominator;

  const star = (
    state: Primitive,
    conserved: ConservedDensity,
    flux: AleFlux,
    waveSpeed: number,
  ): { state: ConservedDensity; flux: AleFlux } => {
    const waveDenominator = waveSpeed - sm;
    const safeWaveDenominator = Math.abs(waveDenominator) < 1e-12
      ? (waveDenominator < 0 ? -1e-12 : 1e-12)
      : waveDenominator;
    const rhoStar = state.rho * (waveSpeed - state.velocity) / safeWaveDenominator;
    const specificTotalEnergy = conserved.energy / Math.max(state.rho, DENSITY_FLOOR);
    const energyStar = rhoStar * (
      specificTotalEnergy
      + (sm - state.velocity) * (
        sm + state.pressure / (
          Math.abs(state.rho * (waveSpeed - state.velocity)) < 1e-12
            ? (waveSpeed - state.velocity < 0 ? -1e-12 : 1e-12)
            : state.rho * (waveSpeed - state.velocity)
        )
      )
    );
    const stateStar: ConservedDensity = {
      mass: rhoStar,
      momentum: rhoStar * sm,
      energy: energyStar,
    };
    return {
      state: stateStar,
      flux: {
        mass: flux.mass + waveSpeed * (stateStar.mass - conserved.mass),
        momentum: flux.momentum + waveSpeed * (stateStar.momentum - conserved.momentum),
        energy: flux.energy + waveSpeed * (stateStar.energy - conserved.energy),
      },
    };
  };

  if (faceVelocity <= sm) {
    const leftStar = star(left, ul, fl, sl);
    return relative(leftStar.flux, leftStar.state);
  }
  const rightStar = star(right, ur, fr, sr);
  return relative(rightStar.flux, rightStar.state);
}

/** Backward-compatible name retained for existing imports; v1.0 uses HLLC. */
export function hllAleFlux(left: Primitive, right: Primitive, gamma: number, faceVelocity: number): AleFlux {
  return hllcAleFlux(left, right, gamma, faceVelocity);
}

export class MovingMeshEngine implements SimulationEngine {
  public readonly config: MeshConfig;
  private faces = new Float64Array(0);
  private mass = new Float64Array(0);
  private momentum = new Float64Array(0);
  private energy = new Float64Array(0);
  private particleTypes = new Uint8Array(0);
  private stepCount = 0;
  private time = 0;
  private lastDt = 0;
  private initialMass = 0;
  private initialMomentum = 0;
  private initialEnergy = 0;

  public constructor(config: MeshConfig) { this.config = config; }

  public initialize(): void {
    const n = this.config.cellCount;
    const half = this.config.boxSize / 2;
    const dx = this.config.boxSize / n;
    this.faces = new Float64Array(n + 1);
    this.mass = new Float64Array(n);
    this.momentum = new Float64Array(n);
    this.energy = new Float64Array(n);
    this.particleTypes = new Uint8Array(n);
    for (let i = 0; i <= n; i += 1) this.faces[i] = -half + i * dx;
    for (let i = 0; i < n; i += 1) {
      const x = 0.5 * ((this.faces[i] ?? 0) + (this.faces[i + 1] ?? 0));
      let primitive: Primitive;
      if (this.config.scenario === 'sod-shock') {
        primitive = x < 0 ? { rho: 1, velocity: 0, pressure: 1 } : { rho: 0.125, velocity: 0, pressure: 0.1 };
        this.particleTypes[i] = x < 0 ? 0 : 1;
      } else if (this.config.scenario === 'advected-contact') {
        primitive = x < -0.12 ? { rho: 1, velocity: 0.8, pressure: 1 } : { rho: 2, velocity: 0.8, pressure: 1 };
        this.particleTypes[i] = x < -0.12 ? 0 : 1;
      } else {
        primitive = Math.abs(x) < 0.08 ? { rho: 1, velocity: 0, pressure: 80 } : { rho: 1, velocity: 0, pressure: 0.1 };
        this.particleTypes[i] = Math.abs(x) < 0.08 ? 1 : 0;
      }
      const conserved = primitiveToDensity(primitive, this.config.gamma);
      this.mass[i] = conserved.mass * dx;
      this.momentum[i] = conserved.momentum * dx;
      this.energy[i] = conserved.energy * dx;
    }
    this.stepCount = 0;
    this.time = 0;
    this.lastDt = 0;
    const totals = this.totals();
    this.initialMass = totals.mass;
    this.initialMomentum = totals.momentum;
    this.initialEnergy = totals.energy;
  }

  private width(i: number): number { return Math.max(1e-12, (this.faces[i + 1] ?? 0) - (this.faces[i] ?? 0)); }

  private primitive(i: number): Primitive {
    const width = this.width(i);
    return densityToPrimitive({ mass: (this.mass[i] ?? 0) / width, momentum: (this.momentum[i] ?? 0) / width, energy: (this.energy[i] ?? 0) / width }, this.config.gamma);
  }

  private faceVelocities(primitives: Primitive[]): Float64Array {
    const n = this.config.cellCount;
    const velocity = new Float64Array(n + 1);
    if (this.config.meshMotion === 'fixed') return velocity;
    for (let face = 1; face < n; face += 1) {
      const left = primitives[face - 1]!;
      const right = primitives[face]!;
      const widthLeft = this.width(face - 1);
      const widthRight = this.width(face);
      const sound = 0.5 * (
        Math.sqrt(this.config.gamma * left.pressure / left.rho) +
        Math.sqrt(this.config.gamma * right.pressure / right.rho)
      );
      const regularization = this.config.regularization * sound * (widthRight - widthLeft) / Math.max(widthRight + widthLeft, 1e-12);
      velocity[face] = 0.5 * (left.velocity + right.velocity) + regularization;
    }
    if (this.config.boundary === 'periodic') {
      const left = primitives[n - 1]!;
      const right = primitives[0]!;
      const seamVelocity = 0.5 * (left.velocity + right.velocity);
      velocity[0] = seamVelocity;
      velocity[n] = seamVelocity;
    } else {
      velocity[0] = 0;
      velocity[n] = 0;
    }
    return velocity;
  }

  private selectTimeStep(primitives: Primitive[], faceVelocity: Float64Array): number {
    let dt = this.config.timeStep;
    for (let i = 0; i < this.config.cellCount; i += 1) {
      const state = primitives[i]!;
      const sound = Math.sqrt(this.config.gamma * state.pressure / state.rho);
      const meshCenterVelocity = 0.5 * ((faceVelocity[i] ?? 0) + (faceVelocity[i + 1] ?? 0));
      dt = Math.min(dt, this.config.cfl * this.width(i) / Math.max(sound + Math.abs(state.velocity - meshCenterVelocity), 1e-12));
      const compression = (faceVelocity[i] ?? 0) - (faceVelocity[i + 1] ?? 0);
      if (compression > 0) dt = Math.min(dt, 0.4 * this.width(i) / compression);
    }
    return Math.max(1e-9, Math.min(dt, this.config.endTime - this.time));
  }

  public step(): number {
    if (this.stepCount >= this.config.maxSteps || this.time >= this.config.endTime - 1e-14) return 0;
    const n = this.config.cellCount;
    const primitives = Array.from({ length: n }, (_, i) => this.primitive(i));
    const faceVelocity = this.faceVelocities(primitives);
    const dt = this.selectTimeStep(primitives, faceVelocity);
    if (!(dt > 0)) return 0;
    const fluxes: AleFlux[] = new Array(n + 1);
    if (this.config.boundary === 'periodic') {
      const seam = hllcAleFlux(primitives[n - 1]!, primitives[0]!, this.config.gamma, faceVelocity[0] ?? 0);
      fluxes[0] = seam;
      fluxes[n] = seam;
    } else {
      const leftState = primitives[0]!;
      const rightState = primitives[n - 1]!;
      fluxes[0] = hllcAleFlux(
        { ...leftState, velocity: -leftState.velocity }, leftState, this.config.gamma, 0,
      );
      fluxes[n] = hllcAleFlux(
        rightState, { ...rightState, velocity: -rightState.velocity }, this.config.gamma, 0,
      );
    }
    for (let face = 1; face < n; face += 1) {
      fluxes[face] = hllcAleFlux(primitives[face - 1]!, primitives[face]!, this.config.gamma, faceVelocity[face] ?? 0);
    }
    for (let i = 0; i < n; i += 1) {
      const left = fluxes[i]!;
      const right = fluxes[i + 1]!;
      this.mass[i] = Math.max(1e-14, (this.mass[i] ?? 0) - dt * (right.mass - left.mass));
      this.momentum[i] = (this.momentum[i] ?? 0) - dt * (right.momentum - left.momentum);
      this.energy[i] = Math.max(1e-14, (this.energy[i] ?? 0) - dt * (right.energy - left.energy));
    }
    if (this.config.meshMotion === 'moving') {
      const firstFace = this.config.boundary === 'periodic' ? 0 : 1;
      const lastFace = this.config.boundary === 'periodic' ? n : n - 1;
      for (let face = firstFace; face <= lastFace; face += 1) {
        this.faces[face] = (this.faces[face] ?? 0) + dt * (faceVelocity[face] ?? 0);
      }
    }
    // Positivity repair after volume changes. It is intentionally visible in the
    // documentation because this is a first-order educational ALE scheme.
    for (let i = 0; i < n; i += 1) {
      const width = this.width(i);
      const state = densityToPrimitive({ mass: (this.mass[i] ?? 0) / width, momentum: (this.momentum[i] ?? 0) / width, energy: (this.energy[i] ?? 0) / width }, this.config.gamma);
      const repaired = primitiveToDensity(state, this.config.gamma);
      this.mass[i] = repaired.mass * width;
      this.momentum[i] = repaired.momentum * width;
      this.energy[i] = repaired.energy * width;
    }
    this.time += dt;
    this.stepCount += 1;
    this.lastDt = dt;
    return dt;
  }

  private totals(): { mass: number; momentum: number; energy: number } {
    let mass = 0; let momentum = 0; let energy = 0;
    for (let i = 0; i < this.config.cellCount; i += 1) { mass += this.mass[i] ?? 0; momentum += this.momentum[i] ?? 0; energy += this.energy[i] ?? 0; }
    return { mass, momentum, energy };
  }

  public getFrame(): SimulationFrame {
    const n = this.config.cellCount;
    const positions = new Float32Array(3 * n);
    const velocities = new Float32Array(3 * n);
    const masses = new Float32Array(n);
    const density = new Float32Array(n);
    const pressure = new Float32Array(n);
    const temperature = new Float32Array(n);
    const machNumber = new Float32Array(n);
    const radialVelocity = new Float32Array(n);
    const divergence = new Float32Array(n);
    const internalEnergy = new Float32Array(n);
    const cellWidths = new Float32Array(n);
    const primitive = Array.from({ length: n }, (_, i) => this.primitive(i));
    const domainCenter = 0.5 * ((this.faces[0] ?? 0) + (this.faces[n] ?? 0));
    for (let i = 0; i < n; i += 1) {
      const state = primitive[i]!;
      const width = this.width(i);
      positions[3 * i] = 0.5 * ((this.faces[i] ?? 0) + (this.faces[i + 1] ?? 0)) - domainCenter;
      positions[3 * i + 1] = 0;
      velocities[3 * i] = state.velocity;
      masses[i] = this.mass[i] ?? 0;
      density[i] = state.rho;
      pressure[i] = state.pressure;
      temperature[i] = state.pressure / state.rho;
      const sound = Math.sqrt(this.config.gamma * state.pressure / state.rho);
      machNumber[i] = Math.abs(state.velocity) / Math.max(sound, 1e-12);
      radialVelocity[i] = state.velocity;
      const leftVelocity = primitive[Math.max(0, i - 1)]?.velocity ?? state.velocity;
      const rightVelocity = primitive[Math.min(n - 1, i + 1)]?.velocity ?? state.velocity;
      const span = (this.faces[Math.min(n, i + 2)] ?? this.faces[i + 1] ?? 0) - (this.faces[Math.max(0, i - 1)] ?? this.faces[i] ?? 0);
      divergence[i] = (rightVelocity - leftVelocity) / Math.max(span, 1e-12);
      internalEnergy[i] = state.pressure / ((this.config.gamma - 1) * state.rho);
      cellWidths[i] = width;
    }
    return {
      positions, velocities, masses, density, pressure, temperature, machNumber, radialVelocity, divergence,
      internalEnergy, particleTypes: this.particleTypes.slice(), cellWidths, annotations: [], count: n, dimension: 2,
      boxSize: this.config.boxSize,
      metadata: {
        positionLabel: 'cell center', positionUnit: 'code length',
        scalarLabels: {
          speed: '流速 |u|', radialVelocity: '符号付き流速 u', mass: 'cell mass', density: '密度 ρ',
          pressure: '圧力 P', temperature: '温度proxy P/ρ', mach: 'Mach数 |u|/cₛ', divergence: '速度勾配 ∂u/∂x',
          internalEnergy: '比内部エネルギー', type: '初期領域label',
        },
        scalarUnits: {
          speed: 'code velocity', radialVelocity: 'code velocity', mass: 'code mass', density: 'code density',
          pressure: 'code pressure', temperature: 'dimensionless', mach: 'dimensionless', divergence: '1/code time',
          internalEnergy: 'code energy/mass', type: 'categorical',
        },
        logarithmicChannels: ['mass', 'density', 'pressure', 'temperature', 'internalEnergy'],
        divergingChannels: ['radialVelocity', 'divergence'],
        availableChannels: ['speed', 'radialVelocity', 'mass', 'density', 'pressure', 'temperature', 'mach', 'divergence', 'internalEnergy', 'type'],
        particleTypeLabels: this.config.scenario === 'sod-shock' ? ['初期左状態', '初期右状態'] : this.config.scenario === 'advected-contact' ? ['初期低密度側', '初期高密度側'] : ['周囲', '初期高圧領域'],
        particleRepresentation: '各帯は1次元有限体積cellです。点粒子ではなく、幅を持つcontrol volumeとして保存量を保持します。',
        densityInterpretation: 'cell massを現在のcell幅で割ったcell平均密度です。', renderPrimitive: 'cells-1d',
      },
    };
  }

  private scenarioMetrics(frame: SimulationFrame): ScenarioMetric[] {
    const widths = Array.from(frame.cellWidths);
    const minWidth = Math.min(...widths);
    const maxWidth = Math.max(...widths);
    const metrics: ScenarioMetric[] = [
      { label: 'mesh幅 max/min', value: (maxWidth / Math.max(minWidth, 1e-12)).toFixed(3), interpretation: 'moving meshの歪みの指標です。1に近いほど等間隔です。' },
    ];
    if (this.config.scenario === 'advected-contact') {
      let mixedWidth = 0;
      for (let i = 0; i < frame.count; i += 1) {
        const rho = frame.density[i] ?? 0;
        if (rho > 1.1 && rho < 1.9) mixedWidth += frame.cellWidths[i] ?? 0;
      }
      metrics.push({ label: '接触面の数値幅', value: mixedWidth.toFixed(5), interpretation: '小さいほど接触不連続が拡散していません。fixed/movingを比較してください。' });
    }
    if (this.config.scenario !== 'advected-contact') {
      let shockX = 0;
      let maxGradient = 0;
      for (let i = 1; i < frame.count; i += 1) {
        const gradient = Math.abs((frame.density[i] ?? 0) - (frame.density[i - 1] ?? 0));
        if (gradient > maxGradient) { maxGradient = gradient; shockX = frame.positions[3 * i] ?? 0; }
      }
      metrics.push({ label: '最大密度勾配位置', value: shockX.toFixed(5), interpretation: 'shockまたはcontact位置の簡易proxyです。' });
    }
    return metrics;
  }

  public getDiagnostics(computeMilliseconds = 0): DiagnosticsSnapshot {
    const totals = this.totals();
    const frame = this.getFrame();
    let kinetic = 0; let internal = 0; let maxDensity = 0; let minDensity = Number.POSITIVE_INFINITY; let maxMach = 0;
    for (let i = 0; i < frame.count; i += 1) {
      const mass = frame.masses[i] ?? 0; const velocity = frame.velocities[3 * i] ?? 0;
      kinetic += 0.5 * mass * velocity ** 2;
      internal += mass * (frame.internalEnergy[i] ?? 0);
      maxDensity = Math.max(maxDensity, frame.density[i] ?? 0);
      minDensity = Math.min(minDensity, frame.density[i] ?? Infinity);
      maxMach = Math.max(maxMach, frame.machNumber[i] ?? 0);
    }
    return {
      engine: 'mesh', step: this.stepCount, time: this.time, timeLabel: `t=${this.time.toFixed(5)}`,
      dtUsed: this.lastDt, particleCount: this.config.cellCount, computeMilliseconds,
      kineticEnergy: kinetic, potentialEnergy: 0, internalEnergy: internal, totalEnergy: totals.energy,
      relativeEnergyError: (totals.energy - this.initialEnergy) / Math.max(Math.abs(this.initialEnergy), 1e-12),
      totalMass: totals.mass, relativeMassError: (totals.mass - this.initialMass) / Math.max(Math.abs(this.initialMass), 1e-12),
      centerOfMassDrift: Number.NaN, momentumMagnitude: Math.abs(totals.momentum), angularMomentumMagnitude: Number.NaN,
      virialRatio: Number.NaN, maximumAcceleration: Number.NaN, maximumDensity: maxDensity,
      minimumDensity: Number.isFinite(minDensity) ? minDensity : Number.NaN, densityContrastRms: Number.NaN,
      averageNeighbors: Number.NaN, maximumMachNumber: maxMach, smoothingLength: Number.NaN,
      scaleFactor: null, redshift: null,
      terminationDescription: `t=${this.config.endTime.toFixed(4)}、または${this.config.maxSteps.toLocaleString()} step。境界到達をeventとして自動停止しません。`,
      scenarioStatus: `${this.config.meshMotion === 'moving' ? 'Moving' : 'Fixed'} mesh · ${this.config.cellCount} cells · 進行率=${Math.min(100, 100 * this.time / this.config.endTime).toFixed(1)}%。`,
      scenarioMetrics: this.scenarioMetrics(frame),
      note: '1D first-order HLLC ALE finite-volume solver。moving face flux F−wUと変化するcell volumeを用います。periodic contact testでは領域全体もbulk flowに追随します。2D Voronoi moving meshや高次再構成ではありません。',
    };
  }

  public getRuntimeInfo() { return { activeComputeWorkers: 1, executionMode: 'single Worker 1D ALE finite-volume', fallbackReason: null }; }
  public dispose(): void { /* no external resources */ }
}
