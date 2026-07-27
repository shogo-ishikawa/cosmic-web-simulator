import { getCosmologyPreset } from './cosmology.js';
import type {
  Dimension,
  EngineKind,
  NBodyConfig,
  NBodyScenario,
  SimulationConfig,
  SphConfig,
  SphScenario,
  VisualizationConfig,
} from './types.js';

export const N_BODY_SCENARIOS: Array<{ key: NBodyScenario; name: string; description: string }> = [
  { key: 'two-body', name: '二体円軌道', description: 'Newton重力と時間積分、エネルギー保存を確認します。' },
  { key: 'figure-eight', name: '三体8の字軌道', description: '有名な三体周期解を追跡します。' },
  { key: 'plummer', name: 'Plummer星団', description: '自己重力系のvirial平衡と二体緩和を比較します。' },
  { key: 'disk-galaxy', name: '回転円盤銀河', description: '回転支持された薄い円盤と重力不安定性を観察します。' },
  { key: 'galaxy-encounter', name: '銀河衝突', description: '二つの円盤銀河の潮汐相互作用を可視化します。' },
  { key: 'planetesimal-ring', name: '微惑星リング', description: '中心星周りの粒子、近接遭遇、合体成長を扱います。' },
  { key: 'cosmology', name: '宇宙論的周期box', description: 'Gaussian random fieldと1LPT初期条件から、周期PM重力で構造形成を追跡します。' },
];

export const SPH_SCENARIOS: Array<{ key: SphScenario; name: string; description: string }> = [
  { key: 'sod-shock', name: 'Sod shock tube', description: '衝撃波、接触不連続、希薄波をSPH粒子で追跡します。' },
  { key: 'kelvin-helmholtz', name: 'Kelvin–Helmholtz', description: '密度と速度の異なる二層流体の不安定性です。' },
  { key: 'blast-wave', name: 'Blast wave', description: '局所的な熱エネルギー注入による爆風を観察します。' },
  { key: 'gas-cloud', name: '自己重力ガス雲', description: '圧力と自己重力の競合、崩壊を調べます。' },
  { key: 'rotating-disk', name: '回転ガス円盤', description: '回転、圧力、自己重力を持つガス円盤です。' },
];

export function defaultVisualizationConfig(): VisualizationConfig {
  return {
    viewMode: 'perspective',
    colorChannel: 'speed',
    pointSize: 2.8,
    showBox: true,
    showAxes: true,
    backgroundTrail: 0,
    renderParticleLimit: 30000,
  };
}

export function sanitizeVisualizationConfig(
  candidate: Partial<VisualizationConfig>,
  fallback: VisualizationConfig = defaultVisualizationConfig(),
): VisualizationConfig {
  const viewModes: VisualizationConfig['viewMode'][] = ['perspective', 'orthographic', 'xy', 'xz', 'yz'];
  const colorChannels: VisualizationConfig['colorChannel'][] = [
    'speed',
    'mass',
    'density',
    'internalEnergy',
    'type',
  ];
  const pointSize = Number.isFinite(candidate.pointSize) ? Number(candidate.pointSize) : fallback.pointSize;
  const backgroundTrail = Number.isFinite(candidate.backgroundTrail)
    ? Number(candidate.backgroundTrail)
    : fallback.backgroundTrail;
  const renderParticleLimit = Number.isFinite(candidate.renderParticleLimit)
    ? Number(candidate.renderParticleLimit)
    : fallback.renderParticleLimit;

  return {
    viewMode: viewModes.includes(candidate.viewMode as VisualizationConfig['viewMode'])
      ? (candidate.viewMode as VisualizationConfig['viewMode'])
      : fallback.viewMode,
    colorChannel: colorChannels.includes(candidate.colorChannel as VisualizationConfig['colorChannel'])
      ? (candidate.colorChannel as VisualizationConfig['colorChannel'])
      : fallback.colorChannel,
    pointSize: Math.max(1, Math.min(7, pointSize)),
    showBox: typeof candidate.showBox === 'boolean' ? candidate.showBox : fallback.showBox,
    showAxes: typeof candidate.showAxes === 'boolean' ? candidate.showAxes : fallback.showAxes,
    backgroundTrail: Math.max(0, Math.min(0.93, backgroundTrail)),
    renderParticleLimit: Math.max(500, Math.min(100000, Math.round(renderParticleLimit))),
  };
}

