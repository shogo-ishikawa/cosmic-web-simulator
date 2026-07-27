import {
  MESH_SCENARIOS,
  N_BODY_SCENARIOS,
  SPH_SCENARIOS,
  cloneConfig,
  defaultVisualizationConfig,
  getDefaultConfig,
  getDefaultMeshConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
  sanitizeConfig,
  sanitizeVisualizationConfig,
} from './core/config.js';
import { getCosmologyPreset, listCosmologyPresets } from './core/cosmology.js';
import {
  bytesToGiB,
  bytesToMiB,
  defaultRuntimeConfig,
  detectHardwareProfile,
  estimateResources,
  maximumUsefulComputeWorkers,
  measureCurrentAppMemoryBytes,
  recommendedComputeWorkers,
  resolveComputeWorkers,
  sanitizeRuntimeConfig,
} from './core/resources.js';
import type {
  ColorChannel,
  DiagnosticsSnapshot,
  EngineKind,
  MeshConfig,
  NBodyConfig,
  ResourceEstimate,
  ResourceRisk,
  RuntimeConfig,
  SimulationConfig,
  SimulationFrame,
  SphConfig,
  VisualizationConfig,
  WorkerResponse,
  WorkerRuntimeInfo,
} from './core/types.js';
import { GUIDED_LABS, findGuidedLab, type GuidedLab } from './education/lessons.js';
import { HistoryChart, type HistoryMetric } from './render/historyChart.js';
import { ParticleRenderer } from './render/renderer.js';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Required element #${id} was not found.`);
  return found as T;
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

const COSMOLOGY_PRESETS = listCosmologyPresets();

const configForm = element<HTMLDivElement>('configForm');
const scenarioDescription = element<HTMLDivElement>('scenarioDescription');
const performanceWarning = element<HTMLDivElement>('performanceWarning');
const advancedToggle = element<HTMLInputElement>('advancedToggle');
const initializeButton = element<HTMLButtonElement>('initializeButton');
const playButton = element<HTMLButtonElement>('playButton');
const stepButton = element<HTMLButtonElement>('stepButton');
const resetButton = element<HTMLButtonElement>('resetButton');
const simulationStatus = element<HTMLElement>('simulationStatus');
const simulationStateDot = element<HTMLElement>('simulationStateDot');
const engineBadge = element<HTMLElement>('engineBadge');
const viewerScenarioTitle = element<HTMLElement>('viewerScenarioTitle');
const viewerScenarioSubtitle = element<HTMLElement>('viewerScenarioSubtitle');
const viewModeSelect = element<HTMLSelectElement>('viewModeSelect');
const displayModeSelect = element<HTMLSelectElement>('displayModeSelect');
const colorChannelSelect = element<HTMLSelectElement>('colorChannelSelect');
const pointSizeInput = element<HTMLInputElement>('pointSizeInput');
const showBoxCheckbox = element<HTMLInputElement>('showBoxCheckbox');
const showAxesCheckbox = element<HTMLInputElement>('showAxesCheckbox');
const showVectorsCheckbox = element<HTMLInputElement>('showVectorsCheckbox');
const vectorScaleInput = element<HTMLInputElement>('vectorScaleInput');
const renderParticleLimitInput = element<HTMLInputElement>('renderParticleLimitInput');
const densityResolutionInput = element<HTMLInputElement>('densityResolutionInput');
const trailInput = element<HTMLInputElement>('trailInput');
const cameraResetButton = element<HTMLButtonElement>('cameraResetButton');
const historyMetricSelect = element<HTMLSelectElement>('historyMetricSelect');
const exportConfigButton = element<HTMLButtonElement>('exportConfigButton');
const exportCsvButton = element<HTMLButtonElement>('exportCsvButton');
const exportPngButton = element<HTMLButtonElement>('exportPngButton');
const shareLinkButton = element<HTMLButtonElement>('shareLinkButton');
const importConfigInput = element<HTMLInputElement>('importConfigInput');
const conceptText = element<HTMLDivElement>('conceptText');
const quantityGuide = element<HTMLDivElement>('quantityGuide');
const computeWorkerSelect = element<HTMLSelectElement>('computeWorkerSelect');
const systemMemoryInput = element<HTMLInputElement>('systemMemoryInput');
const useDetectedMemoryButton = element<HTMLButtonElement>('useDetectedMemoryButton');
const measureMemoryButton = element<HTMLButtonElement>('measureMemoryButton');
const resourceRiskBadge = element<HTMLElement>('resourceRiskBadge');
const resourcePeak = element<HTMLElement>('resourcePeak');
const resourceRuntime = element<HTMLElement>('resourceRuntime');
const resourceRamPercent = element<HTMLElement>('resourceRamPercent');
const resourceHeapPercent = element<HTMLElement>('resourceHeapPercent');
const resourceMemoryRisk = element<HTMLElement>('resourceMemoryRisk');
const resourceCpuRisk = element<HTMLElement>('resourceCpuRisk');
const resourceRuntimeRisk = element<HTMLElement>('resourceRuntimeRisk');
const resourceSteps = element<HTMLElement>('resourceSteps');
const resourceStepTime = element<HTMLElement>('resourceStepTime');
const resourceCpuPercent = element<HTMLElement>('resourceCpuPercent');
const resourceInteractions = element<HTMLElement>('resourceInteractions');
const resourceComplexity = element<HTMLElement>('resourceComplexity');
const resourceActiveWorkers = element<HTMLElement>('resourceActiveWorkers');
const measuredBatchTime = element<HTMLElement>('measuredBatchTime');
const actualMemory = element<HTMLElement>('actualMemory');
const resourceMeterFill = element<HTMLElement>('resourceMeterFill');
const resourceRiskMessage = element<HTMLElement>('resourceRiskMessage');
const resourceNotes = element<HTMLUListElement>('resourceNotes');
const hardwareLogical = element<HTMLElement>('hardwareLogical');
const hardwareMemory = element<HTMLElement>('hardwareMemory');
const jsHeapLimit = element<HTMLElement>('jsHeapLimit');
const isolationStatus = element<HTMLElement>('isolationStatus');
const preflightDialog = element<HTMLDialogElement>('preflightDialog');
const preflightSummary = element<HTMLDivElement>('preflightSummary');
const preflightBreakdown = element<HTMLDListElement>('preflightBreakdown');
const preflightWarnings = element<HTMLDivElement>('preflightWarnings');
const preflightRiskBadge = element<HTMLElement>('preflightRiskBadge');
const unsafeOverrideWrap = element<HTMLElement>('unsafeOverrideWrap');
const unsafeOverrideCheckbox = element<HTMLInputElement>('unsafeOverrideCheckbox');
const preflightCancelButton = element<HTMLButtonElement>('preflightCancelButton');
const preflightStartButton = element<HTMLButtonElement>('preflightStartButton');
const guidedLabSelect = element<HTMLSelectElement>('guidedLabSelect');
const guidedLabContent = element<HTMLDivElement>('guidedLabContent');
const labVariantButtons = element<HTMLDivElement>('labVariantButtons');
const labQuestions = element<HTMLDivElement>('labQuestions');
const labMeta = element<HTMLElement>('labMeta');
const loadLabButton = element<HTMLButtonElement>('loadLabButton');
const exportReportButton = element<HTMLButtonElement>('exportReportButton');
const scenarioMetrics = element<HTMLDivElement>('scenarioMetrics');

const renderer = new ParticleRenderer(
  element<HTMLCanvasElement>('particleCanvas'),
  element<HTMLElement>('particleTooltip'),
  defaultVisualizationConfig(),
);
const historyChart = new HistoryChart(element<HTMLCanvasElement>('historyCanvas'));

