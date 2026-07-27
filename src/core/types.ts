export type EngineKind = 'nbody' | 'sph';
export type Dimension = 2 | 3;
export type BoundaryMode = 'open' | 'periodic' | 'reflecting';
export type ViewMode = 'perspective' | 'orthographic' | 'xy' | 'xz' | 'yz';
export type ColorChannel = 'speed' | 'mass' | 'density' | 'internalEnergy' | 'type';

export type NBodyScenario =
  | 'two-body'
  | 'figure-eight'
  | 'plummer'
  | 'disk-galaxy'
  | 'galaxy-encounter'
  | 'planetesimal-ring'
  | 'cosmology';

export type SphScenario =
  | 'sod-shock'
  | 'kelvin-helmholtz'
  | 'blast-wave'
  | 'gas-cloud'
  | 'rotating-disk';

export type GravityLaw = 'newton-3d' | 'poisson-2d-log';
export type GravitySolver = 'direct' | 'barnes-hut' | 'particle-mesh';
export type GravitationalRegime = 'collisionless' | 'collisional';
export type ContactModel = 'none' | 'merge';
export type CosmologyPresetKey = 'planck18' | 'wmap7' | 'open-toy' | 'closed-toy' | 'wdm-2kev';
export type RuntimeMemorySource = 'browser' | 'manual' | 'unknown';
export type ResourceRisk = 'low' | 'moderate' | 'high' | 'blocked';
export type PmGridMode = 'auto' | 'manual';

export interface CosmologyParameters {
  preset: CosmologyPresetKey;
  H0: number;
  omegaM: number;
  omegaB: number;
  omegaLambda: number;
  omegaRadiation: number;
  sigma8: number;
  ns: number;
  w0: number;
  warmDarkMatterMassKeV: number | null;
}

export interface CommonConfig {
  engine: EngineKind;
  dimension: Dimension;
  particleCount: number;
  boxSize: number;
  timeStep: number;
  seed: number;
  boundary: BoundaryMode;
  /** Number of compute workers. Zero selects the browser-aware automatic policy. */
  computeWorkers: number;
  stepsPerFrame: number;
  maxSteps: number;
  /** Physical/code end time for non-cosmological scenarios. maxSteps remains a safety cap. */
  endTime: number;
}

export interface NBodyConfig extends CommonConfig {
  engine: 'nbody';
  scenario: NBodyScenario;
  gravityLaw: GravityLaw;
  solver: GravitySolver;
  gravityConstant: number;
  softening: number;
  adaptiveTimeStep: boolean;
  timeStepEta: number;
  openingAngle: number;
  /** Number of mesh cells per axis for the periodic Particle–Mesh solver. */
  pmGridSize: number;
  /** Automatic mode ties the FFT mesh to the cosmological particle lattice. */
  pmGridMode: PmGridMode;
  regime: GravitationalRegime;
  contactModel: ContactModel;
  collisionRadius: number;
  targetVirialRatio: number;
  /** Number of particles per axis in cosmology mode; total N = nSide^3. */
  cosmologyParticlesPerAxis: number;
  /** Multiplicative factor applied to the preset sigma8 normalization. */
  powerSpectrumAmplitudeScale: number;
  /** End condition for the planetesimal ring, measured at r=1 around M*=1. */
  ringOrbitCount: number;
  initialRedshift: number;
  finalRedshift: number;
  cosmology: CosmologyParameters;
}

export interface SphConfig extends CommonConfig {
  engine: 'sph';
  scenario: SphScenario;
  gamma: number;
  smoothingLength: number;
  cfl: number;
  viscosityAlpha: number;
  viscosityBeta: number;
  selfGravity: boolean;
  gravityConstant: number;
  gravitySoftening: number;
  minimumInternalEnergy: number;
}

export type SimulationConfig = NBodyConfig | SphConfig;

export interface RuntimeConfig {
  requestedComputeWorkers: number;
  systemMemoryGiB: number | null;
  memorySource: RuntimeMemorySource;
  unsafeMemoryOverride: boolean;
}

export interface HardwareProfile {
  logicalProcessors: number;
  browserDeviceMemoryGiB: number | null;
  jsHeapLimitBytes: number | null;
  crossOriginIsolated: boolean;
  preciseMemoryMeasurementAvailable: boolean;
}