export function getDefaultNBodyConfig(
  scenario: NBodyScenario = 'plummer',
  dimension: Dimension = 3,
): NBodyConfig {
  const common: NBodyConfig = {
    engine: 'nbody',
    scenario,
    dimension,
    particleCount: 512,
    boxSize: 10,
    timeStep: 0.004,
    seed: 42,
    boundary: 'open',
    computeWorkers: 0,
    stepsPerFrame: 2,
    maxSteps: 200000,
    endTime: 20,
    gravityLaw: 'newton-3d',
    solver: 'barnes-hut',
    gravityConstant: 1,
    softening: 0.04,
    adaptiveTimeStep: false,
    timeStepEta: 0.025,
    openingAngle: 0.65,
    pmGridSize: dimension === 3 ? 32 : 128,
    pmGridMode: 'manual',
    regime: 'collisionless',
    contactModel: 'none',
    collisionRadius: 0.015,
    targetVirialRatio: 1,
    cosmologyParticlesPerAxis: 32,
    powerSpectrumAmplitudeScale: 1,
    ringOrbitCount: 20,
    initialRedshift: 19,
    finalRedshift: 0,
    cosmology: getCosmologyPreset('planck18').parameters,
  };

  switch (scenario) {
    case 'two-body':
      return {
        ...common,
        particleCount: 2,
        boxSize: 4,
        timeStep: 0.002,
        softening: 0.002,
        solver: 'direct',
        adaptiveTimeStep: true,
        regime: 'collisional',
        endTime: 2 * Math.PI,
      };
    case 'figure-eight':
      return {
        ...common,
        particleCount: 3,
        boxSize: 5,
        timeStep: 0.001,
        softening: 0.001,
        solver: 'direct',
        adaptiveTimeStep: true,
        regime: 'collisional',
        endTime: 6.5,
      };
    case 'plummer':
      return common;
    case 'disk-galaxy':
      return {
        ...common,
        particleCount: 900,
        boxSize: 12,
        timeStep: 0.003,
        softening: 0.035,
        endTime: 25,
      };
    case 'galaxy-encounter':
      return {
        ...common,
        particleCount: 1200,
        boxSize: 24,
        timeStep: 0.01,
        stepsPerFrame: 10,
        softening: 0.06,
        endTime: 12,
      };
    case 'planetesimal-ring':
      return {
        ...common,
        particleCount: 500,
        boxSize: 6,
        timeStep: 0.003,
        stepsPerFrame: 10,
        softening: 0.003,
        solver: 'direct',
        adaptiveTimeStep: true,
        regime: 'collisional',
        contactModel: 'merge',
        collisionRadius: 0.012,
        ringOrbitCount: 2,
        endTime: 4 * Math.PI,
      };
    case 'cosmology':
      return {
        ...common,
        dimension: 3,
        cosmologyParticlesPerAxis: 32,
        particleCount: 32 ** 3,
        boxSize: 50,
        timeStep: 0.005,
        boundary: 'periodic',
        gravityLaw: 'newton-3d',
        solver: 'particle-mesh',
        pmGridMode: 'auto',
        pmGridSize: 32,
        softening: 0.8,
        regime: 'collisionless',
        initialRedshift: 49,
        finalRedshift: 0,
        powerSpectrumAmplitudeScale: 1,
        stepsPerFrame: 2,
        endTime: 1,
      };
  }
}