const hardwareProfile = detectHardwareProfile();
let currentConfig: SimulationConfig = getDefaultNBodyConfig('plummer', 3);
let visualization: VisualizationConfig = defaultVisualizationConfig();
let runtimeConfig: RuntimeConfig = defaultRuntimeConfig(hardwareProfile, currentConfig);
let resourceEstimate: ResourceEstimate = estimateResources(currentConfig, runtimeConfig, hardwareProfile, visualization);
let lastFrame: SimulationFrame | null = null;
let lastDiagnostics: DiagnosticsSnapshot | null = null;
let workerRuntime: WorkerRuntimeInfo | null = null;
let history: DiagnosticsSnapshot[] = [];
let selectedLabId = GUIDED_LABS[0]?.id ?? 'orbit-integrators';
let initialized = false;
let running = false;
let busy = false;
let dirty = true;
let advanced = false;
let pendingAfterInit: 'none' | 'play' | 'step' = 'none';
let measuredMemoryBytes: number | null = null;
let measuredMemoryScope: 'page-and-workers' | 'main-js-heap' | null = null;

const worker = new Worker(new URL('./workers/simulation.worker.js', import.meta.url), { type: 'module' });

const COLOR_FALLBACK: Record<ColorChannel, string> = {
  speed: '速さ |v|', radialVelocity: '半径方向速度 vr', mass: '質量', density: '密度',
  pressure: '圧力', temperature: '温度proxy', mach: 'Mach数', divergence: '速度発散 ∇·v',
  internalEnergy: '比内部エネルギー', type: '成分ラベル',
};

function scenarioEntries(config: SimulationConfig) {
  if (config.engine === 'nbody') return N_BODY_SCENARIOS;
  if (config.engine === 'sph') return SPH_SCENARIOS;
  return MESH_SCENARIOS;
}

function scenarioEntry(config: SimulationConfig) {
  return scenarioEntries(config).find((entry) => entry.key === config.scenario) ?? scenarioEntries(config)[0]!;
}

function option(value: string | number, label: string, selected: boolean, disabled = false): string {
  return `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}>${escapeHtml(label)}</option>`;
}

function field(
  label: string,
  key: string,
  value: string | number,
  options: { type?: string; min?: number; max?: number; step?: number; unit?: string; disabled?: boolean; title?: string; advanced?: boolean } = {},
): string {
  const type = options.type ?? 'number';
  const attrs = [
    `type="${type}"`, `data-key="${escapeHtml(key)}"`, `value="${escapeHtml(value)}"`,
    options.min === undefined ? '' : `min="${options.min}"`,
    options.max === undefined ? '' : `max="${options.max}"`,
    options.step === undefined ? '' : `step="${options.step}"`,
    options.disabled ? 'disabled' : '',
    options.title ? `title="${escapeHtml(options.title)}"` : '',
  ].filter(Boolean).join(' ');
  return `<label class="config-field${options.advanced ? ' advanced-field' : ''}"><span>${escapeHtml(label)}</span><div class="unit-input"><input ${attrs} />${options.unit ? `<span>${escapeHtml(options.unit)}</span>` : ''}</div></label>`;
}

function checkbox(label: string, key: string, checked: boolean, advancedField = false, title = ''): string {
  return `<label class="check-control config-check${advancedField ? ' advanced-field' : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" data-key="${escapeHtml(key)}"${checked ? ' checked' : ''} /> ${escapeHtml(label)}</label>`;
}

function selectField(label: string, key: string, optionsHtml: string, advancedField = false, disabled = false): string {
  return `<label class="config-field${advancedField ? ' advanced-field' : ''}"><span>${escapeHtml(label)}</span><select data-key="${escapeHtml(key)}"${disabled ? ' disabled' : ''}>${optionsHtml}</select></label>`;
}

function group(title: string, content: string, advancedGroup = false): string {
  return `<fieldset class="config-group${advancedGroup ? ' advanced-field' : ''}"><legend>${escapeHtml(title)}</legend><div class="config-grid">${content}</div></fieldset>`;
}

function scenarioSelectHtml(config: SimulationConfig): string {
  const entries = scenarioEntries(config);
  return selectField('問題設定', 'scenario', entries.map((entry) => option(entry.key, entry.name, entry.key === config.scenario)).join(''));
}

function commonFields(config: SimulationConfig): string {
  const dimensionLocked = config.engine === 'mesh' || (config.engine === 'nbody' && config.scenario === 'cosmology') || (config.engine === 'sph' && ['stable-cloud', 'jeans-collapse', 'rotating-cloud', 'dam-break'].includes(config.scenario));
  const dimensionOptions = option(2, '2D', config.dimension === 2) + option(3, '3D', config.dimension === 3, config.engine === 'mesh');
  let countField = '';
  if (config.engine === 'mesh') {
    countField = field('cell数', 'cellCount', config.cellCount, { min: 32, max: 2048, step: 16 });
  } else if (config.engine === 'nbody' && config.scenario === 'cosmology') {
    countField = field('粒子格子 n / axis', 'cosmologyParticlesPerAxis', config.cosmologyParticlesPerAxis, { min: 8, max: 96, step: 1, title: `総粒子数=${config.cosmologyParticlesPerAxis ** 3}` }) +
      `<div class="computed-field"><span>総粒子数</span><strong>${config.cosmologyParticlesPerAxis}<sup>3</sup> = ${(config.cosmologyParticlesPerAxis ** 3).toLocaleString()}</strong></div>`;
  } else {
    countField = field('粒子数', 'particleCount', config.particleCount, { min: config.engine === 'nbody' ? 2 : 64, max: config.engine === 'nbody' ? 200000 : 60000, step: 1 });
  }
  return group('基本設定',
    scenarioSelectHtml(config) +
    selectField('次元', 'dimension', dimensionOptions, false, dimensionLocked) +
    countField +
    field('box size', 'boxSize', config.boxSize, { min: 0.001, max: 10000, step: 0.1 }) +
    field('最大dt', 'timeStep', config.timeStep, { min: 1e-8, max: 10, step: 0.0001 }) +
    field('steps / frame', 'stepsPerFrame', config.stepsPerFrame, { min: 1, max: 100, step: 1 }) +
    field('終了時刻', 'endTime', config.endTime, { min: 1e-6, max: 1e6, step: 0.1, disabled: config.engine === 'nbody' && ['cosmology', 'planetesimal-ring'].includes(config.scenario) }) +
    field('乱数seed', 'seed', config.seed, { min: -2147483648, max: 2147483647, step: 1 }) +
    selectField('境界条件', 'boundary', ['open', 'periodic', 'reflecting'].map((value) => option(value, value, config.boundary === value)).join(''), true, config.engine === 'nbody' && config.scenario === 'cosmology') +
    field('安全上限step', 'maxSteps', config.maxSteps, { min: 1, max: 5000000, step: 1000, advanced: true }),
  );
}

