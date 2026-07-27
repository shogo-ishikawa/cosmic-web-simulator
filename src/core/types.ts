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
export type GravitySolver = 'direct' | 'barnes-hut';
export type GravitationalRegime = 'collisionless' | 'collisional';
export type ContactModel = 'none' | 'merge';
export type CosmologyPresetKey = 'planck18' | 'wmap7' | 'open-toy' | 'closed-toy' | 'wdm-2kev';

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
  stepsPerFrame: number;
  maxSteps: number;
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
  regime: GravitationalRegime;
  contactModel: ContactModel;
  collisionRadius: number;
  targetVirialRatio: number;
  initialRedshift: number;
  finalRedshift: number;
  initialPerturbationAmplitude: number;
  cosmologyModeCount: number;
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

export interface VisualizationConfig {
  viewMode: ViewMode;
  colorChannel: ColorChannel;
  pointSize: number;
  showBox: boolean;
  showAxes: boolean;
  backgroundTrail: number;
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
  momentumMagnitude: number;
  angularMomentumMagnitude: number;
  virialRatio: number;
  maximumAcceleration: number;
  maximumDensity: number;
  averageNeighbors: number;
  maximumMachNumber: number;
  scaleFactor: number | null;
  redshift: number | null;
  note: string;
}

export interface WorkerInitMessage {
  type: 'init';
  config: SimulationConfig;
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
}

export type WorkerRequest = WorkerInitMessage | WorkerStepMessage | WorkerResetMessage | WorkerUpdateConfigMessage;

export interface WorkerFrameMessage {
  type: 'frame';
  frame: SimulationFrame;
  diagnostics: DiagnosticsSnapshot;
  config: SimulationConfig;
}

export interface WorkerErrorMessage {
  type: 'error';
  message: string;
  stack?: string;
}

export type WorkerResponse = WorkerFrameMessage | WorkerErrorMessage;

export interface SimulationEngine {
  readonly config: SimulationConfig;
  initialize(): void;
  step(): number;
  getFrame(): SimulationFrame;
  getDiagnostics(computeMilliseconds?: number): DiagnosticsSnapshot;
}