export function getDefaultSphConfig(
  scenario: SphScenario = 'sod-shock',
  dimension: Dimension = 2,
): SphConfig {
  const common: SphConfig = {
    engine: 'sph',
    scenario,
    dimension,
    particleCount: dimension === 3 ? 729 : 1600,
    boxSize: 2,
    timeStep: 0.001,
    seed: 42,
    boundary: 'reflecting',
    computeWorkers: 0,
    stepsPerFrame: 1,
    maxSteps: 200000,
    endTime: 2,
    gamma: 5 / 3,
    smoothingLength: 0,
    cfl: 0.25,
    viscosityAlpha: 1,
    viscosityBeta: 2,
    selfGravity: false,
    gravityConstant: 1,
    gravitySoftening: 0.02,
    minimumInternalEnergy: 1e-5,
  };

  switch (scenario) {
    case 'sod-shock':
      return common;
    case 'kelvin-helmholtz':
      return {
        ...common,
        particleCount: dimension === 3 ? 1000 : 2500,
        boundary: 'periodic',
        timeStep: 0.0008,
      };
    case 'blast-wave':
      return {
        ...common,
        particleCount: dimension === 3 ? 1000 : 2200,
        boundary: 'open',
        boxSize: 2.4,
        timeStep: 0.0005,
      };
    case 'gas-cloud':
      return {
        ...common,
        particleCount: dimension === 3 ? 900 : 1800,
        boundary: 'open',
        boxSize: 4,
        timeStep: 0.0008,
        selfGravity: true,
        gravitySoftening: 0.025,
      };
    case 'rotating-disk':
      return {
        ...common,
        particleCount: dimension === 3 ? 1000 : 1800,
        boundary: 'open',
        boxSize: 6,
        timeStep: 0.0007,
        selfGravity: true,
        gravitySoftening: 0.03,
      };
  }
}

export function getDefaultConfig(engine: EngineKind, scenario?: string, dimension?: Dimension): SimulationConfig {
  if (engine === 'nbody') {
    return getDefaultNBodyConfig((scenario as NBodyScenario | undefined) ?? 'plummer', dimension ?? 3);
  }
  return getDefaultSphConfig((scenario as SphScenario | undefined) ?? 'sod-shock', dimension ?? 2);
}

export function cloneConfig<T extends SimulationConfig>(config: T): T {
  return structuredClone(config);
}

export const COSMOLOGY_PARTICLE_SIDES = [8, 16, 32, 64] as const;

function nearestCosmologyParticleSide(value: number): number {
  const requested = Number.isFinite(value) ? value : 32;
  return COSMOLOGY_PARTICLE_SIDES.reduce((best, candidate) =>
    Math.abs(candidate - requested) < Math.abs(best - requested) ? candidate : best,
  COSMOLOGY_PARTICLE_SIDES[0]);
}

export function automaticPmGridSize(particlesPerAxis: number): number {
  return nearestCosmologyParticleSide(particlesPerAxis);
}