function nbodyFields(config: NBodyConfig): string {
  let html = group('重力計算',
    selectField('solver', 'solver', [
      option('direct', 'Direct O(N²)', config.solver === 'direct'),
      option('barnes-hut', 'Barnes–Hut tree', config.solver === 'barnes-hut'),
      option('particle-mesh', 'FFT Particle–Mesh', config.solver === 'particle-mesh'),
    ].join(''), false, config.scenario === 'cosmology') +
    selectField('積分法', 'integrator', option('leapfrog-kdk', 'Leapfrog KDK', config.integrator === 'leapfrog-kdk') + option('euler', 'Forward Euler（比較用）', config.integrator === 'euler'), false, config.scenario === 'cosmology') +
    selectField('重力モデル', 'gravityLaw', option('newton-3d', config.dimension === 2 ? '3D Newtonを平面拘束' : '3D Newton', config.gravityLaw === 'newton-3d') + option('poisson-2d-log', '真の2D Poisson（log potential）', config.gravityLaw === 'poisson-2d-log', config.dimension === 3), true, config.scenario === 'cosmology') +
    field('G', 'gravityConstant', config.gravityConstant, { min: 1e-8, max: 1000, step: 0.01, advanced: true }) +
    field('softening ε', 'softening', config.softening, { min: 0, max: 100, step: 0.001 }) +
    checkbox('adaptive global dt', 'adaptiveTimeStep', config.adaptiveTimeStep, true) +
    field('dt係数 η', 'timeStepEta', config.timeStepEta, { min: 0.0001, max: 1, step: 0.001, advanced: true }) +
    field('opening angle θ', 'openingAngle', config.openingAngle, { min: 0.1, max: 2, step: 0.05, advanced: true, disabled: config.solver !== 'barnes-hut' }),
  );
  if (config.scenario === 'cold-collapse' || config.scenario === 'plummer') {
    html += group('初期運動状態', field('初期virial ratio 2K/|U|', 'targetVirialRatio', config.targetVirialRatio, { min: 0, max: 3, step: 0.02 }));
  }
  if (config.scenario === 'planetesimal-ring') {
    html += group('衝突合体',
      field('基準軌道数', 'ringOrbitCount', config.ringOrbitCount, { min: 0.1, max: 1000, step: 0.1 }) +
      field('衝突半径', 'collisionRadius', config.collisionRadius, { min: 0, max: 1, step: 0.001 }) +
      selectField('接触処理', 'contactModel', option('none', 'なし', config.contactModel === 'none') + option('merge', '完全非弾性合体', config.contactModel === 'merge')),
    );
  }
  if (config.scenario === 'cosmology') {
    html += group('宇宙論と初期条件',
      selectField('cosmology preset', 'cosmology.preset', COSMOLOGY_PRESETS.map((preset) => option(preset.key, preset.name, config.cosmology.preset === preset.key)).join('')) +
      field('initial redshift', 'initialRedshift', config.initialRedshift, { min: 1, max: 999, step: 1 }) +
      field('final redshift', 'finalRedshift', config.finalRedshift, { min: -0.9, max: 20, step: 0.1 }) +
      field('power amplitude scale', 'powerSpectrumAmplitudeScale', config.powerSpectrumAmplitudeScale, { min: 0.05, max: 5, step: 0.05 }) +
      selectField('PM mesh mode', 'pmGridMode', option('auto', 'auto', config.pmGridMode === 'auto') + option('manual', 'manual', config.pmGridMode === 'manual')) +
      selectField('auto policy', 'pmGridPolicy', option('speed', 'Speed: floor power-of-two', config.pmGridPolicy === 'speed') + option('balanced', 'Balanced: nearest', config.pmGridPolicy === 'balanced') + option('resolution', 'Resolution: ceil', config.pmGridPolicy === 'resolution'), false, config.pmGridMode !== 'auto') +
      field('PM mesh / axis', 'pmGridSize', config.pmGridSize, { min: 8, max: 128, step: 8, disabled: config.pmGridMode === 'auto' }) +
      field('H0', 'cosmology.H0', config.cosmology.H0, { min: 20, max: 120, step: 0.1, unit: 'km/s/Mpc', advanced: true }) +
      field('Ωm', 'cosmology.omegaM', config.cosmology.omegaM, { min: 0.01, max: 3, step: 0.001, advanced: true }) +
      field('ΩΛ', 'cosmology.omegaLambda', config.cosmology.omegaLambda, { min: 0, max: 3, step: 0.001, advanced: true }) +
      field('σ8', 'cosmology.sigma8', config.cosmology.sigma8, { min: 0.1, max: 2, step: 0.001, advanced: true }) +
      field('ns', 'cosmology.ns', config.cosmology.ns, { min: 0.5, max: 1.5, step: 0.001, advanced: true }),
    );
  }
  html += group('粒子の扱い',
    selectField('重力学的regime', 'regime', option('collisionless', 'collisionless', config.regime === 'collisionless') + option('collisional', 'collisional（Direct）', config.regime === 'collisional'), true) +
    selectField('physical contact', 'contactModel', option('none', 'なし', config.contactModel === 'none') + option('merge', '合体', config.contactModel === 'merge'), true),
  true);
  return html;
}

function sphFields(config: SphConfig): string {
  let html = group('SPH formulation',
    selectField('状態方程式', 'equationOfState', option('ideal-gas', 'ideal gas', config.equationOfState === 'ideal-gas') + option('tait-liquid', 'Tait liquid', config.equationOfState === 'tait-liquid'), false, config.scenario === 'dam-break') +
    field('γ', 'gamma', config.gamma, { min: 1.01, max: 3, step: 0.01 }) +
    field('smoothing h (0=auto)', 'smoothingLength', config.smoothingLength, { min: 0, max: 10, step: 0.001 }) +
    checkbox('global adaptive h', 'adaptiveSmoothing', config.adaptiveSmoothing) +
    field('target neighbors', 'targetNeighbors', config.targetNeighbors, { min: 8, max: 160, step: 1 }) +
    field('CFL', 'cfl', config.cfl, { min: 0.01, max: 0.8, step: 0.01 }) +
    field('人工粘性 α', 'viscosityAlpha', config.viscosityAlpha, { min: 0, max: 4, step: 0.1 }) +
    field('人工粘性 β', 'viscosityBeta', config.viscosityBeta, { min: 0, max: 8, step: 0.1, advanced: true }),
  );
  html += group('外力・重力・熱過程',
    checkbox('自己重力', 'selfGravity', config.selfGravity) +
    field('G', 'gravityConstant', config.gravityConstant, { min: 1e-8, max: 1000, step: 0.01, advanced: true }) +
    field('gravity softening', 'gravitySoftening', config.gravitySoftening, { min: 0, max: 10, step: 0.001, advanced: true }) +
    field('下向き外部重力', 'externalGravity', config.externalGravity, { min: 0, max: 100, step: 0.01 }) +
    field('中心点質量', 'centralPointMass', config.centralPointMass, { min: 0, max: 1000, step: 0.01 }) +
    field('cooling time (0=off)', 'coolingTime', config.coolingTime, { min: 0, max: 10000, step: 0.1 }) +
    field('u floor', 'minimumInternalEnergy', config.minimumInternalEnergy, { min: 1e-12, max: 1, step: 0.00001, advanced: true }),
  );
  if (['stable-cloud', 'jeans-collapse', 'rotating-cloud'].includes(config.scenario)) {
    html += group('自己重力ガス雲',
      field('virial parameter', 'cloudVirialParameter', config.cloudVirialParameter, { min: 0.02, max: 5, step: 0.02 }) +
      field('回転energy fraction', 'cloudRotationFraction', config.cloudRotationFraction, { min: 0, max: 0.8, step: 0.01 }),
    );
  }
  if (['keplerian-disk', 'self-gravitating-disk'].includes(config.scenario)) {
    html += group('ガス円盤', field('Toomre Q target', 'diskQTarget', config.diskQTarget, { min: 0.3, max: 5, step: 0.05 }));
  }
  if (config.scenario === 'dam-break') {
    html += group('弱圧縮性液体',
      field('reference density ρ0', 'liquidRestDensity', config.liquidRestDensity, { min: 1e-6, max: 10000, step: 0.01 }) +
      field('artificial sound speed c0', 'liquidSoundSpeed', config.liquidSoundSpeed, { min: 0.1, max: 100, step: 0.1 }) +
      field('Tait exponent', 'liquidGamma', config.liquidGamma, { min: 1.1, max: 12, step: 0.1 }),
    );
  }
  if (config.scenario === 'supernova-remnant') {
    html += group('超新星残骸と中心天体',
      field('progenitor mass', 'progenitorMassSolar', config.progenitorMassSolar, { min: 8, max: 60, step: 0.5, unit: 'Msun' }) +
      field('explosion energy', 'explosionEnergyBethe', config.explosionEnergyBethe, { min: 0.05, max: 5, step: 0.05, unit: 'Bethe' }) +
      field('ambient number density', 'ambientNumberDensity', config.ambientNumberDensity, { min: 0.001, max: 1000, step: 0.1, unit: 'cm^-3' }) +
      selectField('remnant prescription', 'remnantPrescription', option('illustrative-islands', 'illustrative islands', config.remnantPrescription === 'illustrative-islands') + option('rapid-fallback-toy', 'rapid fallback toy', config.remnantPrescription === 'rapid-fallback-toy')),
    );
  }
  return html;
}

