import { getCosmologyPreset } from './cosmology.js';
import type {
  Dimension,
  EngineKind,
  MeshConfig,
  MeshScenario,
  NBodyConfig,
  NBodyScenario,
  PmGridPolicy,
  SimulationConfig,
  SphConfig,
  SphScenario,
  VisualizationConfig,
} from './types.js';

export const N_BODY_SCENARIOS: Array<{ key: NBodyScenario; name: string; description: string }> = [
  { key: 'two-body', name: '二体Kepler軌道', description: 'Newton重力、軌道周期、積分法によるエネルギー誤差を比較します。' },
  { key: 'gravity-assist', name: '重力スイングバイ', description: '恒星・惑星・探査機の三体系で、惑星基準系と恒星基準系の速度変化を観察します。' },
  { key: 'figure-eight', name: '三体8の字軌道', description: '等質量三体の周期解と初期値感度を追跡します。' },
  { key: 'cold-collapse', name: 'Cold collapse', description: '運動エネルギーの小さい一様粒子雲が収縮・violent relaxationする過程です。' },
  { key: 'plummer', name: 'Plummer星団', description: '自己重力系のvirial平衡、softening、二体緩和を比較します。' },
  { key: 'disk-galaxy', name: '回転円盤銀河', description: '回転支持された薄い円盤と非軸対称構造を観察します。' },
  { key: 'galaxy-encounter', name: '銀河衝突', description: '二つの円盤銀河の近点通過、潮汐尾、collisionless相互作用を可視化します。' },
  { key: 'planetesimal-ring', name: '微惑星リング', description: '中心星周りの近接遭遇と完全非弾性合体による成長を扱います。' },
  { key: 'cosmology', name: '宇宙論的重力多体系計算', description: 'Gaussian random fieldと1LPT初期条件から、周期境界のParticle–Mesh法でcosmic web形成を追跡します。' },
];

export const MIN_COSMOLOGY_PARTICLES_PER_AXIS = 8;
export const MAX_COSMOLOGY_PARTICLES_PER_AXIS = 2048;
export const MAX_COSMOLOGY_PM_GRID_SIZE = 2048;

export const SPH_SCENARIOS: Array<{ key: SphScenario; name: string; description: string }> = [
  { key: 'sod-shock', name: 'Sod shock tube', description: '衝撃波、接触不連続、希薄波を圧縮性SPHで追跡します。' },
  { key: 'kelvin-helmholtz', name: 'Kelvin–Helmholtz', description: '速度剪断層に成長する渦と、標準SPHの界面混合の難しさを観察します。' },
  { key: 'rayleigh-taylor', name: 'Rayleigh–Taylor', description: '重い流体を軽い流体の上に置き、重力下でfinger構造が成長する様子を見ます。' },
  { key: 'blast-wave', name: 'Sedov型blast wave', description: '局所的な熱エネルギー注入から衝撃波が膨張する検証問題です。' },
  { key: 'cloud-crushing', name: 'Cloud crushing', description: '高速風中の高密度雲が圧縮・剥離・混合される天体流体問題です。' },
  { key: 'stable-cloud', name: '圧力支持ガス雲', description: '熱圧力が重力を支え、雲が振動しながら大崩壊を避ける例です。' },
  { key: 'jeans-collapse', name: 'Jeans不安定ガス雲', description: '低いvirial parameterのガス雲が自由落下時間程度で中心収縮します。' },
  { key: 'rotating-cloud', name: '回転分子雲コア', description: '自己重力収縮と角運動量により扁平化するガス雲です。' },
  { key: 'keplerian-disk', name: 'Keplerianガス円盤', description: '中心点質量周りの差動回転、軌道周期、数値粘性を調べます。' },
  { key: 'self-gravitating-disk', name: '自己重力ガス円盤', description: '中心質量、ガス自己重力、冷却の競合と渦状構造を観察します。' },
  { key: 'supernova-remnant', name: '超新星残骸', description: 'progenitor/remnant toy modelと結び付け、ejectaと星間媒質の衝撃波膨張を追跡します。' },
  { key: 'dam-break', name: 'ダム崩壊（液体SPH）', description: 'Tait状態方程式を用いた弱圧縮性液体の定性的な自由表面デモです。' },
];