export function sanitizeConfig(config: SimulationConfig): SimulationConfig {
  const cloned = cloneConfig(config);
  const maximumParticles = cloned.engine === 'nbody' ? 100000 : 50000;
  cloned.particleCount = Math.max(2, Math.min(maximumParticles, Math.round(cloned.particleCount)));
  cloned.boxSize = Math.max(1e-3, cloned.boxSize);
  cloned.timeStep = Math.max(1e-7, cloned.timeStep);
  cloned.computeWorkers = Math.max(
    0,
    Math.min(16, Math.round(Number.isFinite(cloned.computeWorkers) ? cloned.computeWorkers : 0)),
  );
  cloned.stepsPerFrame = Math.max(1, Math.min(100, Math.round(cloned.stepsPerFrame)));
  cloned.maxSteps = Math.max(1, Math.round(cloned.maxSteps));
  cloned.endTime = Math.max(1e-6, Number.isFinite(cloned.endTime) ? cloned.endTime : 20);
  cloned.seed = Math.round(cloned.seed);

  if (cloned.engine === 'nbody') {
    cloned.softening = Math.max(0, cloned.softening);
    cloned.adaptiveTimeStep = Boolean(cloned.adaptiveTimeStep);
    cloned.timeStepEta = Math.max(
      1e-4,
      Math.min(1, Number.isFinite(cloned.timeStepEta) ? cloned.timeStepEta : 0.025),
    );
    cloned.openingAngle = Math.max(0.1, Math.min(2, cloned.openingAngle));
    cloned.pmGridMode = cloned.pmGridMode === 'auto' ? 'auto' : 'manual';
    cloned.cosmologyParticlesPerAxis = nearestCosmologyParticleSide(
      Number.isFinite(cloned.cosmologyParticlesPerAxis) ? cloned.cosmologyParticlesPerAxis : Math.cbrt(cloned.particleCount),
    );
    cloned.powerSpectrumAmplitudeScale = Math.max(0.05, Math.min(5, Number.isFinite(cloned.powerSpectrumAmplitudeScale) ? cloned.powerSpectrumAmplitudeScale : 1));
    cloned.ringOrbitCount = Math.max(0.1, Math.min(1000, Number.isFinite(cloned.ringOrbitCount) ? cloned.ringOrbitCount : 20));
    if (cloned.scenario === 'cosmology') cloned.dimension = 3;
    const maximumPmGrid = cloned.dimension === 3 ? 64 : 256;
    const requestedPmGrid = Math.max(8, Math.min(maximumPmGrid, Math.round(cloned.pmGridSize || 32)));
    const exponent = Math.round(Math.log2(requestedPmGrid));
    cloned.pmGridSize = Math.max(8, Math.min(maximumPmGrid, 2 ** exponent));
    if (cloned.scenario === 'cosmology') {
      cloned.particleCount = cloned.cosmologyParticlesPerAxis ** 3;
      cloned.boundary = 'periodic';
      cloned.gravityLaw = 'newton-3d';
      cloned.solver = 'particle-mesh';
      cloned.regime = 'collisionless';
      cloned.contactModel = 'none';
      if (cloned.pmGridMode === 'auto') cloned.pmGridSize = automaticPmGridSize(cloned.cosmologyParticlesPerAxis);
    }
    if (cloned.scenario === 'planetesimal-ring') {
      const referencePeriod = 2 * Math.PI / Math.sqrt(Math.max(cloned.gravityConstant, 1e-12));
      cloned.endTime = cloned.ringOrbitCount * referencePeriod;
    }
    cloned.collisionRadius = Math.max(0, cloned.collisionRadius);
    cloned.initialRedshift = Math.max(cloned.finalRedshift + 1e-6, cloned.initialRedshift);
    cloned.finalRedshift = Math.max(-0.99, cloned.finalRedshift);
    const legacyCosmologyConfig = cloned as NBodyConfig & {
      initialPerturbationAmplitude?: unknown;
      cosmologyModeCount?: unknown;
    };
    delete legacyCosmologyConfig.initialPerturbationAmplitude;
    delete legacyCosmologyConfig.cosmologyModeCount;
    if (cloned.dimension === 3 && cloned.gravityLaw === 'poisson-2d-log') cloned.gravityLaw = 'newton-3d';
    if (cloned.regime === 'collisional') cloned.solver = 'direct';
    if (cloned.solver === 'barnes-hut' && cloned.boundary !== 'open') cloned.solver = 'direct';
    const particleMeshCompatible =
      cloned.boundary === 'periodic' &&
      ((cloned.dimension === 3 && cloned.gravityLaw === 'newton-3d') ||
        (cloned.dimension === 2 && cloned.gravityLaw === 'poisson-2d-log'));
    if (cloned.solver === 'particle-mesh' && !particleMeshCompatible) cloned.solver = 'direct';
  } else {
    cloned.gamma = Math.max(1.01, cloned.gamma);
    cloned.smoothingLength = Math.max(0, cloned.smoothingLength);
    cloned.cfl = Math.max(0.01, Math.min(1, cloned.cfl));
    cloned.viscosityAlpha = Math.max(0, cloned.viscosityAlpha);
    cloned.viscosityBeta = Math.max(0, cloned.viscosityBeta);
    cloned.gravitySoftening = Math.max(0, cloned.gravitySoftening);
    cloned.minimumInternalEnergy = Math.max(1e-12, cloned.minimumInternalEnergy);
  }

  return cloned;
}