function meshFields(config: MeshConfig): string {
  return group('ALE finite-volume',
    selectField('mesh motion', 'meshMotion', option('fixed', 'fixed Eulerian mesh', config.meshMotion === 'fixed') + option('moving', 'moving ALE mesh', config.meshMotion === 'moving')) +
    field('γ', 'gamma', config.gamma, { min: 1.01, max: 3, step: 0.01 }) +
    field('CFL', 'cfl', config.cfl, { min: 0.05, max: 0.8, step: 0.01 }) +
    field('mesh regularization', 'regularization', config.regularization, { min: 0, max: 0.5, step: 0.01, advanced: true }),
  ) + `<div class="model-callout"><strong>実装範囲：</strong>1次元・一次精度・HLLC flux・固定接続ALEです。2D/3D Voronoi moving meshやAREPO相当ではありません。</div>`;
}

function renderConfigForm(): void {
  const specific = currentConfig.engine === 'nbody' ? nbodyFields(currentConfig) : currentConfig.engine === 'sph' ? sphFields(currentConfig) : meshFields(currentConfig);
  configForm.innerHTML = commonFields(currentConfig) + specific;
  configForm.classList.toggle('show-advanced', advanced);
  scenarioDescription.innerHTML = `<strong>${escapeHtml(scenarioEntry(currentConfig).name)}</strong><p>${escapeHtml(scenarioEntry(currentConfig).description)}</p>`;
  bindConfigInputs();
  updateHeader();
}

function getNested(target: object, key: string): unknown {
  return key.split('.').reduce<unknown>((value, part) => typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[part] : undefined, target);
}

function setNested(target: object, key: string, value: unknown): void {
  const parts = key.split('.');
  let cursor = target as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i]!;
    const next = cursor[part];
    if (typeof next !== 'object' || next === null) cursor[part] = {};
    cursor = cursor[part] as Record<string, unknown>;
  }
  cursor[parts.at(-1)!] = value;
}

function bindConfigInputs(): void {
  configForm.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.key;
      if (!key) return;
      if (key === 'scenario') {
        const dimension = currentConfig.dimension;
        currentConfig = getDefaultConfig(currentConfig.engine, input.value, dimension);
        markDirty();
        renderAllControls();
        return;
      }
      if (key === 'dimension') {
        const dimension = Number(input.value) === 3 ? 3 : 2;
        currentConfig = getDefaultConfig(currentConfig.engine, currentConfig.scenario, dimension);
        markDirty();
        renderAllControls();
        return;
      }
      if (key === 'cosmology.preset' && currentConfig.engine === 'nbody') {
        currentConfig.cosmology = structuredClone(getCosmologyPreset(input.value as NBodyConfig['cosmology']['preset']).parameters);
      } else {
        const previous = getNested(currentConfig, key);
        let value: unknown;
        if (input instanceof HTMLInputElement && input.type === 'checkbox') value = input.checked;
        else if (typeof previous === 'number') value = Number(input.value);
        else value = input.value;
        setNested(currentConfig, key, value);
      }
      currentConfig = sanitizeConfig(currentConfig);
      markDirty();
      renderAllControls();
    });
  });
}