export const MESH_SCENARIOS: Array<{ key: MeshScenario; name: string; description: string }> = [
  { key: 'sod-shock', name: 'Sod shock tube', description: '固定meshとmoving meshの一次精度HLLC有限体積解を比較します。' },
  { key: 'advected-contact', name: '移流する接触不連続', description: '一様なbulk velocityを持つ接触面で、mesh motionによる移流誤差の差を見ます。' },
  { key: 'blast-wave', name: '1D blast wave', description: '強い圧力差を保存則に基づくALE finite-volume法で追跡します。' },
];

export function defaultVisualizationConfig(): VisualizationConfig {
  return {
    viewMode: 'perspective',
    displayMode: 'particles',
    colorChannel: 'speed',
    pointSize: 2.8,
    showBox: true,
    showAxes: true,
    showVelocityVectors: false,
    vectorScale: 1,
    densityResolution: 128,
    backgroundTrail: 0,
    renderParticleLimit: 40000,
  };
}

export function sanitizeVisualizationConfig(
  candidate: Partial<VisualizationConfig>,
  fallback: VisualizationConfig = defaultVisualizationConfig(),
): VisualizationConfig {
  const viewModes: VisualizationConfig['viewMode'][] = ['perspective', 'orthographic', 'xy', 'xz', 'yz'];
  const displayModes: VisualizationConfig['displayMode'][] = ['particles', 'density', 'hybrid', 'cells'];
  const colorChannels: VisualizationConfig['colorChannel'][] = [
    'speed', 'radialVelocity', 'mass', 'density', 'pressure', 'temperature', 'mach', 'divergence', 'internalEnergy', 'type',
  ];
  const pointSize = Number.isFinite(candidate.pointSize) ? Number(candidate.pointSize) : fallback.pointSize;
  const backgroundTrail = Number.isFinite(candidate.backgroundTrail) ? Number(candidate.backgroundTrail) : fallback.backgroundTrail;
  const renderParticleLimit = Number.isFinite(candidate.renderParticleLimit) ? Number(candidate.renderParticleLimit) : fallback.renderParticleLimit;
  const vectorScale = Number.isFinite(candidate.vectorScale) ? Number(candidate.vectorScale) : fallback.vectorScale;
  const densityResolution = Number.isFinite(candidate.densityResolution) ? Number(candidate.densityResolution) : fallback.densityResolution;
  return {
    viewMode: viewModes.includes(candidate.viewMode as VisualizationConfig['viewMode']) ? candidate.viewMode as VisualizationConfig['viewMode'] : fallback.viewMode,
    displayMode: displayModes.includes(candidate.displayMode as VisualizationConfig['displayMode']) ? candidate.displayMode as VisualizationConfig['displayMode'] : fallback.displayMode,
    colorChannel: colorChannels.includes(candidate.colorChannel as VisualizationConfig['colorChannel']) ? candidate.colorChannel as VisualizationConfig['colorChannel'] : fallback.colorChannel,
    pointSize: Math.max(0.7, Math.min(9, pointSize)),
    showBox: typeof candidate.showBox === 'boolean' ? candidate.showBox : fallback.showBox,
    showAxes: typeof candidate.showAxes === 'boolean' ? candidate.showAxes : fallback.showAxes,
    showVelocityVectors: typeof candidate.showVelocityVectors === 'boolean' ? candidate.showVelocityVectors : fallback.showVelocityVectors,
    vectorScale: Math.max(0.05, Math.min(20, vectorScale)),
    densityResolution: Math.max(32, Math.min(256, Math.round(densityResolution / 16) * 16)),
    backgroundTrail: Math.max(0, Math.min(0.93, backgroundTrail)),
    renderParticleLimit: Math.max(500, Math.min(250000, Math.round(renderParticleLimit))),
  };
}