export interface ResourceBreakdown {
  simulationStateBytes: number;
  solverWorkspaceBytes: number;
  workerCopiesBytes: number;
  renderFrameBytes: number;
  rendererOverheadBytes: number;
  diagnosticHistoryBytes: number;
  safetyMarginBytes: number;
}

export interface ResourceEstimate {
  peakBytes: number;
  peakGiB: number;
  memoryPercent: number | null;
  heapPercent: number | null;
  availableMemoryGiB: number | null;
  requestedComputeWorkers: number;
  effectiveComputeWorkers: number;
  logicalProcessors: number;
  theoreticalThreadSharePercent: number;
  estimatedInteractionsPerStep: number;
  complexityLabel: string;
  risk: ResourceRisk;
  riskMessage: string;
  breakdown: ResourceBreakdown;
  notes: string[];
}

export interface VisualizationConfig {
  viewMode: ViewMode;
  colorChannel: ColorChannel;
  pointSize: number;
  showBox: boolean;
  showAxes: boolean;
  backgroundTrail: number;
  /** Maximum number of particles drawn; the physical simulation still uses every particle. */
  renderParticleLimit: number;
}

export interface FrameMetadata {
  positionLabel: string;
  positionUnit: string;
  scalarLabels: Record<ColorChannel, string>;
  scalarUnits: Record<ColorChannel, string>;
  logarithmicChannels: ColorChannel[];
  particleTypeLabels: string[];
  particleRepresentation: string;
  densityInterpretation: string;
}

export interface SimulationFrame {
  positions: Float32Array;
  velocities: Float32Array;
  masses: Float32Array;
  density: Float32Array;
  internalEnergy: Float32Array;
  particleTypes: Uint8Array;
  count: number;
  dimension: Dimension;
  boxSize: number;
  metadata: FrameMetadata;
}

export interface DiagnosticsSnapshot {
  engine: EngineKind;
  step: number;
  time: number;
  timeLabel: string;
  dtUsed: number;
  particleCount: number;
  computeMilliseconds: number;
  kineticEnergy: number;
  potentialEnergy: number;
  internalEnergy: number;
  totalEnergy: number;
  relativeEnergyError: number;
  totalMass: number;
  relativeMassError: number;
  centerOfMassDrift: number;
  momentumMagnitude: number;
  angularMomentumMagnitude: number;
  virialRatio: number;
  maximumAcceleration: number;
  maximumDensity: number;
  densityContrastRms: number;
  averageNeighbors: number;
  maximumMachNumber: number;
  scaleFactor: number | null;
  redshift: number | null;
  terminationDescription: string;
  scenarioStatus: string;
  note: string;
}

export interface WorkerRuntimeInfo {
  logicalProcessors: number;
  requestedComputeWorkers: number;
  activeComputeWorkers: number;
  totalWebWorkers: number;
  executionMode: string;
  sharedMemory: boolean;
  fallbackReason: string | null;
}

export interface WorkerInitMessage {
  type: 'init';
  config: SimulationConfig;
  runtime: RuntimeConfig;
}

export interface WorkerStepMessage {
  type: 'step';
  steps: number;
}

export interface WorkerResetMessage {
  type: 'reset';
}

export interface WorkerUpdateConfigMessage {
  type: 'update-config';
  config: SimulationConfig;
  runtime: RuntimeConfig;
}

export interface WorkerDisposeMessage {
  type: 'dispose';
}

export type WorkerRequest =
  | WorkerInitMessage
  | WorkerStepMessage
  | WorkerResetMessage
  | WorkerUpdateConfigMessage
  | WorkerDisposeMessage;

export interface WorkerFrameMessage {
  type: 'frame';
  frame: SimulationFrame;
  diagnostics: DiagnosticsSnapshot;
  config: SimulationConfig;
  runtime: WorkerRuntimeInfo;
}

export interface WorkerErrorMessage {
  type: 'error';
  message: string;
  stack?: string;
}

export type WorkerResponse = WorkerFrameMessage | WorkerErrorMessage;

export interface EngineRuntimeInfo {
  activeComputeWorkers: number;
  executionMode: string;
  fallbackReason: string | null;
}

export interface SimulationEngine {
  readonly config: SimulationConfig;
  initialize(): void | Promise<void>;
  step(): number | Promise<number>;
  getFrame(): SimulationFrame;
  getDiagnostics(computeMilliseconds?: number): DiagnosticsSnapshot;
  getRuntimeInfo(): EngineRuntimeInfo;
  dispose?(): void;
}
