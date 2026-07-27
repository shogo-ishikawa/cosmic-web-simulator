export type EngineKind = 'nbody' | 'sph' | 'mesh';
export type Dimension = 2 | 3;
export type BoundaryMode = 'open' | 'periodic' | 'reflecting';
export type ViewMode = 'perspective' | 'orthographic' | 'xy' | 'xz' | 'yz';
export type DisplayMode = 'particles' | 'density' | 'hybrid' | 'cells';
export type ColorChannel =
  | 'speed'
  | 'radialVelocity'
  | 'mass'
  | 'density'
  | 'pressure'
  | 'temperature'
  | 'mach'
  | 'divergence'
  | 'internalEnergy'
  | 'type';

export type NBodyScenario =
  | 'two-body'
  | 'gravity-assist'
  | 'figure-eight'
  | 'cold-collapse'
  | 'plummer'
  | 'disk-galaxy'
  | 'galaxy-encounter'
  | 'planetesimal-ring'
  | 'cosmology';

export type SphScenario =
  | 'sod-shock'
  | 'kelvin-helmholtz'
  | 'rayleigh-taylor'
  | 'blast-wave'
  | 'cloud-crushing'
  | 'stable-cloud'
  | 'jeans-collapse'
  | 'rotating-cloud'
  | 'keplerian-disk'
  | 'self-gravitating-disk'
  | 'supernova-remnant'
  | 'dam-break';

export type MeshScenario = 'sod-shock' | 'advected-contact' | 'blast-wave';
export type MeshMotion = 'fixed' | 'moving';
export type GravityLaw = 'newton-3d' | 'poisson-2d-log';
export type GravitySolver = 'direct' | 'barnes-hut' | 'particle-mesh';
export type NBodyIntegrator = 'leapfrog-kdk' | 'euler';
export type GravitationalRegime = 'collisionless' | 'collisional';
export type ContactModel = 'none' | 'merge';
export type CosmologyPresetKey = 'planck18' | 'wmap7' | 'open-toy' | 'closed-toy' | 'wdm-2kev';
export type RuntimeMemorySource = 'browser' | 'manual' | 'unknown';
export type ResourceRisk = 'low' | 'moderate' | 'high' | 'blocked';
export type PmGridMode = 'auto' | 'manual';
export type PmGridPolicy = 'speed' | 'balanced' | 'resolution';
export type SphEquationOfState = 'ideal-gas' | 'tait-liquid';
export type CompactRemnantPrescription = 'illustrative-islands' | 'rapid-fallback-toy';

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
  integrator: NBodyIntegrator;
  gravityConstant: number;
  softening: number;
  adaptiveTimeStep: boolean;
  timeStepEta: number;
  openingAngle: number;
  /** Number of mesh cells per axis for the periodic Particle–Mesh solver. */
  pmGridSize: number;
  /** Automatic mode chooses a radix-2 FFT mesh from pmGridPolicy. */
  pmGridMode: PmGridMode;
  pmGridPolicy: PmGridPolicy;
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
  equationOfState: SphEquationOfState;
  smoothingLength: number;
  adaptiveSmoothing: boolean;
  targetNeighbors: number;
  cfl: number;
  viscosityAlpha: number;
  viscosityBeta: number;
  selfGravity: boolean;
  gravityConstant: number;
  gravitySoftening: number;
  minimumInternalEnergy: number;
  /** Uniform acceleration in the negative y direction, used by buoyancy and liquid labs. */
  externalGravity: number;
  /** Central point mass for Keplerian disks and compact remnants. */
  centralPointMass: number;
  /** Exponential cooling time in code units; zero disables cooling. */
  coolingTime: number;
  cloudVirialParameter: number;
  cloudRotationFraction: number;
  diskQTarget: number;
  /** Tait EOS parameters for weakly-compressible liquid demonstrations. */
  liquidRestDensity: number;
  liquidSoundSpeed: number;
  liquidGamma: number;
  /** Supernova-remnant explorer inputs. */
  progenitorMassSolar: number;
  explosionEnergyBethe: number;
  ambientNumberDensity: number;
  remnantPrescription: CompactRemnantPrescription;
}

export interface MeshConfig extends CommonConfig {
  engine: 'mesh';
  scenario: MeshScenario;
  dimension: 2;
  meshMotion: MeshMotion;
  gamma: number;
  cfl: number;
  cellCount: number;
  regularization: number;
}

export type SimulationConfig = NBodyConfig | SphConfig | MeshConfig;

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
  estimatedSteps: number;
  predictedStepMilliseconds: number;
  estimatedRuntimeSeconds: number;
  complexityLabel: string;
  memoryRisk: ResourceRisk;
  cpuRisk: ResourceRisk;
  runtimeRisk: ResourceRisk;
  risk: ResourceRisk;
  /** True when the current typed-array representation cannot address the requested state, regardless of installed RAM. */
  hardLimitExceeded: boolean;
  hardLimitReasons: string[];
  riskMessage: string;
  breakdown: ResourceBreakdown;
  notes: string[];
}

export interface VisualizationConfig {
  viewMode: ViewMode;
  displayMode: DisplayMode;
  colorChannel: ColorChannel;
  pointSize: number;
  showBox: boolean;
  showAxes: boolean;
  showVelocityVectors: boolean;
  vectorScale: number;
  densityResolution: number;
  backgroundTrail: number;
  /** Maximum number of particles drawn; the physical simulation still uses every particle. */
  renderParticleLimit: number;
}

export interface FrameAnnotation {
  x: number;
  y: number;
  z: number;
  label: string;
  kind: 'star' | 'neutron-star' | 'black-hole' | 'sink' | 'marker';
  radius: number;
}

export interface FrameMetadata {
  positionLabel: string;
  positionUnit: string;
  scalarLabels: Record<ColorChannel, string>;
  scalarUnits: Record<ColorChannel, string>;
  logarithmicChannels: ColorChannel[];
  divergingChannels: ColorChannel[];
  availableChannels: ColorChannel[];
  particleTypeLabels: string[];
  particleRepresentation: string;
  densityInterpretation: string;
  renderPrimitive: 'particles' | 'cells-1d';
}

export interface SimulationFrame {
  positions: Float32Array;
  velocities: Float32Array;
  masses: Float32Array;
  density: Float32Array;
  pressure: Float32Array;
  temperature: Float32Array;
  machNumber: Float32Array;
  radialVelocity: Float32Array;
  divergence: Float32Array;
  internalEnergy: Float32Array;
  particleTypes: Uint8Array;
  cellWidths: Float32Array;
  annotations: FrameAnnotation[];
  count: number;
  dimension: Dimension;
  boxSize: number;
  metadata: FrameMetadata;
}

export interface ScenarioMetric {
  label: string;
  value: string;
  interpretation?: string;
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
  minimumDensity: number;
  densityContrastRms: number;
  averageNeighbors: number;
  maximumMachNumber: number;
  smoothingLength: number;
  scaleFactor: number | null;
  redshift: number | null;
  terminationDescription: string;
  scenarioStatus: string;
  scenarioMetrics: ScenarioMetric[];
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