function updateHeader(): void {
  const entry = scenarioEntry(currentConfig);
  engineBadge.textContent = currentConfig.engine === 'nbody' ? 'N-BODY / PM' : currentConfig.engine === 'sph' ? 'SPH' : 'ALE MESH';
  viewerScenarioTitle.textContent = entry.name;
  viewerScenarioSubtitle.textContent = currentConfig.engine === 'mesh'
    ? `1D表示 · ${currentConfig.cellCount} cells · ${currentConfig.meshMotion}`
    : `${currentConfig.dimension}次元計算 · ${currentConfig.particleCount.toLocaleString()} particles`;
  document.querySelectorAll<HTMLButtonElement>('.engine-tab[data-engine]').forEach((button) => {
    const active = button.dataset.engine === currentConfig.engine;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
}

function riskLabel(risk: ResourceRisk): string {
  return risk.toUpperCase();
}

function setRiskBadge(target: HTMLElement, risk: ResourceRisk): void {
  target.dataset.risk = risk;
  target.textContent = riskLabel(risk);
}

function formatPercent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? '取得不可' : `${value.toFixed(1)}%`;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '取得不可';
  return bytes >= 0.1 * 1024 ** 3 ? `${bytesToGiB(bytes).toFixed(2)} GiB` : `${bytesToMiB(bytes).toFixed(1)} MiB`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} 秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分 ${Math.round(seconds % 60)} 秒`;
  return `${Math.floor(seconds / 3600)} 時間 ${Math.round((seconds % 3600) / 60)} 分`;
}

function syncRuntime(): void {
  const resolved = currentConfig.computeWorkers <= 0
    ? resolveComputeWorkers(currentConfig, hardwareProfile.logicalProcessors)
    : currentConfig.computeWorkers;
  runtimeConfig = sanitizeRuntimeConfig({ ...runtimeConfig, requestedComputeWorkers: resolved }, hardwareProfile, currentConfig);
}

function renderWorkerOptions(): void {
  const maximum = Math.max(1, Math.min(16, hardwareProfile.logicalProcessors, maximumUsefulComputeWorkers(currentConfig)));
  const recommended = recommendedComputeWorkers(currentConfig, hardwareProfile.logicalProcessors);
  const fixed = maximum === 1;
  const values = [`<option value="0"${currentConfig.computeWorkers === 0 ? ' selected' : ''}>Auto（推奨 ${recommended}）</option>`];
  for (let i = 1; i <= maximum; i += 1) values.push(`<option value="${i}"${currentConfig.computeWorkers === i ? ' selected' : ''}>${i} compute Worker${i > 1 ? 's' : ''}</option>`);
  computeWorkerSelect.innerHTML = values.join('');
  computeWorkerSelect.disabled = fixed;
  computeWorkerSelect.title = fixed ? 'このsolverは単一compute Workerで実行します。' : '';
}

function updateResourcePanel(): void {
  syncRuntime();
  resourceEstimate = estimateResources(currentConfig, runtimeConfig, hardwareProfile, visualization);
  renderWorkerOptions();
  hardwareLogical.textContent = `${hardwareProfile.logicalProcessors} threads*`;
  hardwareMemory.textContent = hardwareProfile.browserDeviceMemoryGiB === null ? '非公開' : `約 ${hardwareProfile.browserDeviceMemoryGiB.toFixed(1)} GiB`;
  jsHeapLimit.textContent = formatBytes(hardwareProfile.jsHeapLimitBytes);
  isolationStatus.textContent = hardwareProfile.crossOriginIsolated ? '有効' : '通常';
  systemMemoryInput.value = runtimeConfig.systemMemoryGiB === null ? '' : String(runtimeConfig.systemMemoryGiB);
  useDetectedMemoryButton.disabled = hardwareProfile.browserDeviceMemoryGiB === null;
  resourcePeak.textContent = `${resourceEstimate.peakGiB.toFixed(3)} GiB`;
  resourceRuntime.textContent = formatDuration(resourceEstimate.estimatedRuntimeSeconds);
  resourceRamPercent.textContent = formatPercent(resourceEstimate.memoryPercent);
  resourceHeapPercent.textContent = formatPercent(resourceEstimate.heapPercent);
  resourceMemoryRisk.textContent = riskLabel(resourceEstimate.memoryRisk);
  resourceCpuRisk.textContent = riskLabel(resourceEstimate.cpuRisk);
  resourceRuntimeRisk.textContent = riskLabel(resourceEstimate.runtimeRisk);
  resourceSteps.textContent = resourceEstimate.estimatedSteps.toLocaleString();
  resourceStepTime.textContent = `${resourceEstimate.predictedStepMilliseconds.toFixed(2)} ms`;
  resourceCpuPercent.textContent = `${resourceEstimate.effectiveComputeWorkers}/${resourceEstimate.logicalProcessors} (${resourceEstimate.theoreticalThreadSharePercent.toFixed(0)}%*)`;
  resourceInteractions.textContent = resourceEstimate.estimatedInteractionsPerStep.toLocaleString(undefined, { maximumFractionDigits: 0 });
  resourceComplexity.textContent = resourceEstimate.complexityLabel;
  const plannedTotal = resourceEstimate.effectiveComputeWorkers > 1 ? resourceEstimate.effectiveComputeWorkers + 1 : 1;
  resourceActiveWorkers.textContent = workerRuntime ? `${workerRuntime.activeComputeWorkers} compute / ${workerRuntime.totalWebWorkers} total` : `${resourceEstimate.effectiveComputeWorkers} compute / ${plannedTotal} total planned`;
  actualMemory.textContent = measuredMemoryBytes === null ? '未計測' : `${formatBytes(measuredMemoryBytes)} (${measuredMemoryScope === 'page-and-workers' ? 'page+workers' : 'main heap'})`;
  const meter = resourceEstimate.memoryPercent ?? resourceEstimate.heapPercent ?? 0;
  resourceMeterFill.style.width = `${clampNumber(meter, 0, 100)}%`;
  setRiskBadge(resourceRiskBadge, resourceEstimate.risk);
  resourceRiskMessage.textContent = resourceEstimate.riskMessage;
  resourceNotes.innerHTML = resourceEstimate.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');
  element<HTMLElement>('diagEstimatedMemory').textContent = `${resourceEstimate.peakGiB.toFixed(3)} GiB`;
  element<HTMLElement>('diagActualMemory').textContent = measuredMemoryBytes === null ? '—' : formatBytes(measuredMemoryBytes);
  performanceWarning.hidden = resourceEstimate.risk === 'low';
  performanceWarning.textContent = resourceEstimate.risk === 'low' ? '' : resourceEstimate.riskMessage;
}

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function renderVisualizationControls(): void {
  viewModeSelect.value = visualization.viewMode;
  displayModeSelect.value = currentConfig.engine === 'mesh' ? 'cells' : visualization.displayMode;
  displayModeSelect.disabled = currentConfig.engine === 'mesh';
  pointSizeInput.value = String(visualization.pointSize);
  showBoxCheckbox.checked = visualization.showBox;
  showAxesCheckbox.checked = visualization.showAxes;
  showVectorsCheckbox.checked = visualization.showVelocityVectors;
  vectorScaleInput.value = String(visualization.vectorScale);
  renderParticleLimitInput.value = String(visualization.renderParticleLimit);
  densityResolutionInput.value = String(visualization.densityResolution);
  trailInput.value = String(visualization.backgroundTrail);
  renderColorOptions(lastFrame);
  renderer.setVisualization(visualization);
}

function renderColorOptions(frame: SimulationFrame | null): void {
  const channels: ColorChannel[] = frame?.metadata.availableChannels ?? (currentConfig.engine === 'nbody'
    ? ['speed', 'radialVelocity', 'mass', 'type']
    : currentConfig.engine === 'sph'
      ? ['speed', 'radialVelocity', 'mass', 'density', 'pressure', 'temperature', 'mach', 'divergence', 'internalEnergy', 'type']
      : ['speed', 'density', 'pressure', 'temperature', 'mach', 'internalEnergy', 'type']);
  if (!channels.includes(visualization.colorChannel)) visualization.colorChannel = channels[0] ?? 'speed';
  colorChannelSelect.innerHTML = channels.map((channel) => option(channel, frame?.metadata.scalarLabels[channel] ?? COLOR_FALLBACK[channel], channel === visualization.colorChannel)).join('');
}

function renderGuidedLab(): void {
  guidedLabSelect.innerHTML = GUIDED_LABS.map((lab) => option(lab.id, `${lab.category}｜${lab.title}`, lab.id === selectedLabId)).join('');
  const lab = findGuidedLab(selectedLabId);
  labMeta.textContent = `${lab.level} · 約${lab.estimatedMinutes}分`;
  guidedLabContent.innerHTML = `
    <h3>${escapeHtml(lab.title)}</h3>
    <p class="lab-objective"><strong>到達目標：</strong>${escapeHtml(lab.objective)}</p>
    <div class="lab-columns">
      <div><h4>背景</h4><ul>${lab.background.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>
      <div><h4>観察項目</h4><ul>${lab.observationChecklist.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>
    </div>
    <h4>手順</h4><ol>${lab.procedure.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>
    <details class="limitations"><summary>適用範囲・限界</summary><ul>${lab.limitations.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></details>`;
  labVariantButtons.innerHTML = lab.variants.map((variant) => `<button type="button" class="button lab-variant" data-variant="${escapeHtml(variant.id)}" title="${escapeHtml(variant.description)}">${escapeHtml(variant.label)}</button>`).join('');
  labQuestions.innerHTML = lab.questions.map((question, index) => `
    <article class="lab-question"><strong>問${index + 1}. ${escapeHtml(question.prompt)}</strong>
      <details><summary>ヒント</summary><p>${escapeHtml(question.hint)}</p></details>
      <details><summary>解答例</summary><p>${escapeHtml(question.answer)}</p></details>
      <textarea data-question="${index}" rows="3" placeholder="自分の観察・考察を記録"></textarea>
    </article>`).join('');
  labVariantButtons.querySelectorAll<HTMLButtonElement>('[data-variant]').forEach((button) => {
    button.addEventListener('click', () => {
      const variant = lab.variants.find((item) => item.id === button.dataset.variant);
      if (!variant) return;
      currentConfig = sanitizeConfig(variant.apply(currentConfig));
      markDirty();
      renderAllControls();
      simulationStatus.textContent = `variant「${variant.label}」を反映しました。初期条件を再生成してください。`;
    });
  });
}

function renderConceptAndGuide(): void {
  if (currentConfig.engine === 'nbody') {
    const densityText = currentConfig.solver === 'particle-mesh'
      ? '密度色はCICでmeshへ割り当てたconfiguration-space密度を粒子位置へ再補間した量です。phase-space densityではありません。'
      : 'Direct/Barnes–Hutでは密度推定を行わないため、密度色は利用できません。';
    let special = '';
    if (currentConfig.scenario === 'cosmology') special = '<p><strong>周期box：</strong>表示するのは基本box 1個だけです。境界を越えた粒子は反対側へwrapし、隣接boxの複製は描画しません。PM重力場自体は周期的です。</p><p><strong>粒子数：</strong>入力nに対してN=n³です。auto meshはnを2のべき乗へ丸め、Speed/Balance/Resolution方針で選びます。</p>';
    if (currentConfig.scenario === 'galaxy-encounter') special = '<p><strong>終了条件：</strong>指定時刻または最大stepです。核が重なってもcollisionless粒子は通過するため、接触時に停止しません。核間距離と最小距離を見ます。</p>';
    if (currentConfig.scenario === 'planetesimal-ring') special = `<p><strong>終了条件：</strong>r=1の基準軌道を${currentConfig.ringOrbitCount}周、または最大stepです。合体で質量と線形運動量を保存し、運動エネルギーは散逸します。</p>`;
    conceptText.innerHTML = `<p><strong>数値粒子：</strong>各点は実際に時間発展させるmacro-particleで、複数粒子をまとめたplot記号ではありません。宇宙論では連続phase-space sheetのsample、星団・銀河では多数の実天体を代表する粒子です。</p>${special}<p><strong>solver：</strong>${escapeHtml(resourceEstimate.complexityLabel)}。softening、dt、tree/mesh分解能は物理分解能とは別の数値パラメータです。</p>`;
    quantityGuide.innerHTML = `<p><strong>速度：</strong>粒子自身の速さ。宇宙論ではHubble flowを除いたpeculiar speedです。</p><p><strong>半径方向速度：</strong>重心から外向きを正、内向きを負とする符号付き量で、収縮と膨張を区別します。</p><p><strong>質量：</strong>粒子1個のmacro-particle mass。equal-mass宇宙論では全点が同色になります。</p><p><strong>密度：</strong>${densityText}</p><p><strong>成分ラベル：</strong>銀河A/B、核/円盤、中心星/微惑星など初期条件上の離散分類です。物理量の連続カラーバーではなく凡例で読みます。</p><p><strong>3–97 percentile：</strong>少数の極端値で色が潰れないための表示範囲で、診断欄の真の最大値とは一致しない場合があります。</p>`;
    return;
  }
  if (currentConfig.engine === 'sph') {
    let special = '';
    if (['stable-cloud', 'jeans-collapse', 'rotating-cloud'].includes(currentConfig.scenario)) special = '<p><strong>ガス雲：</strong>t/tff、R50/R50,0、内向き粒子割合、最大密度を併用し、局所noiseと大域収縮を区別します。sink particleはないためprotostar形成後は解釈しません。</p>';
    if (['keplerian-disk', 'self-gravitating-disk'].includes(currentConfig.scenario)) special = '<p><strong>円盤：</strong>成分ラベルは初期方位sectorを保持するpassive tracerです。軸対称形状だけでは見えない差動回転を追えます。</p>';
    if (currentConfig.scenario === 'supernova-remnant') special = '<p><strong>超新星：</strong>中心天体は選択した教育用remnant prescriptionから与えます。SPHが解くのは爆発後のejectaと周囲媒質で、core collapse・neutrino輸送・GRは解きません。</p>';
    if (currentConfig.scenario === 'dam-break') special = '<p><strong>液体：</strong>弱圧縮性Tait EOSの定性的free-surface demoです。水分子を直接追跡するのではなく、流体体積を代表する粒子です。</p>';
    conceptText.innerHTML = `<p><strong>SPH粒子：</strong>分子ではなく有限質量の流体要素です。kernel半径内のneighborから密度・圧力勾配を近似します。</p>${special}<p><strong>終了条件：</strong>指定時刻または最大stepです。shock到達、collapse、fragmentationを自動eventとして停止しません。</p>`;
    quantityGuide.innerHTML = '<p><strong>密度：</strong>2Dでは面密度、3Dでは体積密度。kernel近傍和で求めます。</p><p><strong>圧力：</strong>ideal gasまたはTait EOSから計算します。</p><p><strong>温度proxy：</strong>ideal gasでは内部エネルギーに比例するcode-unit量で、Kelvinへ較正した値ではありません。</p><p><strong>Mach数：</strong>粒子の速さを局所音速で割った値。1より大きい領域はsupersonicです。</p><p><strong>発散∇·v：</strong>負は収束・圧縮、正は発散・膨張。符号付きdiverging colorで読みます。</p><p><strong>radial velocity：</strong>原点または中心天体から外向きを正とし、collapse/disk inflowの向きを示します。</p>';
    return;
  }
  conceptText.innerHTML = '<p><strong>cell表示：</strong>各色帯は1つのfinite-volume cellで、幅Δxも時間発展します。粒子点ではありません。</p><p><strong>ALE moving mesh：</strong>cell faceを局所流速に近い速度で動かし、moving faceを通る保存量flux F−wUで更新します。</p><p><strong>実装範囲：</strong>1D・一次精度・HLLC Riemann solver・固定接続です。2D/3D Voronoi moving meshの代替ではなく、原理比較の教材です。</p>';
  quantityGuide.innerHTML = '<p><strong>密度・圧力・内部エネルギー：</strong>cell平均primitive quantityです。</p><p><strong>cell幅：</strong>moving meshで圧縮される領域は狭く、膨張領域は広くなります。</p><p><strong>contact numerical width：</strong>接触不連続が何cellへ拡散したかの指標です。fixed/movingを同じcell数で比較します。</p><p><strong>保存量：</strong>質量・運動量・全エネルギーの誤差を必ず確認します。</p>';
}

function renderAllControls(): void {
  currentConfig = sanitizeConfig(currentConfig);
  if (currentConfig.engine === 'mesh') visualization = sanitizeVisualizationConfig({ ...visualization, displayMode: 'cells', viewMode: 'xy', showBox: false, showAxes: false });
  renderConfigForm();
  renderVisualizationControls();
  updateResourcePanel();
  renderConceptAndGuide();
  renderGuidedLab();
}

function markDirty(): void {
  dirty = true;
  initialized = false;
  running = false;
  playButton.textContent = '▶ 実行';
  playButton.setAttribute('aria-pressed', 'false');
  simulationStateDot.className = 'state-dot';
  simulationStatus.textContent = '設定変更あり：初期条件を再生成してください。';
  workerRuntime = null;
  lastFrame = null;
  lastDiagnostics = null;
  history = [];
  historyChart.reset();
}

function setRunning(next: boolean): void {
  running = next;
  playButton.textContent = running ? '❚❚ 一時停止' : '▶ 実行';
  playButton.setAttribute('aria-pressed', String(running));
  simulationStateDot.className = `state-dot${running ? ' is-running' : initialized ? ' is-ready' : ''}`;
  simulationStatus.textContent = running ? '計算中' : initialized ? '一時停止 / 実行可能' : '初期化待ち';
  if (running) requestNextBatch();
}

function isFinished(diagnostics: DiagnosticsSnapshot): boolean {
  if (diagnostics.step >= currentConfig.maxSteps) return true;
  if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'cosmology') return (diagnostics.redshift ?? Infinity) <= currentConfig.finalRedshift + 1e-6;
  return diagnostics.time >= currentConfig.endTime - 1e-10;
}

function requestNextBatch(): void {
  if (!running || busy || !initialized) return;
  busy = true;
  worker.postMessage({ type: 'step', steps: currentConfig.stepsPerFrame });
}

function initializeNow(): void {
  currentConfig = sanitizeConfig(currentConfig);
  syncRuntime();
  dirty = false;
  initialized = false;
  busy = true;
  workerRuntime = null;
  lastFrame = null;
  lastDiagnostics = null;
  history = [];
  historyChart.reset();
  simulationStatus.textContent = '初期条件を生成中…';
  simulationStateDot.className = 'state-dot is-busy';
  worker.postMessage({ type: 'init', config: cloneConfig(currentConfig), runtime: structuredClone(runtimeConfig) });
}

function showPreflight(after: 'none' | 'play' | 'step' = 'none'): void {
  pendingAfterInit = after;
  updateResourcePanel();
  setRiskBadge(preflightRiskBadge, resourceEstimate.risk);
  preflightSummary.innerHTML = `<p><strong>${escapeHtml(scenarioEntry(currentConfig).name)}</strong>を開始します。</p><p>推定peak <strong>${resourceEstimate.peakGiB.toFixed(3)} GiB</strong>、事前推定 <strong>${escapeHtml(formatDuration(resourceEstimate.estimatedRuntimeSeconds))}</strong>、${resourceEstimate.effectiveComputeWorkers} compute Worker。</p><p>${escapeHtml(resourceEstimate.riskMessage)}</p>`;
  const breakdown = resourceEstimate.breakdown;
  const rows: Array<[string, number]> = [
    ['simulation state', breakdown.simulationStateBytes], ['solver workspace', breakdown.solverWorkspaceBytes],
    ['Worker copies', breakdown.workerCopiesBytes], ['render frame', breakdown.renderFrameBytes],
    ['renderer/UI', breakdown.rendererOverheadBytes], ['diagnostic history', breakdown.diagnosticHistoryBytes],
    ['safety margin', breakdown.safetyMarginBytes],
  ];
  preflightBreakdown.innerHTML = rows.map(([label, bytes]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(formatBytes(bytes))}</dd></div>`).join('');
  preflightWarnings.innerHTML = `<ul>${resourceEstimate.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>`;
  unsafeOverrideWrap.hidden = resourceEstimate.risk !== 'blocked';
  unsafeOverrideCheckbox.checked = false;
  preflightStartButton.disabled = resourceEstimate.risk === 'blocked';
  preflightDialog.showModal();
}

function updateDiagnostics(d: DiagnosticsSnapshot): void {
  const show = (id: string, value: number, digits = 4) => {
    element<HTMLElement>(id).textContent = Number.isFinite(value) ? value.toLocaleString(undefined, { maximumSignificantDigits: digits }) : '—';
  };
  element<HTMLElement>('diagTime').textContent = d.timeLabel;
  element<HTMLElement>('diagStep').textContent = d.step.toLocaleString();
  show('diagDt', d.dtUsed, 4);
  element<HTMLElement>('diagParticles').textContent = d.particleCount.toLocaleString();
  element<HTMLElement>('diagCompute').textContent = `${d.computeMilliseconds.toFixed(2)} ms`;
  element<HTMLElement>('diagWorkers').textContent = workerRuntime ? `${workerRuntime.activeComputeWorkers} compute` : '—';
  show('diagKinetic', d.kineticEnergy);
  show('diagPotential', d.potentialEnergy);
  show('diagInternal', d.internalEnergy);
  show('diagTotal', d.totalEnergy);
  show('diagEnergyError', d.relativeEnergyError, 3);
  show('diagMass', d.totalMass);
  show('diagMassError', d.relativeMassError, 3);
  show('diagCenterOfMassDrift', d.centerOfMassDrift, 3);
  show('diagMomentum', d.momentumMagnitude, 3);
  show('diagAngularMomentum', d.angularMomentumMagnitude, 3);
  show('diagVirial', d.virialRatio, 4);
  show('diagAcceleration', d.maximumAcceleration, 3);
  show('diagDensity', d.maximumDensity, 4);
  show('diagMinDensity', d.minimumDensity, 4);
  show('diagDensityRms', d.densityContrastRms, 4);
  show('diagNeighbors', d.averageNeighbors, 4);
  show('diagMach', d.maximumMachNumber, 4);
  show('diagSmoothing', d.smoothingLength, 4);
  element<HTMLElement>('diagScenarioStatus').textContent = d.scenarioStatus;
  element<HTMLElement>('diagTermination').textContent = d.terminationDescription;
  element<HTMLElement>('diagnosticNote').textContent = d.note;
  element<HTMLElement>('cornerParticleCount').textContent = `${currentConfig.engine === 'mesh' ? 'cells' : 'N'} = ${d.particleCount.toLocaleString()}`;
  element<HTMLElement>('cornerTime').textContent = d.timeLabel;
  element<HTMLElement>('cornerCompute').textContent = `${d.computeMilliseconds.toFixed(1)} ms`;
  measuredBatchTime.textContent = `${d.computeMilliseconds.toFixed(2)} ms / ${currentConfig.stepsPerFrame} step`;
  scenarioMetrics.innerHTML = d.scenarioMetrics.length === 0 ? '' : d.scenarioMetrics.map((metric) => `<div title="${escapeHtml(metric.interpretation ?? '')}"><span>${escapeHtml(metric.label)}</span><strong>${escapeHtml(metric.value)}</strong>${metric.interpretation ? `<small>${escapeHtml(metric.interpretation)}</small>` : ''}</div>`).join('');
}

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  busy = false;
  const message = event.data;
  if (message.type === 'error') {
    setRunning(false);
    simulationStateDot.className = 'state-dot is-error';
    simulationStatus.textContent = `エラー: ${message.message}`;
    console.error(message.stack ?? message.message);
    return;
  }
  currentConfig = sanitizeConfig(message.config);
  workerRuntime = message.runtime;
  lastFrame = message.frame;
  lastDiagnostics = message.diagnostics;
  initialized = true;
  dirty = false;
  renderer.setFrame(message.frame);
  renderColorOptions(message.frame);
  history.push(message.diagnostics);
  if (history.length > 5000) history.shift();
  historyChart.append(message.diagnostics);
  updateDiagnostics(message.diagnostics);
  updateResourcePanel();
  renderConceptAndGuide();
  simulationStateDot.className = running ? 'state-dot is-running' : 'state-dot is-ready';
  simulationStatus.textContent = running ? '計算中' : '初期条件生成完了';
  if (pendingAfterInit !== 'none') {
    const action = pendingAfterInit;
    pendingAfterInit = 'none';
    if (action === 'play') setRunning(true);
    else if (action === 'step') {
      busy = true;
      worker.postMessage({ type: 'step', steps: currentConfig.stepsPerFrame });
    }
    return;
  }
  if (isFinished(message.diagnostics)) {
    setRunning(false);
    simulationStatus.textContent = '終了条件に到達しました。';
    return;
  }
  if (running) window.setTimeout(requestNextBatch, 0);
};

worker.onerror = (event) => {
  busy = false;
  setRunning(false);
  simulationStateDot.className = 'state-dot is-error';
  simulationStatus.textContent = `Worker error: ${event.message}`;
};

function downloadBlob(filename: string, content: BlobPart, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function encodePayload(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodePayload(value: string): unknown {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function csvEscape(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCsv(): void {
  if (history.length === 0) return;
  const headers = ['engine', 'step', 'time', 'timeLabel', 'dtUsed', 'particleCount', 'computeMilliseconds', 'kineticEnergy', 'potentialEnergy', 'internalEnergy', 'totalEnergy', 'relativeEnergyError', 'totalMass', 'relativeMassError', 'centerOfMassDrift', 'momentumMagnitude', 'angularMomentumMagnitude', 'virialRatio', 'maximumAcceleration', 'maximumDensity', 'minimumDensity', 'densityContrastRms', 'averageNeighbors', 'maximumMachNumber', 'smoothingLength', 'scaleFactor', 'redshift', 'scenarioMetrics'];
  const rows = history.map((d) => headers.map((key) => csvEscape(key === 'scenarioMetrics' ? JSON.stringify(d.scenarioMetrics) : (d as unknown as Record<string, unknown>)[key])).join(','));
  downloadBlob(`cosmic-web-simulator-${currentConfig.engine}-${currentConfig.scenario}.csv`, [headers.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}

function reportMarkdown(lab: GuidedLab): string {
  const answers = Array.from(labQuestions.querySelectorAll<HTMLTextAreaElement>('textarea')).map((area, index) => `### 問${index + 1}\n\n${area.value.trim() || '（未記入）'}`).join('\n\n');
  return `# Cosmic Web Simulator 実験記録\n\n- Version: v1.0.0\n- 実験: ${lab.title}\n- Category: ${lab.category}\n- 実施日時: ${new Date().toLocaleString('ja-JP')}\n\n## 到達目標\n\n${lab.objective}\n\n## 設定\n\n\`\`\`json\n${JSON.stringify(currentConfig, null, 2)}\n\`\`\`\n\n## 最終診断\n\n\`\`\`json\n${JSON.stringify(lastDiagnostics, null, 2)}\n\`\`\`\n\n## 観察メモ\n\n- \n\n## 設問への回答\n\n${answers}\n\n## 数値的限界・改善案\n\n- \n`;
}

initializeButton.addEventListener('click', () => showPreflight('none'));
playButton.addEventListener('click', () => {
  if (running) { setRunning(false); return; }
  if (!initialized || dirty) { showPreflight('play'); return; }
  setRunning(true);
});
stepButton.addEventListener('click', () => {
  if (!initialized || dirty) { showPreflight('step'); return; }
  if (busy) return;
  busy = true;
  worker.postMessage({ type: 'step', steps: currentConfig.stepsPerFrame });
});
resetButton.addEventListener('click', () => {
  setRunning(false);
  if (!initialized || dirty) { showPreflight('none'); return; }
  busy = true;
  history = [];
  historyChart.reset();
  worker.postMessage({ type: 'reset' });
});
preflightCancelButton.addEventListener('click', () => { pendingAfterInit = 'none'; preflightDialog.close(); });
preflightStartButton.addEventListener('click', () => {
  if (resourceEstimate.risk === 'blocked' && !unsafeOverrideCheckbox.checked) return;
  runtimeConfig.unsafeMemoryOverride = unsafeOverrideCheckbox.checked;
  preflightDialog.close();
  initializeNow();
});
unsafeOverrideCheckbox.addEventListener('change', () => { preflightStartButton.disabled = resourceEstimate.risk === 'blocked' && !unsafeOverrideCheckbox.checked; });
advancedToggle.addEventListener('change', () => { advanced = advancedToggle.checked; renderConfigForm(); });
document.querySelectorAll<HTMLButtonElement>('.engine-tab[data-engine]').forEach((button) => {
  button.addEventListener('click', () => {
    const engine = button.dataset.engine as EngineKind;
    currentConfig = engine === 'nbody' ? getDefaultNBodyConfig('plummer', 3) : engine === 'sph' ? getDefaultSphConfig('sod-shock', 2) : getDefaultMeshConfig('advected-contact');
    visualization = defaultVisualizationConfig();
    if (engine === 'mesh') visualization = sanitizeVisualizationConfig({ ...visualization, displayMode: 'cells', viewMode: 'xy', showBox: false, showAxes: false });
    markDirty();
    renderAllControls();
  });
});
computeWorkerSelect.addEventListener('change', () => { currentConfig.computeWorkers = Number(computeWorkerSelect.value); markDirty(); renderAllControls(); });
systemMemoryInput.addEventListener('change', () => {
  const value = Number(systemMemoryInput.value);
  runtimeConfig.systemMemoryGiB = Number.isFinite(value) && value > 0 ? value : null;
  runtimeConfig.memorySource = runtimeConfig.systemMemoryGiB === null ? 'unknown' : 'manual';
  updateResourcePanel();
});
useDetectedMemoryButton.addEventListener('click', () => {
  runtimeConfig.systemMemoryGiB = hardwareProfile.browserDeviceMemoryGiB;
  runtimeConfig.memorySource = hardwareProfile.browserDeviceMemoryGiB === null ? 'unknown' : 'browser';
  updateResourcePanel();
});
measureMemoryButton.addEventListener('click', async () => {
  actualMemory.textContent = '計測中…';
  const result = await measureCurrentAppMemoryBytes();
  measuredMemoryBytes = result?.bytes ?? null;
  measuredMemoryScope = result?.scope ?? null;
  updateResourcePanel();
});

function updateVisualizationFromControls(): void {
  visualization = sanitizeVisualizationConfig({
    ...visualization,
    viewMode: viewModeSelect.value as VisualizationConfig['viewMode'],
    displayMode: displayModeSelect.value as VisualizationConfig['displayMode'],
    colorChannel: colorChannelSelect.value as ColorChannel,
    pointSize: Number(pointSizeInput.value), showBox: showBoxCheckbox.checked, showAxes: showAxesCheckbox.checked,
    showVelocityVectors: showVectorsCheckbox.checked, vectorScale: Number(vectorScaleInput.value),
    renderParticleLimit: Number(renderParticleLimitInput.value), densityResolution: Number(densityResolutionInput.value),
    backgroundTrail: Number(trailInput.value),
  });
  renderer.setVisualization(visualization);
  updateResourcePanel();
}
[viewModeSelect, displayModeSelect, colorChannelSelect, pointSizeInput, showBoxCheckbox, showAxesCheckbox, showVectorsCheckbox, vectorScaleInput, renderParticleLimitInput, densityResolutionInput, trailInput].forEach((control) => control.addEventListener('change', updateVisualizationFromControls));
pointSizeInput.addEventListener('input', updateVisualizationFromControls);
vectorScaleInput.addEventListener('input', updateVisualizationFromControls);
trailInput.addEventListener('input', updateVisualizationFromControls);
cameraResetButton.addEventListener('click', () => renderer.resetCamera());
historyMetricSelect.addEventListener('change', () => historyChart.setMetric(historyMetricSelect.value as HistoryMetric));

guidedLabSelect.addEventListener('change', () => { selectedLabId = guidedLabSelect.value; renderGuidedLab(); });
loadLabButton.addEventListener('click', () => {
  const lab = findGuidedLab(selectedLabId);
  currentConfig = sanitizeConfig(lab.createConfig());
  visualization = sanitizeVisualizationConfig({ ...defaultVisualizationConfig(), ...(lab.visualization ?? {}) });
  markDirty();
  renderAllControls();
  simulationStatus.textContent = `guided lab「${lab.title}」の推奨設定を読み込みました。`;
});
exportReportButton.addEventListener('click', () => {
  const lab = findGuidedLab(selectedLabId);
  downloadBlob(`cws-lab-${lab.id}.md`, reportMarkdown(lab), 'text/markdown;charset=utf-8');
});

exportConfigButton.addEventListener('click', () => downloadBlob('cosmic-web-simulator-config.json', JSON.stringify({ version: '1.0.0', config: currentConfig, visualization }, null, 2), 'application/json'));
exportCsvButton.addEventListener('click', exportCsv);
exportPngButton.addEventListener('click', () => renderer.exportPng(`cws-${currentConfig.engine}-${currentConfig.scenario}.png`));
shareLinkButton.addEventListener('click', async () => {
  const url = new URL(window.location.href);
  url.hash = `config=${encodePayload({ config: currentConfig, visualization, lab: selectedLabId })}`;
  try { await navigator.clipboard.writeText(url.toString()); simulationStatus.textContent = '共有URLをクリップボードへコピーしました。'; }
  catch { window.prompt('共有URL', url.toString()); }
});
importConfigInput.addEventListener('change', async () => {
  const file = importConfigInput.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text()) as { config?: SimulationConfig; visualization?: Partial<VisualizationConfig>; lab?: string } | SimulationConfig;
    const candidate = 'config' in parsed && parsed.config ? parsed.config : parsed as SimulationConfig;
    currentConfig = sanitizeConfig(candidate);
    if ('visualization' in parsed && parsed.visualization) visualization = sanitizeVisualizationConfig(parsed.visualization, visualization);
    if ('lab' in parsed && typeof parsed.lab === 'string') selectedLabId = parsed.lab;
    markDirty();
    renderAllControls();
  } catch (error) {
    simulationStatus.textContent = `設定読込エラー: ${error instanceof Error ? error.message : String(error)}`;
  } finally { importConfigInput.value = ''; }
});

function loadFromHash(): void {
  const match = window.location.hash.match(/^#config=(.+)$/);
  if (!match?.[1]) return;
  try {
    const parsed = decodePayload(match[1]) as { config: SimulationConfig; visualization?: Partial<VisualizationConfig>; lab?: string };
    currentConfig = sanitizeConfig(parsed.config);
    if (parsed.visualization) visualization = sanitizeVisualizationConfig(parsed.visualization);
    if (parsed.lab) selectedLabId = parsed.lab;
  } catch (error) {
    console.warn('共有URLの設定を読み込めませんでした。', error);
  }
}

window.addEventListener('beforeunload', () => worker.postMessage({ type: 'dispose' }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) {
    setRunning(false);
    simulationStatus.textContent = 'タブが非表示になったため自動停止しました。';
  }
});

loadFromHash();
runtimeConfig = defaultRuntimeConfig(hardwareProfile, currentConfig);
renderAllControls();
renderGuidedLab();
updateResourcePanel();