export function getDefaultNBodyConfig(scenario: NBodyScenario = 'plummer', dimension: Dimension = 3): NBodyConfig {
  const common: NBodyConfig = {
    engine: 'nbody', scenario, dimension, particleCount: 512, boxSize: 10, timeStep: 0.004, seed: 42,
    boundary: 'open', computeWorkers: 0, stepsPerFrame: 2, maxSteps: 200000, endTime: 20,
    gravityLaw: 'newton-3d', solver: 'barnes-hut', integrator: 'leapfrog-kdk', gravityConstant: 1,
    softening: 0.04, adaptiveTimeStep: false, timeStepEta: 0.025, openingAngle: 0.65,
    pmGridSize: dimension === 3 ? 32 : 128, pmGridMode: 'manual', pmGridPolicy: 'balanced',
    regime: 'collisionless', contactModel: 'none', collisionRadius: 0.015, targetVirialRatio: 1,
    cosmologyParticlesPerAxis: 32, powerSpectrumAmplitudeScale: 1, ringOrbitCount: 20,
    initialRedshift: 49, finalRedshift: 0, cosmology: getCosmologyPreset('planck18').parameters,
  };
  switch (scenario) {
    case 'two-body': return { ...common, particleCount: 2, boxSize: 4, timeStep: 0.002, softening: 0.002, solver: 'direct', adaptiveTimeStep: true, regime: 'collisional', endTime: 2 * Math.PI };
    case 'gravity-assist': return { ...common, particleCount: 3, boxSize: 12, timeStep: 0.001, softening: 0.004, solver: 'direct', adaptiveTimeStep: true, regime: 'collisional', endTime: 9 };
    case 'figure-eight': return { ...common, particleCount: 3, boxSize: 5, timeStep: 0.001, softening: 0.001, solver: 'direct', adaptiveTimeStep: true, regime: 'collisional', endTime: 6.5 };
    case 'cold-collapse': return { ...common, particleCount: 1200, boxSize: 10, timeStep: 0.0025, softening: 0.035, targetVirialRatio: 0.08, endTime: 8 };
    case 'plummer': return common;
    case 'disk-galaxy': return { ...common, particleCount: 1200, boxSize: 12, timeStep: 0.003, softening: 0.035, endTime: 25 };
    case 'galaxy-encounter': return { ...common, particleCount: 1600, boxSize: 24, timeStep: 0.008, stepsPerFrame: 8, softening: 0.055, endTime: 14 };
    case 'planetesimal-ring': return { ...common, particleCount: 600, boxSize: 6, timeStep: 0.003, stepsPerFrame: 8, softening: 0.003, solver: 'direct', adaptiveTimeStep: true, regime: 'collisional', contactModel: 'merge', collisionRadius: 0.012, ringOrbitCount: 2, endTime: 4 * Math.PI };
    case 'cosmology': return { ...common, dimension: 3, cosmologyParticlesPerAxis: 32, particleCount: 32 ** 3, boxSize: 50, timeStep: 0.005, boundary: 'periodic', gravityLaw: 'newton-3d', solver: 'particle-mesh', pmGridMode: 'auto', pmGridPolicy: 'balanced', pmGridSize: 32, softening: 0.8, regime: 'collisionless', initialRedshift: 49, finalRedshift: 0, powerSpectrumAmplitudeScale: 1, stepsPerFrame: 2, endTime: 1 };
  }
}

function sphCommon(scenario: SphScenario, dimension: Dimension): SphConfig {
  return {
    engine: 'sph', scenario, dimension, particleCount: dimension === 3 ? 729 : 1600, boxSize: 2,
    timeStep: 0.001, seed: 42, boundary: 'reflecting', computeWorkers: 0, stepsPerFrame: 1,
    maxSteps: 200000, endTime: 2, gamma: 5 / 3, equationOfState: 'ideal-gas', smoothingLength: 0,
    adaptiveSmoothing: false, targetNeighbors: dimension === 3 ? 58 : 32, cfl: 0.25,
    viscosityAlpha: 1, viscosityBeta: 2, selfGravity: false, gravityConstant: 1, gravitySoftening: 0.02,
    minimumInternalEnergy: 1e-5, externalGravity: 0, centralPointMass: 0, coolingTime: 0,
    cloudVirialParameter: 1, cloudRotationFraction: 0, diskQTarget: 1.5,
    liquidRestDensity: 1, liquidSoundSpeed: 12, liquidGamma: 7,
    progenitorMassSolar: 15, explosionEnergyBethe: 1, ambientNumberDensity: 1,
    remnantPrescription: 'illustrative-islands',
  };
}

export function getDefaultSphConfig(scenario: SphScenario = 'sod-shock', dimension: Dimension = 2): SphConfig {
  const common = sphCommon(scenario, dimension);
  switch (scenario) {
    case 'sod-shock': return common;
    case 'kelvin-helmholtz': return { ...common, particleCount: dimension === 3 ? 1000 : 2500, boundary: 'periodic', timeStep: 0.0008, endTime: 3 };
    case 'rayleigh-taylor': return { ...common, particleCount: dimension === 3 ? 1000 : 2600, boundary: 'reflecting', externalGravity: 0.6, timeStep: 0.0007, endTime: 3 };
    case 'blast-wave': return { ...common, particleCount: dimension === 3 ? 1000 : 2400, boundary: 'open', boxSize: 2.4, timeStep: 0.00045, endTime: 0.7 };
    case 'cloud-crushing': return { ...common, particleCount: dimension === 3 ? 1200 : 3000, boundary: 'open', boxSize: 4, timeStep: 0.0006, endTime: 2.5 };
    case 'stable-cloud': return { ...sphCommon(scenario, 3), particleCount: 1400, boundary: 'open', boxSize: 4, timeStep: 0.0008, selfGravity: true, adaptiveSmoothing: true, cloudVirialParameter: 2, endTime: 3.5 };
    case 'jeans-collapse': return { ...sphCommon(scenario, 3), particleCount: 1600, boundary: 'open', boxSize: 4, timeStep: 0.00055, selfGravity: true, adaptiveSmoothing: true, cloudVirialParameter: 0.35, endTime: 2.2 };
    case 'rotating-cloud': return { ...sphCommon(scenario, 3), particleCount: 1800, boundary: 'open', boxSize: 4, timeStep: 0.0005, selfGravity: true, adaptiveSmoothing: true, cloudVirialParameter: 0.45, cloudRotationFraction: 0.18, endTime: 2.4 };
    case 'keplerian-disk': return { ...common, particleCount: dimension === 3 ? 1400 : 2200, boundary: 'open', boxSize: 6, timeStep: 0.00055, centralPointMass: 1, endTime: 12.6 };
    case 'self-gravitating-disk': return { ...common, particleCount: dimension === 3 ? 1600 : 2400, boundary: 'open', boxSize: 6, timeStep: 0.00045, selfGravity: true, centralPointMass: 1, coolingTime: 8, diskQTarget: 1.15, endTime: 10 };
    case 'supernova-remnant': return { ...common, particleCount: dimension === 3 ? 1400 : 3000, boundary: 'open', boxSize: 3, timeStep: 0.00025, endTime: 0.9, progenitorMassSolar: 15, explosionEnergyBethe: 1, ambientNumberDensity: 1 };
    case 'dam-break': return { ...sphCommon(scenario, 2), particleCount: 2200, boxSize: 4, timeStep: 0.00035, boundary: 'reflecting', equationOfState: 'tait-liquid', gamma: 7, externalGravity: 1, adaptiveSmoothing: false, endTime: 4 };
  }
}

export function getDefaultMeshConfig(scenario: MeshScenario = 'advected-contact'): MeshConfig {
  return {
    engine: 'mesh', scenario, dimension: 2, particleCount: 256, cellCount: 256, boxSize: 1,
    timeStep: 0.001, seed: 42, boundary: scenario === 'advected-contact' ? 'periodic' : 'reflecting',
    computeWorkers: 1, stepsPerFrame: 2, maxSteps: 200000, endTime: scenario === 'sod-shock' ? 0.2 : scenario === 'blast-wave' ? 0.08 : 0.5,
    meshMotion: 'moving', gamma: 1.4, cfl: 0.35, regularization: 0.08,
  };
}

export function getDefaultConfig(engine: EngineKind, scenario?: string, dimension?: Dimension): SimulationConfig {
  if (engine === 'nbody') return getDefaultNBodyConfig((scenario as NBodyScenario | undefined) ?? 'plummer', dimension ?? 3);
  if (engine === 'sph') return getDefaultSphConfig((scenario as SphScenario | undefined) ?? 'sod-shock', dimension ?? 2);
  return getDefaultMeshConfig((scenario as MeshScenario | undefined) ?? 'advected-contact');
}

export function cloneConfig<T extends SimulationConfig>(config: T): T { return structuredClone(config); }

function powerOfTwoFloor(value: number): number { return 2 ** Math.floor(Math.log2(Math.max(1, value))); }
function powerOfTwoCeil(value: number): number { return 2 ** Math.ceil(Math.log2(Math.max(1, value))); }

export function automaticPmGridSize(particlesPerAxis: number, policy: PmGridPolicy = 'balanced'): number {
  const n = Math.max(MIN_COSMOLOGY_PARTICLES_PER_AXIS, Math.min(MAX_COSMOLOGY_PARTICLES_PER_AXIS, Math.round(particlesPerAxis)));
  const lower = Math.max(MIN_COSMOLOGY_PARTICLES_PER_AXIS, powerOfTwoFloor(n));
  const upper = Math.min(MAX_COSMOLOGY_PM_GRID_SIZE, powerOfTwoCeil(n));
  if (policy === 'speed') return lower;
  if (policy === 'resolution') return upper;
  return Math.abs(n - lower) <= Math.abs(upper - n) ? lower : upper;
}

export function sanitizeConfig(config: SimulationConfig): SimulationConfig {
  const cloned = cloneConfig(config);
  cloned.boxSize = Math.max(1e-3, Number.isFinite(cloned.boxSize) ? cloned.boxSize : 1);
  cloned.timeStep = Math.max(1e-8, Number.isFinite(cloned.timeStep) ? cloned.timeStep : 1e-3);
  cloned.computeWorkers = Math.max(0, Math.min(16, Math.round(Number.isFinite(cloned.computeWorkers) ? cloned.computeWorkers : 0)));
  cloned.stepsPerFrame = Math.max(1, Math.min(100, Math.round(cloned.stepsPerFrame)));
  cloned.maxSteps = Math.max(1, Math.round(cloned.maxSteps));
  cloned.endTime = Math.max(1e-6, Number.isFinite(cloned.endTime) ? cloned.endTime : 1);
  cloned.seed = Math.round(cloned.seed);

  if (cloned.engine === 'nbody') {
    cloned.integrator = cloned.integrator === 'euler' ? 'euler' : 'leapfrog-kdk';
    cloned.softening = Math.max(0, cloned.softening);
    cloned.adaptiveTimeStep = Boolean(cloned.adaptiveTimeStep);
    cloned.timeStepEta = Math.max(1e-4, Math.min(1, Number.isFinite(cloned.timeStepEta) ? cloned.timeStepEta : 0.025));
    cloned.openingAngle = Math.max(0.1, Math.min(2, cloned.openingAngle));
    cloned.pmGridMode = cloned.pmGridMode === 'auto' ? 'auto' : 'manual';
    cloned.pmGridPolicy = ['speed', 'balanced', 'resolution'].includes(cloned.pmGridPolicy) ? cloned.pmGridPolicy : 'balanced';
    cloned.cosmologyParticlesPerAxis = Math.max(MIN_COSMOLOGY_PARTICLES_PER_AXIS, Math.min(MAX_COSMOLOGY_PARTICLES_PER_AXIS, Math.round(Number.isFinite(cloned.cosmologyParticlesPerAxis) ? cloned.cosmologyParticlesPerAxis : Math.cbrt(cloned.particleCount))));
    cloned.powerSpectrumAmplitudeScale = Math.max(0.05, Math.min(5, Number.isFinite(cloned.powerSpectrumAmplitudeScale) ? cloned.powerSpectrumAmplitudeScale : 1));
    cloned.ringOrbitCount = Math.max(0.1, Math.min(1000, Number.isFinite(cloned.ringOrbitCount) ? cloned.ringOrbitCount : 2));
    cloned.particleCount = Math.max(2, Math.min(cloned.scenario === 'cosmology' ? MAX_COSMOLOGY_PARTICLES_PER_AXIS ** 3 : 200000, Math.round(cloned.particleCount)));
    if (cloned.scenario === 'cosmology') cloned.dimension = 3;
    const maximumPmGrid = cloned.scenario === 'cosmology' ? MAX_COSMOLOGY_PM_GRID_SIZE : cloned.dimension === 3 ? 128 : 256;
    const requestedPmGrid = Math.max(8, Math.min(maximumPmGrid, Math.round(cloned.pmGridSize || 32)));
    cloned.pmGridSize = Math.max(8, Math.min(maximumPmGrid, 2 ** Math.round(Math.log2(requestedPmGrid))));
    if (cloned.scenario === 'cosmology') {
      cloned.particleCount = cloned.cosmologyParticlesPerAxis ** 3;
      cloned.boundary = 'periodic'; cloned.gravityLaw = 'newton-3d'; cloned.solver = 'particle-mesh';
      cloned.regime = 'collisionless'; cloned.contactModel = 'none'; cloned.integrator = 'leapfrog-kdk';
      if (cloned.pmGridMode === 'auto') cloned.pmGridSize = automaticPmGridSize(cloned.cosmologyParticlesPerAxis, cloned.pmGridPolicy);
    }
    if (cloned.scenario === 'planetesimal-ring') {
      const referencePeriod = 2 * Math.PI / Math.sqrt(Math.max(cloned.gravityConstant, 1e-12));
      cloned.endTime = cloned.ringOrbitCount * referencePeriod;
    }
    cloned.collisionRadius = Math.max(0, cloned.collisionRadius);
    cloned.initialRedshift = Math.max(cloned.finalRedshift + 1e-6, cloned.initialRedshift);
    cloned.finalRedshift = Math.max(-0.99, cloned.finalRedshift);
    if (cloned.dimension === 3 && cloned.gravityLaw === 'poisson-2d-log') cloned.gravityLaw = 'newton-3d';
    if (cloned.regime === 'collisional') cloned.solver = 'direct';
    if (cloned.solver === 'barnes-hut' && cloned.boundary !== 'open') cloned.solver = 'direct';
    const pmCompatible = cloned.boundary === 'periodic' && ((cloned.dimension === 3 && cloned.gravityLaw === 'newton-3d') || (cloned.dimension === 2 && cloned.gravityLaw === 'poisson-2d-log'));
    if (cloned.solver === 'particle-mesh' && !pmCompatible) cloned.solver = 'direct';
  } else if (cloned.engine === 'sph') {
    cloned.particleCount = Math.max(64, Math.min(60000, Math.round(cloned.particleCount)));
    cloned.gamma = Math.max(1.01, cloned.gamma);
    cloned.equationOfState = cloned.equationOfState === 'tait-liquid' ? 'tait-liquid' : 'ideal-gas';
    cloned.smoothingLength = Math.max(0, cloned.smoothingLength);
    cloned.adaptiveSmoothing = Boolean(cloned.adaptiveSmoothing);
    cloned.targetNeighbors = Math.max(8, Math.min(160, Math.round(cloned.targetNeighbors)));
    cloned.cfl = Math.max(0.01, Math.min(0.8, cloned.cfl));
    cloned.viscosityAlpha = Math.max(0, cloned.viscosityAlpha);
    cloned.viscosityBeta = Math.max(0, cloned.viscosityBeta);
    cloned.gravitySoftening = Math.max(0, cloned.gravitySoftening);
    cloned.minimumInternalEnergy = Math.max(1e-12, cloned.minimumInternalEnergy);
    cloned.externalGravity = Math.max(0, Number.isFinite(cloned.externalGravity) ? cloned.externalGravity : 0);
    cloned.centralPointMass = Math.max(0, Number.isFinite(cloned.centralPointMass) ? cloned.centralPointMass : 0);
    cloned.coolingTime = Math.max(0, Number.isFinite(cloned.coolingTime) ? cloned.coolingTime : 0);
    cloned.cloudVirialParameter = Math.max(0.02, Math.min(5, cloned.cloudVirialParameter));
    cloned.cloudRotationFraction = Math.max(0, Math.min(0.8, cloned.cloudRotationFraction));
    cloned.diskQTarget = Math.max(0.3, Math.min(5, cloned.diskQTarget));
    cloned.liquidRestDensity = Math.max(1e-6, cloned.liquidRestDensity);
    cloned.liquidSoundSpeed = Math.max(0.1, cloned.liquidSoundSpeed);
    cloned.liquidGamma = Math.max(1.1, cloned.liquidGamma);
    cloned.progenitorMassSolar = Math.max(8, Math.min(60, cloned.progenitorMassSolar));
    cloned.explosionEnergyBethe = Math.max(0.05, Math.min(5, cloned.explosionEnergyBethe));
    cloned.ambientNumberDensity = Math.max(0.001, Math.min(1000, cloned.ambientNumberDensity));
    cloned.remnantPrescription = cloned.remnantPrescription === 'rapid-fallback-toy' ? 'rapid-fallback-toy' : 'illustrative-islands';
    if (cloned.scenario === 'dam-break') { cloned.dimension = 2; cloned.equationOfState = 'tait-liquid'; cloned.boundary = 'reflecting'; }
    if (['stable-cloud', 'jeans-collapse', 'rotating-cloud'].includes(cloned.scenario)) { cloned.dimension = 3; cloned.selfGravity = true; cloned.boundary = 'open'; }
  } else {
    cloned.dimension = 2;
    cloned.cellCount = Math.max(32, Math.min(2048, Math.round(cloned.cellCount || cloned.particleCount)));
    cloned.particleCount = cloned.cellCount;
    cloned.gamma = Math.max(1.01, cloned.gamma);
    cloned.cfl = Math.max(0.05, Math.min(0.8, cloned.cfl));
    cloned.meshMotion = cloned.meshMotion === 'fixed' ? 'fixed' : 'moving';
    cloned.regularization = Math.max(0, Math.min(0.5, cloned.regularization));
    cloned.computeWorkers = 1;
  }
  return cloned;
}
