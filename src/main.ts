import {
  COSMOLOGY_PARTICLE_SIDES,
  N_BODY_SCENARIOS,
  SPH_SCENARIOS,
  automaticPmGridSize,
  cloneConfig,
  defaultVisualizationConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
  sanitizeConfig,
  sanitizeVisualizationConfig,
} from './core/config.js';
import {
  cosmologicalParticleMassMsunH,
  getCosmologyPreset,
  listCosmologyPresets,
  omegaCurvature,
} from './core/cosmology.js';
import {
  bytesToGiB,
  bytesToMiB,
  defaultRuntimeConfig,
  detectHardwareProfile,
  estimateResources,
  measureCurrentAppMemoryBytes,
  maximumUsefulComputeWorkers,
  recommendedComputeWorkers,
  resolveComputeWorkers,
  sanitizeRuntimeConfig,
} from './core/resources.js';
import type {
  ColorChannel,
  DiagnosticsSnapshot,
  Dimension,
  EngineKind,
  NBodyConfig,
  NBodyScenario,
  ResourceEstimate,
  RuntimeConfig,
  SimulationConfig,
  SimulationFrame,
  SphConfig,
  SphScenario,
  VisualizationConfig,
  WorkerRequest,
  WorkerResponse,
  WorkerRuntimeInfo,
} from './core/types.js';
import { HistoryChart, type HistoryMetric } from './render/historyChart.js';
import { ParticleRenderer } from './render/renderer.js';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Required element #${id} was not found.`);
  return found as T;
}

const configForm = element<HTMLDivElement>('configForm');
const scenarioDescription = element<HTMLDivElement>('scenarioDescription');
const performanceWarning = element<HTMLDivElement>('performanceWarning');
const initializeButton = element<HTMLButtonElement>('initializeButton');
const playButton = element<HTMLButtonElement>('playButton');
const stepButton = element<HTMLButtonElement>('stepButton');
const resetButton = element<HTMLButtonElement>('resetButton');
const simulationStatus = element<HTMLSpanElement>('simulationStatus');
const simulationStateDot = element<HTMLSpanElement>('simulationStateDot');
const advancedToggle = element<HTMLInputElement>('advancedToggle');
const engineBadge = element<HTMLSpanElement>('engineBadge');
const viewerScenarioTitle = element<HTMLElement>('viewerScenarioTitle');
const viewerScenarioSubtitle = element<HTMLElement>('viewerScenarioSubtitle');
const viewModeSelect = element<HTMLSelectElement>('viewModeSelect');
const colorChannelSelect = element<HTMLSelectElement>('colorChannelSelect');
const pointSizeInput = element<HTMLInputElement>('pointSizeInput');
const showBoxCheckbox = element<HTMLInputElement>('showBoxCheckbox');
const showAxesCheckbox = element<HTMLInputElement>('showAxesCheckbox');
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
const resourceRamPercent = element<HTMLElement>('resourceRamPercent');
const resourceHeapPercent = element<HTMLElement>('resourceHeapPercent');
const resourceCpuPercent = element<HTMLElement>('resourceCpuPercent');
const resourceInteractions = element<HTMLElement>('resourceInteractions');
const resourceComplexity = element<HTMLElement>('resourceComplexity');
const resourceActiveWorkers = element<HTMLElement>('resourceActiveWorkers');
const actualMemory = element<HTMLElement>('actualMemory');
const resourceMeterFill = element<HTMLElement>('resourceMeterFill');
const resourceRiskMessage = element<HTMLElement>('resourceRiskMessage');
const resourceNotes = element<HTMLUListElement>('resourceNotes');
const hardwareLogical = element<HTMLElement>('hardwareLogical');
const hardwareMemory = element<HTMLElement>('hardwareMemory');
const jsHeapLimit = element<HTMLElement>('jsHeapLimit');
const isolationStatus = element<HTMLElement>('isolationStatus');
const renderParticleLimitInput = element<HTMLInputElement>('renderParticleLimitInput');
const preflightDialog = element<HTMLDialogElement>('preflightDialog');
const preflightSummary = element<HTMLDivElement>('preflightSummary');
const preflightBreakdown = element<HTMLDListElement>('preflightBreakdown');
const preflightWarnings = element<HTMLDivElement>('preflightWarnings');
const preflightRiskBadge = element<HTMLElement>('preflightRiskBadge');
const unsafeOverrideWrap = element<HTMLElement>('unsafeOverrideWrap');
const unsafeOverrideCheckbox = element<HTMLInputElement>('unsafeOverrideCheckbox');
const preflightCancelButton = element<HTMLButtonElement>('preflightCancelButton');
const preflightStartButton = element<HTMLButtonElement>('preflightStartButton');

const renderer = new ParticleRenderer(
  element<HTMLCanvasElement>('particleCanvas'),
  element<HTMLElement>('particleTooltip'),
  defaultVisualizationConfig(),
);
const historyChart = new HistoryChart(element<HTMLCanvasElement>('historyCanvas'));

let currentConfig: SimulationConfig = getDefaultNBodyConfig('plummer', 3);
let visualization: VisualizationConfig = defaultVisualizationConfig();
const hardwareProfile = detectHardwareProfile();
let runtimeConfig: RuntimeConfig = defaultRuntimeConfig(hardwareProfile, currentConfig);
let currentResourceEstimate: ResourceEstimate = estimateResources(
  currentConfig,
  runtimeConfig,
  hardwareProfile,
  visualization,
);
let lastWorkerRuntime: WorkerRuntimeInfo | null = null;
let currentMeasuredMemoryBytes: number | null = null;
let currentMeasuredMemoryScope: 'page-and-workers' | 'main-js-heap' | null = null;
let initialized = false;
let running = false;
let workerBusy = false;
let lastDiagnostics: DiagnosticsSnapshot | null = null;
let diagnosticHistory: DiagnosticsSnapshot[] = [];
let advanced = false;
let dirty = true;
let pendingAfterInitialization: 'none' | 'play' | 'step' = 'none';

const worker = new Worker(new URL('./workers/simulation.worker.js', import.meta.url), { type: 'module' });

function scenarioList(config: SimulationConfig) {
  return config.engine === 'nbody' ? N_BODY_SCENARIOS : SPH_SCENARIOS;
}

function scenarioInfo(config: SimulationConfig) {
  return scenarioList(config).find((entry) => entry.key === config.scenario) ?? scenarioList(config)[0];
}

function option(value: string, label: string, selected: boolean, disabled = false): string {
  return `<option value="${value}"${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}>${label}</option>`;
}

function formatPercent(value: number | null, digits = 1): string {
  return value === null || !Number.isFinite(value) ? '取得不可' : `${value.toFixed(digits)}%`;
}

function formatMemoryBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '取得不可';
  if (bytes >= 0.1 * 1024 ** 3) return `${bytesToGiB(bytes).toFixed(2)} GiB`;
  return `${bytesToMiB(bytes).toFixed(1)} MiB`;
}

function riskLabel(risk: ResourceEstimate['risk']): string {
  switch (risk) {
    case 'low': return 'LOW';
    case 'moderate': return 'MODERATE';
    case 'high': return 'HIGH';
    case 'blocked': return 'BLOCKED';
  }
}

function setRiskBadge(element: HTMLElement, risk: ResourceEstimate['risk']): void {
  element.dataset.risk = risk;
  element.textContent = riskLabel(risk);
}

function syncRuntimeWorkerSelection(): void {
  const requestedComputeWorkers =
    currentConfig.engine === 'nbody' && currentConfig.solver === 'particle-mesh'
      ? 1
      : resolveComputeWorkers(currentConfig, hardwareProfile.logicalProcessors);
  runtimeConfig = sanitizeRuntimeConfig(
    {
      ...runtimeConfig,
      requestedComputeWorkers,
    },
    hardwareProfile,
    currentConfig,
  );
}

function renderWorkerOptions(): void {
  if (currentConfig.engine === 'nbody' && currentConfig.solver === 'particle-mesh') {
    computeWorkerSelect.innerHTML = '<option value="1" selected>1 compute Worker（FFT PM固定）</option>';
    computeWorkerSelect.disabled = true;
    computeWorkerSelect.title = '現在のParticle–Mesh FFTはcoordinator Worker内で実行します。';
    return;
  }

  computeWorkerSelect.disabled = false;
  computeWorkerSelect.title = '';
  const recommended = recommendedComputeWorkers(currentConfig, hardwareProfile.logicalProcessors);
  const maximum = Math.max(
    1,
    Math.min(16, hardwareProfile.logicalProcessors, maximumUsefulComputeWorkers(currentConfig)),
  );
  const options = [`<option value="0"${currentConfig.computeWorkers === 0 ? ' selected' : ''}>Auto（推奨 ${recommended}）</option>`];
  for (let value = 1; value <= maximum; value += 1) {
    options.push(`<option value="${value}"${currentConfig.computeWorkers === value ? ' selected' : ''}>${value} compute Worker${value > 1 ? 's' : ''}</option>`);
  }
  computeWorkerSelect.innerHTML = options.join('');
}

function updateResourcePanel(): void {
  syncRuntimeWorkerSelection();
  currentResourceEstimate = estimateResources(currentConfig, runtimeConfig, hardwareProfile, visualization);
  renderWorkerOptions();

  hardwareLogical.textContent = `${hardwareProfile.logicalProcessors} threads*`;
  hardwareMemory.textContent = hardwareProfile.browserDeviceMemoryGiB === null
    ? '非公開'
    : `約 ${hardwareProfile.browserDeviceMemoryGiB.toFixed(1)} GiB`;
  jsHeapLimit.textContent = formatMemoryBytes(hardwareProfile.jsHeapLimitBytes);
  isolationStatus.textContent = hardwareProfile.crossOriginIsolated ? '有効' : '通常';
  systemMemoryInput.value = runtimeConfig.systemMemoryGiB === null ? '' : String(runtimeConfig.systemMemoryGiB);
  systemMemoryInput.title = runtimeConfig.memorySource === 'manual'
    ? '手入力した搭載RAM容量です。'
    : 'ブラウザが公開した概算RAM容量です。必要なら実搭載量へ補正してください。';
  useDetectedMemoryButton.disabled = hardwareProfile.browserDeviceMemoryGiB === null;

  resourcePeak.textContent = `${currentResourceEstimate.peakGiB.toFixed(3)} GiB`;
  resourceRamPercent.textContent = formatPercent(currentResourceEstimate.memoryPercent);
  resourceHeapPercent.textContent = formatPercent(currentResourceEstimate.heapPercent);
  resourceCpuPercent.textContent = `${currentResourceEstimate.effectiveComputeWorkers}/${currentResourceEstimate.logicalProcessors} (${currentResourceEstimate.theoreticalThreadSharePercent.toFixed(0)}%*)`;
  resourceInteractions.textContent = currentResourceEstimate.estimatedInteractionsPerStep.toLocaleString(undefined, { maximumFractionDigits: 0 });
  resourceComplexity.textContent = currentResourceEstimate.complexityLabel;
  const plannedTotalWebWorkers =
    currentResourceEstimate.effectiveComputeWorkers > 1
      ? currentResourceEstimate.effectiveComputeWorkers + 1
      : 1;
  resourceActiveWorkers.textContent = lastWorkerRuntime
    ? `${lastWorkerRuntime.activeComputeWorkers} compute / ${lastWorkerRuntime.totalWebWorkers} total`
    : `${currentResourceEstimate.effectiveComputeWorkers} compute / ${plannedTotalWebWorkers} total planned`;
  actualMemory.textContent = currentMeasuredMemoryBytes === null
    ? '未計測'
    : `${formatMemoryBytes(currentMeasuredMemoryBytes)} (${currentMeasuredMemoryScope === 'page-and-workers' ? 'page+workers' : 'main heap'})`;
  element<HTMLElement>('diagEstimatedMemory').textContent = `${currentResourceEstimate.peakGiB.toFixed(3)} GiB`;
  element<HTMLElement>('diagActualMemory').textContent = currentMeasuredMemoryBytes === null ? '—' : formatMemoryBytes(currentMeasuredMemoryBytes);

  const meterValue = currentResourceEstimate.memoryPercent ?? currentResourceEstimate.heapPercent ?? 0;
  resourceMeterFill.style.width = `${Math.max(0, Math.min(100, meterValue))}%`;
  setRiskBadge(resourceRiskBadge, currentResourceEstimate.risk);
  resourceRiskMessage.textContent = currentResourceEstimate.riskMessage;
  resourceNotes.innerHTML = currentResourceEstimate.notes.map((note) => `<li>${note}</li>`).join('');
}

async function measureApplicationMemory(): Promise<void> {
  measureMemoryButton.disabled = true;
  measureMemoryButton.textContent = '計測中…';
  try {
    const measurement = await measureCurrentAppMemoryBytes();
    if (!measurement) {
      currentMeasuredMemoryBytes = null;
      currentMeasuredMemoryScope = null;
      actualMemory.textContent = 'このブラウザでは取得不可';
      element<HTMLElement>('diagActualMemory').textContent = '取得不可';
      return;
    }
    currentMeasuredMemoryBytes = measurement.bytes;
    currentMeasuredMemoryScope = measurement.scope;
    updateResourcePanel();
  } finally {
    measureMemoryButton.disabled = false;
    measureMemoryButton.textContent = '現在のアプリメモリを計測';
  }
}

interface NumberFieldOptions {
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  wide?: boolean;
  advanced?: boolean;
  disabled?: boolean;
  title?: string | undefined;
}

function numberField(label: string, path: string, value: number, options: NumberFieldOptions = {}): string {
  const classes = ['form-field'];
  if (options.wide) classes.push('form-field--wide');
  if (options.advanced) classes.push('form-field--advanced');
  const input = `<input type="number" data-path="${path}" data-value-kind="number" value="${Number.isFinite(value) ? value : 0}"${
    options.min !== undefined ? ` min="${options.min}"` : ''
  }${options.max !== undefined ? ` max="${options.max}"` : ''}${options.step !== undefined ? ` step="${options.step}"` : ''}${
    options.disabled ? ' disabled' : ''
  }>`;
  return `<div class="${classes.join(' ')}"${options.title ? ` title="${options.title}"` : ''}><label>${label}</label>${
    options.unit ? `<div class="unit-input">${input}<span>${options.unit}</span></div>` : input
  }</div>`;
}

interface SelectFieldOptions {
  wide?: boolean;
  advanced?: boolean;
  disabled?: boolean;
  title?: string | undefined;
  valueKind?: 'string' | 'number';
}

function selectField(
  label: string,
  path: string,
  value: string | number,
  optionsHtml: string,
  options: SelectFieldOptions = {},
): string {
  const classes = ['form-field'];
  if (options.wide) classes.push('form-field--wide');
  if (options.advanced) classes.push('form-field--advanced');
  return `<div class="${classes.join(' ')}"${options.title ? ` title="${options.title}"` : ''}><label>${label}</label><select data-path="${path}" data-value-kind="${options.valueKind ?? 'string'}"${
    options.disabled ? ' disabled' : ''
  } data-current="${String(value)}">${optionsHtml}</select></div>`;
}

function checkboxField(label: string, path: string, checked: boolean, advancedField = false): string {
  return `<div class="form-field${advancedField ? ' form-field--advanced' : ''}"><label>${label}</label><label class="checkbox-field"><input type="checkbox" data-path="${path}" data-value-kind="boolean"${
    checked ? ' checked' : ''
  }><span>${checked ? 'ON' : 'OFF'}</span></label></div>`;
}

function readoutField(label: string, value: string, wide = false): string {
  return `<div class="form-field${wide ? ' form-field--wide' : ''}"><label>${label}</label><div class="form-readout">${value}</div></div>`;
}

function formSubheading(label: string): string {
  return `<div class="form-subheading">${label}</div>`;
}

function renderCommonFields(config: SimulationConfig): string {
  const scenarios = scenarioList(config);
  const cosmology = config.engine === 'nbody' && config.scenario === 'cosmology';
  const ring = config.engine === 'nbody' && config.scenario === 'planetesimal-ring';
  const fixedCount = config.engine === 'nbody' && (config.scenario === 'two-body' || config.scenario === 'figure-eight');
  const timeUnit = cosmology ? 'Δa' : 'code';
  const fields: string[] = [
    selectField(
      '問題設定',
      'scenario',
      config.scenario,
      scenarios.map((entry) => option(entry.key, entry.name, entry.key === config.scenario)).join(''),
      { wide: true },
    ),
    selectField(
      '計算次元',
      'dimension',
      config.dimension,
      option('2', '2D', config.dimension === 2) + option('3', '3D', config.dimension === 3),
      {
        disabled: cosmology,
        title: cosmology ? '宇宙論モードは3次元の基本周期boxとして計算します。表示はXY/XZ/YZへ射影できます。' : undefined,
        valueKind: 'number',
      },
    ),
  ];

  if (cosmology) {
    const side = config.cosmologyParticlesPerAxis;
    fields.push(
      selectField(
        '粒子格子 n / axis',
        'cosmologyParticlesPerAxis',
        side,
        COSMOLOGY_PARTICLE_SIDES.map((candidate) =>
          option(String(candidate), `${candidate}³ = ${(candidate ** 3).toLocaleString()} particles`, candidate === side),
        ).join(''),
        {
          wide: true,
          valueKind: 'number',
          title: '宇宙論モードでは各軸n個のLagrangian格子からN=n³個の等質量macro-particleを生成します。',
        },
      ),
      readoutField('実粒子数 N', `${side}³ = ${(side ** 3).toLocaleString()}`),
    );
  } else {
    fields.push(numberField('粒子数（目標）', 'particleCount', config.particleCount, {
      min: 2,
      max: config.engine === 'nbody' ? 100000 : 50000,
      step: 1,
      disabled: fixedCount,
      title: fixedCount ? 'この初期条件では粒子数が固定です。' : undefined,
    }));
  }

  fields.push(
    numberField('box / 表示範囲', 'boxSize', config.boxSize, {
      min: 0.001,
      step: 0.1,
      unit: cosmology ? 'Mpc/h' : 'unit',
      title: cosmology
        ? '表示する基本周期boxの一辺。隣接する複製boxは描画しません。境界を越えた粒子は反対側へwrapされます。'
        : undefined,
    }),
    numberField(cosmology ? 'scale factor刻み' : '最大時間刻み', 'timeStep', config.timeStep, {
      min: 1e-7,
      step: cosmology ? 0.001 : 0.0001,
      unit: timeUnit,
    }),
  );
  if (!cosmology && !ring) {
    fields.push(numberField('終了時刻 t_end', 'endTime', config.endTime, {
      min: 1e-6,
      step: 0.1,
      unit: 'code',
      title: 'この時刻で通常停止します。最大step数は異常に長い実行を防ぐ安全上限です。',
    }));
  }
  fields.push(
    numberField('乱数seed', 'seed', config.seed, { step: 1 }),
    selectField(
      '境界条件',
      'boundary',
      config.boundary,
      option('open', 'Open', config.boundary === 'open') +
        option('periodic', 'Periodic', config.boundary === 'periodic') +
        option('reflecting', 'Reflecting', config.boundary === 'reflecting', config.engine === 'nbody'),
      {
        advanced: true,
        disabled: cosmology,
        title: cosmology
          ? '宇宙論モードはperiodic固定です。画面には基本boxを1個だけ表示します。'
          : undefined,
      },
    ),
    numberField('1画面あたりstep', 'stepsPerFrame', config.stepsPerFrame, { min: 1, max: 100, step: 1, advanced: true }),
    numberField('最大step数（安全上限）', 'maxSteps', config.maxSteps, { min: 1, step: 1000, advanced: true }),
  );
  return fields.join('');
}

function renderNBodyFields(config: NBodyConfig): string {
  const periodic = config.boundary === 'periodic' || config.scenario === 'cosmology';
  const collisional = config.regime === 'collisional';
  const cosmology = config.scenario === 'cosmology';
  const particleMeshCompatible =
    periodic &&
    ((config.dimension === 3 && config.gravityLaw === 'newton-3d') ||
      (config.dimension === 2 && config.gravityLaw === 'poisson-2d-log'));
  const gravityLawOptions =
    option('newton-3d', config.dimension === 2 ? '3D Newton重力を平面拘束' : '3D Newton重力', config.gravityLaw === 'newton-3d') +
    option('poisson-2d-log', '真の2D Poisson（log Φ）', config.gravityLaw === 'poisson-2d-log', config.dimension === 3);
  let html = formSubheading('GRAVITY');
  html += selectField('重力モデル', 'gravityLaw', config.gravityLaw, gravityLawOptions, {
    wide: true,
    disabled: cosmology,
    title: cosmology ? '3次元Newtonian Poisson方程式へ固定します。' : undefined,
  });
  html += selectField(
    '重力solver',
    'solver',
    config.solver,
    option('direct', 'Direct O(N²)', config.solver === 'direct') +
      option('barnes-hut', 'Barnes–Hut tree', config.solver === 'barnes-hut', periodic || collisional) +
      option('particle-mesh', 'Particle–Mesh（CIC + periodic FFT）', config.solver === 'particle-mesh', !particleMeshCompatible || collisional),
    {
      disabled: cosmology,
      title: cosmology
        ? '宇宙論モードは平均密度を差し引けるperiodic Particle–Meshへ固定します。'
        : collisional
          ? 'collisional modeでは近接遭遇をtree/mesh近似せずdirect summationを使用します。'
          : periodic
            ? 'Periodic境界ではDirect minimum-imageまたはParticle–Meshを選べます。'
            : 'Barnes–HutはOpen境界、Particle–MeshはPeriodic境界で利用できます。',
    },
  );

  if (config.solver === 'particle-mesh') {
    if (cosmology) {
      html += selectField(
        'PM mesh決定',
        'pmGridMode',
        config.pmGridMode,
        option('auto', 'Auto：Nmesh = 粒子格子n', config.pmGridMode === 'auto') +
          option('manual', 'Manual', config.pmGridMode === 'manual'),
        {
          wide: true,
          title: 'Autoでは初期粒子格子の1間隔につきPM cellを1個置きます。radix-2 FFTのため8/16/32/64の2の累乗を使います。',
        },
      );
      if (config.pmGridMode === 'auto') {
        const automatic = automaticPmGridSize(config.cosmologyParticlesPerAxis);
        html += readoutField(
          '自動mesh',
          `${automatic}³ = ${(automatic ** 3).toLocaleString()} cells（cell幅 ${(config.boxSize / automatic).toFixed(3)} Mpc/h）`,
          true,
        );
      } else {
        html += numberField('PM mesh / axis', 'pmGridSize', config.pmGridSize, {
          min: 8,
          max: 64,
          step: 8,
          title: '2の累乗へ丸めます。Nmeshを増やすと力の空間分解能は上がりますが、3D作業メモリとFFT時間はNmesh³で急増します。',
        });
      }
    } else {
      html += numberField('PM mesh / axis', 'pmGridSize', config.pmGridSize, {
        min: 8,
        max: config.dimension === 3 ? 64 : 256,
        step: 8,
        title: `2の累乗へ丸めます。総cell数はmesh^${config.dimension}で増えます。`,
      });
    }
  }

  if (config.solver !== 'particle-mesh') {
    html += numberField('softening ε', 'softening', config.softening, { min: 0, step: 0.001 });
  } else {
    html += readoutField('力の代表分解能', `PM cell幅 ≈ ${(config.boxSize / config.pmGridSize).toFixed(4)}`);
  }
  if (config.solver === 'barnes-hut') {
    html += numberField('opening angle θ', 'openingAngle', config.openingAngle, { min: 0.1, max: 2, step: 0.05, advanced: true });
  }

  if (!cosmology) {
    html += checkboxField('adaptive global dt', 'adaptiveTimeStep', config.adaptiveTimeStep, !collisional);
    if (config.adaptiveTimeStep) {
      html += numberField('時間刻み係数 η', 'timeStepEta', config.timeStepEta, {
        min: 0.0001,
        max: 1,
        step: 0.005,
        advanced: !collisional,
        title: 'dt ≤ sqrt(2 η l / |a|max) のglobal criterionを使用します。',
      });
    }
    html += numberField('重力定数 G', 'gravityConstant', config.gravityConstant, { min: 0, step: 0.1, advanced: true });
    html += selectField(
      '重力学的レジーム',
      'regime',
      config.regime,
      option('collisionless', 'Collisionless', config.regime === 'collisionless') +
        option('collisional', 'Collisional / relaxation', config.regime === 'collisional'),
      { advanced: true },
    );
    html += selectField(
      '物理的接触',
      'contactModel',
      config.contactModel,
      option('none', 'なし', config.contactModel === 'none') + option('merge', '完全合体', config.contactModel === 'merge'),
      { advanced: config.scenario !== 'planetesimal-ring' },
    );
    if (config.contactModel === 'merge') {
      html += numberField('粒子半径', 'collisionRadius', config.collisionRadius, {
        min: 0,
        step: 0.001,
        advanced: config.scenario !== 'planetesimal-ring',
        title: '中心間距離が粒子半径の和（同一半径なので2R）以下になると完全非弾性合体します。',
      });
    }
  }

  if (config.scenario === 'plummer') {
    html += numberField('初期 2K/|U|', 'targetVirialRatio', config.targetVirialRatio, { min: 0, max: 3, step: 0.05, advanced: true });
  }
  if (config.scenario === 'planetesimal-ring') {
    html += formSubheading('RING END CONDITION');
    html += numberField('終了する基準軌道数', 'ringOrbitCount', config.ringOrbitCount, {
      min: 0.1,
      max: 1000,
      step: 1,
      title: 'M*=1、r=1の円軌道周期を基準にします。外側粒子の公転回数ではありません。',
    });
    html += readoutField('対応する終了時刻', `t_end = ${config.endTime.toFixed(3)}`);
    html += readoutField('合体停止条件', '指定軌道数で停止（全粒子が合体するまで自動延長しない）', true);
  }
  if (config.scenario === 'galaxy-encounter') {
    const initialSeparation = Math.min(6, 0.3 * config.boxSize);
    html += formSubheading('ENCOUNTER PRESET');
    html += readoutField('初期核間距離', initialSeparation.toFixed(3));
    html += readoutField('目標近点', '約 0.55（円盤同士が大きく重なる近接通過）', true);
    html += readoutField('終了', `t=${config.endTime.toFixed(3)}で停止。核間距離もライブ表示`, true);
  }

  if (cosmology) {
    const presets = listCosmologyPresets();
    const particleMass = cosmologicalParticleMassMsunH(config.boxSize, config.particleCount, config.cosmology);
    html += formSubheading('PERIODIC COMOVING MODE');
    html += selectField(
      '宇宙論preset',
      'cosmology.preset',
      config.cosmology.preset,
      presets.map((preset) => option(preset.key, preset.name, preset.key === config.cosmology.preset)).join(''),
      { wide: true },
    );
    html += numberField('initial redshift', 'initialRedshift', config.initialRedshift, { min: 0, step: 1 });
    html += numberField('final redshift', 'finalRedshift', config.finalRedshift, { min: -0.9, step: 0.1 });
    html += numberField('power振幅 ×', 'powerSpectrumAmplitudeScale', config.powerSpectrumAmplitudeScale, {
      min: 0.05,
      max: 5,
      step: 0.05,
      title: 'presetのσ₈に掛ける教材用倍率です。1で入力σ₈を使います。',
    });
    html += readoutField('macro-particle質量', `${particleMass.toExponential(3)} Msun/h`, true);
    html += numberField('H₀', 'cosmology.H0', config.cosmology.H0, { min: 1, step: 0.1, unit: 'km/s/Mpc', advanced: true });
    html += numberField('Ωm', 'cosmology.omegaM', config.cosmology.omegaM, { min: 0, step: 0.001, advanced: true });
    html += numberField('Ωb', 'cosmology.omegaB', config.cosmology.omegaB, { min: 0, step: 0.0001, advanced: true });
    html += numberField('ΩΛ', 'cosmology.omegaLambda', config.cosmology.omegaLambda, { min: 0, step: 0.001, advanced: true });
    html += numberField('σ₈', 'cosmology.sigma8', config.cosmology.sigma8, { min: 0, step: 0.001, advanced: true });
    html += numberField('nₛ', 'cosmology.ns', config.cosmology.ns, { min: 0, step: 0.001, advanced: true });
    html += numberField('WDM mass', 'cosmology.warmDarkMatterMassKeV', config.cosmology.warmDarkMatterMassKeV ?? 0, {
      min: 0,
      step: 0.1,
      unit: 'keV',
      advanced: true,
      title: '0はCDM。WDMは初期power spectrumの小スケールtransfer suppressionとして扱います。既定box/meshでは2 keV cutoffを十分解像できない場合があります。',
    });
    html += readoutField('Ωk（自動計算）', omegaCurvature(config.cosmology).toFixed(4));
  }
  return html;
}

function renderSphFields(config: SphConfig): string {
  let html = formSubheading('SPH HYDRODYNAMICS');
  html += numberField('断熱指数 γ', 'gamma', config.gamma, { min: 1.01, step: 0.01 });
  html += numberField('smoothing length h', 'smoothingLength', config.smoothingLength, {
    min: 0,
    step: 0.001,
    title: '0で初期粒子間隔から自動設定します。',
  });
  html += numberField('CFL係数', 'cfl', config.cfl, { min: 0.01, max: 1, step: 0.01 });
  html += checkboxField('自己重力', 'selfGravity', config.selfGravity);
  html += numberField('人工粘性 α', 'viscosityAlpha', config.viscosityAlpha, { min: 0, step: 0.1, advanced: true });
  html += numberField('人工粘性 β', 'viscosityBeta', config.viscosityBeta, { min: 0, step: 0.1, advanced: true });
  html += numberField('重力定数 G', 'gravityConstant', config.gravityConstant, { min: 0, step: 0.1, advanced: true });
  html += numberField('重力softening', 'gravitySoftening', config.gravitySoftening, { min: 0, step: 0.001, advanced: true });
  html += numberField('内部E floor', 'minimumInternalEnergy', config.minimumInternalEnergy, { min: 0, step: 0.00001, advanced: true });
  return html;
}

function renderConfigForm(): void {
  configForm.classList.toggle('is-advanced', advanced);
  configForm.innerHTML = renderCommonFields(currentConfig) +
    (currentConfig.engine === 'nbody' ? renderNBodyFields(currentConfig) : renderSphFields(currentConfig));

  configForm.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-path]').forEach((control) => {
    control.addEventListener('change', () => handleConfigControl(control));
  });
  updateContextText();
  updatePerformanceWarning();
  updateResourcePanel();
}

function getPathValue(target: object, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => {
    if (typeof value !== 'object' || value === null) return undefined;
    return (value as Record<string, unknown>)[key];
  }, target);
}

function setPathValue(target: object, path: string, value: unknown): void {
  const keys = path.split('.');
  let cursor = target as Record<string, unknown>;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const key = keys[i];
    if (!key) continue;
    const next = cursor[key];
    if (typeof next !== 'object' || next === null) cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  const finalKey = keys.at(-1);
  if (finalKey) cursor[finalKey] = value;
}

function handleConfigControl(control: HTMLInputElement | HTMLSelectElement): void {
  const path = control.dataset.path;
  if (!path) return;
  const previousScenario = currentConfig.scenario;
  const previousDimension = currentConfig.dimension;
  let value: unknown;
  if (control.dataset.valueKind === 'boolean' && control instanceof HTMLInputElement) value = control.checked;
  else if (control.dataset.valueKind === 'number') value = Number(control.value);
  else value = control.value;

  if (path === 'scenario') {
    const seed = currentConfig.seed;
    const dimension = currentConfig.dimension;
    const computeWorkers = currentConfig.computeWorkers;
    currentConfig =
      currentConfig.engine === 'nbody'
        ? getDefaultNBodyConfig(value as NBodyScenario, dimension)
        : getDefaultSphConfig(value as SphScenario, dimension);
    currentConfig.seed = seed;
    currentConfig.computeWorkers = computeWorkers;
    if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'cosmology') {
      visualization.viewMode = 'xy';
      visualization.colorChannel = 'density';
      visualization.pointSize = 2.2;
      historyMetricSelect.value = 'densityContrastRms';
      historyChart.setMetric('densityContrastRms');
    } else if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'galaxy-encounter') {
      visualization.viewMode = 'xy';
      visualization.colorChannel = 'type';
      visualization.pointSize = 2.4;
      historyMetricSelect.value = 'relativeEnergyError';
      historyChart.setMetric('relativeEnergyError');
    } else if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'planetesimal-ring') {
      visualization.viewMode = 'xy';
      visualization.colorChannel = 'mass';
      visualization.pointSize = 2.6;
      historyMetricSelect.value = 'particleCount';
      historyChart.setMetric('particleCount');
    } else if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'disk-galaxy') {
      visualization.viewMode = 'xy';
      visualization.colorChannel = 'speed';
      visualization.pointSize = 2.4;
      historyMetricSelect.value = 'relativeEnergyError';
      historyChart.setMetric('relativeEnergyError');
    } else {
      visualization.colorChannel = 'speed';
    }
    syncVisualizationControls();
  } else if (path === 'dimension') {
    const dimension = Number(value) as Dimension;
    const seed = currentConfig.seed;
    const computeWorkers = currentConfig.computeWorkers;
    currentConfig =
      currentConfig.engine === 'nbody'
        ? getDefaultNBodyConfig(currentConfig.scenario as NBodyScenario, dimension)
        : getDefaultSphConfig(currentConfig.scenario as SphScenario, dimension);
    currentConfig.seed = seed;
    currentConfig.computeWorkers = computeWorkers;
  } else if (path === 'cosmology.preset' && currentConfig.engine === 'nbody') {
    currentConfig.cosmology = getCosmologyPreset(value as NBodyConfig['cosmology']['preset']).parameters;
  } else if (path === 'regime' && currentConfig.engine === 'nbody') {
    currentConfig.regime = value as NBodyConfig['regime'];
    if (currentConfig.regime === 'collisional') {
      currentConfig.solver = 'direct';
      currentConfig.adaptiveTimeStep = true;
    } else {
      currentConfig.adaptiveTimeStep = false;
    }
  } else {
    if (path === 'cosmology.warmDarkMatterMassKeV') {
      const numeric = Number(value);
      value = numeric > 0 ? numeric : null;
    }
    setPathValue(currentConfig, path, value);
  }

  currentConfig = sanitizeConfig(currentConfig);
  dirty = true;
  lastWorkerRuntime = null;
  pauseSimulation();
  setStatus('設定を変更しました。初期条件を再生成してください。', 'ready');
  const formAffectingPaths = new Set([
    'boundary', 'regime', 'contactModel', 'adaptiveTimeStep', 'gravityLaw', 'solver',
    'pmGridSize', 'pmGridMode', 'cosmologyParticlesPerAxis', 'ringOrbitCount',
    'boxSize', 'gravityConstant',
  ]);
  if (
    previousScenario !== currentConfig.scenario ||
    previousDimension !== currentConfig.dimension ||
    path.includes('cosmology') ||
    formAffectingPaths.has(path)
  ) {
    renderConfigForm();
  } else {
    updateContextText();
    updatePerformanceWarning();
    updateResourcePanel();
  }
}

function meaningfulComponentLabels(config: SimulationConfig): boolean {
  if (config.engine === 'nbody') {
    return !['plummer', 'cosmology'].includes(config.scenario);
  }
  return config.scenario !== 'gas-cloud';
}

function updateQuantityGuide(): void {
  const common = `
    <p><strong>点の意味：</strong>画面上の1点は、計算で時間発展させている1個のsimulation particleです。複数粒子をphase-spaceでまとめた点ではありません。</p>
    <p><strong>色の読み方：</strong>連続量は画面内の3–97 percentileをカラーバーの両端にし、外側をclipします。質量・密度・比内部エネルギーはlog₁₀表示です。点の大きさは質量に連動させていません。</p>`;

  if (currentConfig.engine === 'nbody' && currentConfig.scenario === 'cosmology') {
    quantityGuide.innerHTML = common + `
      <p><strong>macro-particle：</strong>各粒子は暗黒物質の連続的な6次元phase-space分布を離散的にサンプリングします。ただし、このcanvasは位置空間への2D/3D射影であり、phase-space densityのbinningではありません。</p>
      <p><strong>位置：</strong>comoving座標 <code>x</code> [Mpc/h]。画面は基本周期boxを1個だけ表示し、境界を越えた粒子は反対側へwrapします。隣接boxの複製は描画しません。</p>
      <p><strong>速度：</strong>peculiar speed <code>|vpec| = a |dx/dt|</code> [km/s]。Hubble flowそのものは粒子速度色へ含めません。</p>
      <p><strong>質量：</strong>1粒子が代表する等質量 <code>mp</code> [Msun/h]。全粒子が同じ質量なので、合体のない宇宙論モードでは「質量」色は原則一様です。</p>
      <p><strong>密度：</strong>PM meshへCIC assignmentしたconfiguration-space densityを粒子位置へ補間した <code>ρ/ρ̄</code>。1が平均密度、2が平均の2倍です。phase-space densityではありません。</p>
      <p><strong>RMS δ：</strong><code>δ=ρ/ρ̄−1</code>のmesh上RMS。初期の線形揺らぎから増え、1前後を超えると非線形成長が目立ちます。</p>
      <p><strong>エネルギー：</strong>膨張座標系の通常のNewtonian <code>K+U</code>は保存量として誤解を招くため、宇宙論モードではN/A表示にします。</p>
      <p><strong>成分ラベル：</strong>CDMまたはWDMの1成分のみです。格子の偶奇などを「粒子種」として色分けする旧仕様は撤去しました。</p>`;
    return;
  }

  if (currentConfig.engine === 'nbody') {
    const densityText = currentConfig.solver === 'particle-mesh'
      ? 'CIC meshのconfiguration-space密度を粒子位置へ補間します。'
      : 'Direct/Barnes–Hutでは密度推定をしていないため、密度色は選択できません。';
    let scenarioExtra = '';
    if (currentConfig.scenario === 'galaxy-encounter') {
      scenarioExtra = `
        <p><strong>銀河衝突：</strong>円盤粒子と中心核を銀河A/Bの「成分ラベル」で区別します。これは元素種や異なる暗黒物質speciesではありません。粒子同士の物理衝突・合体は行わず、collisionlessな潮汐相互作用として核間距離を追跡します。</p>
        <p><strong>終了：</strong>指定した <code>t_end</code> または最大stepで停止します。最初の近点通過や核接触をイベント検出して停止する設定ではありません。</p>`;
    } else if (currentConfig.scenario === 'planetesimal-ring') {
      scenarioExtra = `
        <p><strong>リング成分：</strong>中心星、未合体の微惑星、合体成長体を区別します。質量色では合体後の粒子ほど高質量側になります。</p>
        <p><strong>合体：</strong>中心間距離が<code>2R</code>以下になると完全非弾性合体し、質量と運動量を保存しますが、衝突時の運動エネルギーは保存しません。</p>
        <p><strong>終了：</strong><code>M*=1, r=1</code>の基準円軌道を指定回数まわる時刻で停止します。全微惑星が合体するまで自動延長はしません。</p>`;
    }
    quantityGuide.innerHTML = common + `
      <p><strong>速度：</strong>各粒子の <code>|v|</code>。<strong>質量：</strong>各N-body粒子自身の質量で、複数粒子を足し合わせたbin質量ではありません。</p>
      <p><strong>密度：</strong>${densityText}</p>
      <p><strong>成分ラベル：</strong>二つの天体、銀河A/B、中心核など、初期条件上意味がある場合だけ使います。Plummer星団のような単一成分では無効です。</p>
      <p><strong>診断：</strong><code>ΔE/|E₀|</code>は時間積分誤差、<code>|P|</code>と<code>|L|</code>は全運動量・全角運動量、<code>2K/|U|</code>はvirial比です。1付近はvirial平衡の目安ですが、非定常な衝突中に1である必要はありません。</p>` + scenarioExtra;
    return;
  }

  quantityGuide.innerHTML = common + `
    <p><strong>SPH粒子：</strong>連続流体をLagrange的にサンプリングする流体要素です。1点は1個のSPH粒子であり、複数粒子のbinではありません。</p>
    <p><strong>密度：</strong>近傍粒子をkernelで平滑化した${currentConfig.dimension === 2 ? '面密度Σ' : '体積密度ρ'}。<strong>比内部エネルギーu：</strong>単位質量あたりの熱エネルギーです。</p>
    <p><strong>成分ラベル：</strong>Sodの初期左右状態、Kelvin–Helmholtzの初期層、blastの初期高温領域などを示します。時間発展後も「どこから来た粒子か」を追跡するpassive labelで、化学speciesとは限りません。</p>
    <p><strong>診断：</strong>平均近傍数はkernel内の粒子数、max Machは局所流速差と音速の比、内部Eは全粒子の<code>m u</code>の和です。</p>
    <p><strong>終了：</strong>指定した<code>t_end</code>または最大stepで停止し、shockが端へ届いた瞬間などの現象イベントでは自動停止しません。</p>`;
}

function updateContextText(): void {
  const info = scenarioInfo(currentConfig);
  scenarioDescription.textContent = info?.description ?? '';
  viewerScenarioTitle.textContent = info?.name ?? currentConfig.scenario;
  viewerScenarioSubtitle.textContent = `${currentConfig.dimension}次元計算 · ${currentConfig.particleCount.toLocaleString()} particles`;
  engineBadge.textContent = currentConfig.engine === 'nbody' ? 'N-BODY' : 'SPH';
  engineBadge.style.borderColor = currentConfig.engine === 'nbody' ? 'rgba(98,184,255,.33)' : 'rgba(116,225,189,.38)';
  engineBadge.style.color = currentConfig.engine === 'nbody' ? 'var(--accent)' : 'var(--accent-2)';

  const densityOption = colorChannelSelect.querySelector<HTMLOptionElement>('option[value="density"]');
  const internalOption = colorChannelSelect.querySelector<HTMLOptionElement>('option[value="internalEnergy"]');
  const typeOption = colorChannelSelect.querySelector<HTMLOptionElement>('option[value="type"]');
  const nBodyDensityAvailable = currentConfig.engine === 'nbody' && currentConfig.solver === 'particle-mesh';
  if (densityOption) densityOption.disabled = currentConfig.engine === 'nbody' && !nBodyDensityAvailable;
  if (internalOption) internalOption.disabled = currentConfig.engine === 'nbody';
  if (typeOption) typeOption.disabled = !meaningfulComponentLabels(currentConfig);
  if (
    (currentConfig.engine === 'nbody' &&
      ((visualization.colorChannel === 'density' && !nBodyDensityAvailable) || visualization.colorChannel === 'internalEnergy')) ||
    (visualization.colorChannel === 'type' && !meaningfulComponentLabels(currentConfig))
  ) {
    visualization.colorChannel = 'speed';
    colorChannelSelect.value = 'speed';
    renderer.setVisualization(visualization);
  }

  document.querySelectorAll<HTMLButtonElement>('.engine-tab[data-engine]').forEach((button) => {
    const active = button.dataset.engine === currentConfig.engine;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });

  if (currentConfig.engine === 'nbody') {
    if (currentConfig.scenario === 'cosmology') {
      conceptText.innerHTML = `
        <p><strong>初期条件：</strong>${currentConfig.cosmologyParticlesPerAxis}³個のLagrangian格子へ、Gaussian random field、smooth transfer shape、入力σ₈の離散mesh規格化、1LPT（Zel’dovich）変位を適用します。</p>
        <p><strong>重力：</strong>CICで${currentConfig.pmGridSize}³ meshへ質量を割り当て、平均密度を差し引き、periodic FFT Poisson solverで構造形成を追跡します。</p>
        <p><strong>周期境界：</strong>基本boxを1個だけ表示します。粒子は境界を越えると反対側へwrapし、隣接boxの複製は描画しません。</p>
        <p><strong>mesh Auto：</strong>Nmesh=Nparticle/axisとし、初期粒子格子間隔あたり1 cellを割り当てます。Manualでは力分解能と計算資源のtrade-offを変更できます。</p>
        <p><strong>限界：</strong>教育用のsmooth transfer近似です。CLASS/CAMB、BAOを含む精密transfer、2LPT、TreePM、個別時間刻み、研究用convergence suiteは未実装です。</p>`;
    } else if (currentConfig.gravityLaw === 'poisson-2d-log') {
      conceptText.innerHTML = `
        <p><strong>真の2D Poisson：</strong>点質量のGreen関数は対数ポテンシャルとなり、力の大きさは1/rです。</p>
        <p><strong>用途：</strong>次元依存性やPoisson方程式の教材には有用ですが、3D宇宙論を安価に置き換えるモードではありません。</p>`;
    } else if (currentConfig.scenario === 'galaxy-encounter') {
      conceptText.innerHTML = `
        <p><strong>軌道：</strong>二つの回転円盤を、初期核間距離約${Math.min(6, 0.3 * currentConfig.boxSize).toFixed(2)}、目標近点約0.55のmildly-bound close passageへ置きます。</p>
        <p><strong>衝突の意味：</strong>銀河同士は大きく重なりますが、星粒子はcollisionlessで、粒子同士を接触合体させません。潮汐尾と核間距離を見ます。</p>
        <p><strong>終了：</strong>固定時刻t=${currentConfig.endTime.toFixed(2)}または最大stepです。進行状況に現在・最小核間距離を表示します。</p>`;
    } else if (currentConfig.scenario === 'planetesimal-ring') {
      conceptText.innerHTML = `
        <p><strong>軌道：</strong>中心星M*=1の周囲に微惑星ringを置き、Newton重力と近接遭遇を積分します。</p>
        <p><strong>接触：</strong>既定では半径Rを持つ粒子が2R以内へ入ると完全非弾性合体します。</p>
        <p><strong>終了：</strong>r=1の基準円軌道${currentConfig.ringOrbitCount.toFixed(1)}周、すなわちt=${currentConfig.endTime.toFixed(2)}で停止します。</p>`;
    } else {
      conceptText.innerHTML = `
        <p><strong>標準：</strong>${currentConfig.dimension === 3 ? '3次元Newton重力を3次元で積分' : '3次元Newton重力をz=0平面へ拘束'}し、画面へ射影します。</p>
        <p><strong>solver：</strong>${
          currentConfig.solver === 'direct'
            ? '全粒子対を直接総和します。'
            : currentConfig.solver === 'barnes-hut'
              ? '3Dではoctree、2Dではquadtree相当のBarnes–Hut近似です。'
              : `CIC + ${currentConfig.pmGridSize}^${currentConfig.dimension} periodic FFT Particle–Meshです。`
        }</p>
        <p><strong>終了：</strong>t=${currentConfig.endTime.toFixed(2)}または最大stepで停止します。</p>`;
    }
  } else {
    conceptText.innerHTML = `
      <p><strong>SPH：</strong>cubic-spline kernel、固定h、対称圧力項、Monaghan型人工粘性、CFL時間刻みを使用します。</p>
      <p><strong>${currentConfig.dimension}D：</strong>${currentConfig.dimension === 2 ? '密度は面密度であり、kernelも2次元規格化です。' : '体積密度と3次元kernelを使用します。'}</p>
      <p><strong>自己重力：</strong>流体圧力とは別のNewton重力項として追加されます。</p>
      <p><strong>終了：</strong>t=${currentConfig.endTime.toFixed(2)}または最大stepで停止します。</p>`;
  }
  updateQuantityGuide();
}

function updatePerformanceWarning(): void {
  const warnings: string[] = [];
  if (currentConfig.engine === 'nbody') {
    if (currentConfig.solver === 'direct' && currentConfig.particleCount > 2500) {
      warnings.push('Direct重力はO(N²)です。N>2,500では端末によって更新が遅くなります。collisionlessかつOpen境界ならBarnes–Hutを推奨します。');
    }
    if (currentConfig.regime === 'collisional' && currentConfig.particleCount > 1500) {
      warnings.push('Collisional modeはDirect法を強制します。授業用にはN≲1,500を推奨します。');
    }
    if (currentConfig.boundary === 'periodic' && currentConfig.solver === 'direct') {
      warnings.push('Direct periodic重力はminimum-image近似です。長距離の周期重力にはParticle–Meshを推奨します。');
    }
    if (currentConfig.solver === 'particle-mesh' && currentConfig.dimension === 3 && currentConfig.pmGridSize >= 64) {
      warnings.push('64³ PM meshはFFT作業配列とCIC格子が大きくなります。開始前のメモリ見積りを確認してください。');
    }
    if (currentConfig.contactModel === 'merge' && currentConfig.particleCount > 2500) {
      warnings.push('合体判定も現在はO(N²)です。');
    }
    if (currentConfig.dimension === 3 && currentConfig.particleCount > 12000) {
      warnings.push('Canvas 2Dのdepth sortが表示側の律速になる可能性があります。');
    }
  } else {
    if (currentConfig.particleCount > (currentConfig.dimension === 3 ? 3500 : 7000)) {
      warnings.push('SPH近傍探索はgrid化していますが、粒子対の流体計算と描画負荷が大きくなります。');
    }
    if (currentConfig.selfGravity && currentConfig.particleCount > 5000) {
      warnings.push('自己重力SPHでは流体近傍探索に加えてtree重力を計算します。');
    }
  }
  performanceWarning.hidden = warnings.length === 0;
  performanceWarning.textContent = warnings.join(' ');
}

function setStatus(message: string, state: 'idle' | 'ready' | 'running' | 'error' = 'idle'): void {
  simulationStatus.textContent = message;
  simulationStateDot.className = 'state-dot';
  if (state === 'ready') simulationStateDot.classList.add('is-ready');
  if (state === 'running') simulationStateDot.classList.add('is-running');
  if (state === 'error') simulationStateDot.classList.add('is-error');
}

function setRunning(value: boolean): void {
  running = value && initialized;
  playButton.classList.toggle('is-running', running);
  playButton.setAttribute('aria-pressed', String(running));
  playButton.textContent = running ? 'Ⅱ 一時停止' : '▶ 実行';
  if (running) setStatus('計算中', 'running');
  else if (initialized) setStatus('一時停止', 'ready');
}

function pauseSimulation(): void {
  setRunning(false);
}

function breakdownRow(label: string, bytes: number): string {
  return `<div><dt>${label}</dt><dd>${formatMemoryBytes(bytes)}</dd></div>`;
}

function populatePreflight(): void {
  currentConfig = sanitizeConfig(currentConfig);
  syncRuntimeWorkerSelection();
  currentResourceEstimate = estimateResources(currentConfig, runtimeConfig, hardwareProfile, visualization);
  setRiskBadge(preflightRiskBadge, currentResourceEstimate.risk);
  const memoryBasis = currentResourceEstimate.availableMemoryGiB === null
    ? 'PC RAM比は算出不可'
    : `PC RAMの <strong>${currentResourceEstimate.memoryPercent?.toFixed(1)}%</strong>`;
  const heapBasis = currentResourceEstimate.heapPercent === null
    ? 'JS heap上限は非公開'
    : `JS heap上限の <strong>${currentResourceEstimate.heapPercent.toFixed(1)}%</strong>`;
  const plannedTotalWebWorkers =
    currentResourceEstimate.effectiveComputeWorkers > 1
      ? currentResourceEstimate.effectiveComputeWorkers + 1
      : 1;
  preflightSummary.innerHTML = `
    <strong>${currentConfig.particleCount.toLocaleString()} particles / ${currentConfig.dimension}D / ${currentResourceEstimate.complexityLabel}</strong><br>
    推定ピーク <strong>${currentResourceEstimate.peakGiB.toFixed(3)} GiB</strong>（${memoryBasis}、${heapBasis}）。<br>
    数値kernelは <strong>${currentResourceEstimate.effectiveComputeWorkers}</strong> compute lane、全体では <strong>${plannedTotalWebWorkers}</strong> Web Worker + UI main threadを使用予定です。`;
  const breakdown = currentResourceEstimate.breakdown;
  preflightBreakdown.innerHTML = [
    breakdownRow('simulation state', breakdown.simulationStateBytes),
    breakdownRow('solver workspace', breakdown.solverWorkspaceBytes),
    breakdownRow('Worker配列複製', breakdown.workerCopiesBytes),
    breakdownRow('描画frame', breakdown.renderFrameBytes),
    breakdownRow('renderer概算', breakdown.rendererOverheadBytes),
    breakdownRow('診断履歴', breakdown.diagnosticHistoryBytes),
    breakdownRow('安全margin', breakdown.safetyMarginBytes),
    `<div><dt>推定work / step</dt><dd>${currentResourceEstimate.estimatedInteractionsPerStep.toLocaleString(undefined, { maximumFractionDigits: 0 })}</dd></div>`,
  ].join('');
  preflightWarnings.innerHTML = `<ul>${currentResourceEstimate.notes.map((note) => `<li>${note}</li>`).join('')}</ul>`;
  const blocked = currentResourceEstimate.risk === 'blocked';
  unsafeOverrideWrap.hidden = !blocked;
  unsafeOverrideCheckbox.checked = false;
  runtimeConfig.unsafeMemoryOverride = false;
  preflightStartButton.disabled = blocked;
}

function requestInitialization(after: 'none' | 'play' | 'step' = 'none'): void {
  pauseSimulation();
  pendingAfterInitialization = after;
  populatePreflight();
  if (typeof preflightDialog.showModal === 'function') preflightDialog.showModal();
  else if (window.confirm(`${preflightSummary.textContent ?? ''}
この設定で開始しますか？`)) initializeSimulationNow();
}

function initializeSimulationNow(): void {
  if (currentResourceEstimate.risk === 'blocked' && !runtimeConfig.unsafeMemoryOverride) return;
  if (preflightDialog.open) preflightDialog.close();
  currentConfig = sanitizeConfig(currentConfig);
  runtimeConfig = sanitizeRuntimeConfig(runtimeConfig, hardwareProfile, currentConfig);
  diagnosticHistory = [];
  historyChart.reset();
  lastDiagnostics = null;
  lastWorkerRuntime = null;
  initialized = false;
  workerBusy = true;
  dirty = false;
  setStatus('初期条件と計算Workerを準備中…', 'idle');
  const request: WorkerRequest = {
    type: 'init',
    config: cloneConfig(currentConfig),
    runtime: structuredClone(runtimeConfig),
  };
  worker.postMessage(request);
}

function requestStep(): void {
  if (!initialized || workerBusy) return;
  workerBusy = true;
  const request: WorkerRequest = { type: 'step', steps: currentConfig.stepsPerFrame };
  worker.postMessage(request);
}

function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '—';
  const absolute = Math.abs(value);
  if ((absolute !== 0 && absolute < 1e-3) || absolute >= 1e5) return value.toExponential(digits);
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}

function updateColorControlsFromFrame(frame: SimulationFrame): void {
  const labels: Array<[ColorChannel, string]> = [
    ['speed', frame.metadata.scalarLabels.speed],
    ['mass', frame.metadata.scalarLabels.mass],
    ['density', frame.metadata.scalarLabels.density],
    ['internalEnergy', frame.metadata.scalarLabels.internalEnergy],
    ['type', frame.metadata.scalarLabels.type],
  ];
  for (const [channel, label] of labels) {
    const entry = colorChannelSelect.querySelector<HTMLOptionElement>(`option[value="${channel}"]`);
    if (entry) entry.textContent = label;
  }
}

function updateDiagnostics(diagnostics: DiagnosticsSnapshot): void {
  const previousStep = lastDiagnostics?.step ?? -1;
  lastDiagnostics = diagnostics;
  if (diagnostics.step !== previousStep) {
    diagnosticHistory.push(diagnostics);
    historyChart.append(diagnostics);
  }
  element<HTMLElement>('diagTime').textContent = diagnostics.timeLabel;
  element<HTMLElement>('diagStep').textContent = diagnostics.step.toLocaleString();
  element<HTMLElement>('diagDt').textContent = formatNumber(diagnostics.dtUsed, 4);
  element<HTMLElement>('diagParticles').textContent = diagnostics.particleCount.toLocaleString();
  element<HTMLElement>('diagCompute').textContent = `${formatNumber(diagnostics.computeMilliseconds, 2)} ms`;
  element<HTMLElement>('diagWorkers').textContent = lastWorkerRuntime
    ? `${lastWorkerRuntime.activeComputeWorkers} compute / ${lastWorkerRuntime.totalWebWorkers} total`
    : '—';
  element<HTMLElement>('diagKinetic').textContent = formatNumber(diagnostics.kineticEnergy);
  element<HTMLElement>('diagPotential').textContent = formatNumber(diagnostics.potentialEnergy);
  element<HTMLElement>('diagInternal').textContent = formatNumber(diagnostics.internalEnergy);
  element<HTMLElement>('diagTotal').textContent = formatNumber(diagnostics.totalEnergy);
  element<HTMLElement>('diagEnergyError').textContent = formatNumber(diagnostics.relativeEnergyError);
  const cosmology = currentConfig.engine === 'nbody' && currentConfig.scenario === 'cosmology';
  element<HTMLElement>('diagMassLabel').textContent = cosmology ? '総質量 [Msun/h]' : '総質量';
  element<HTMLElement>('diagMass').textContent = formatNumber(diagnostics.totalMass);
  element<HTMLElement>('diagMassError').textContent = formatNumber(diagnostics.relativeMassError);
  element<HTMLElement>('diagCenterOfMassDrift').textContent = formatNumber(diagnostics.centerOfMassDrift);
  element<HTMLElement>('diagMomentum').textContent = formatNumber(diagnostics.momentumMagnitude);
  element<HTMLElement>('diagAngularMomentum').textContent = formatNumber(diagnostics.angularMomentumMagnitude);
  element<HTMLElement>('diagVirial').textContent = formatNumber(diagnostics.virialRatio);
  element<HTMLElement>('diagAcceleration').textContent = formatNumber(diagnostics.maximumAcceleration);
  element<HTMLElement>('diagDensityLabel').textContent = cosmology
    ? 'max ρ/ρ̄'
    : currentConfig.engine === 'sph'
      ? currentConfig.dimension === 2 ? 'max Σ' : 'max ρ'
      : currentConfig.dimension === 2 ? 'max Σ' : 'max ρ';
  element<HTMLElement>('diagDensity').textContent = formatNumber(diagnostics.maximumDensity);
  element<HTMLElement>('diagDensityRms').textContent = formatNumber(diagnostics.densityContrastRms);
  element<HTMLElement>('diagNeighbors').textContent = formatNumber(diagnostics.averageNeighbors, 1);
  element<HTMLElement>('diagMach').textContent = formatNumber(diagnostics.maximumMachNumber, 2);
  element<HTMLElement>('diagScenarioStatus').textContent = diagnostics.scenarioStatus;
  element<HTMLElement>('diagTermination').textContent = diagnostics.terminationDescription;
  element<HTMLElement>('diagnosticNote').textContent = [
    diagnostics.note,
    lastWorkerRuntime?.fallbackReason ?? '',
  ].filter(Boolean).join(' ') || '—';
  element<HTMLElement>('cornerParticleCount').textContent = `N = ${diagnostics.particleCount.toLocaleString()}`;
  element<HTMLElement>('cornerTime').textContent = diagnostics.timeLabel;
  element<HTMLElement>('cornerCompute').textContent = `${formatNumber(diagnostics.computeMilliseconds, 1)} ms / batch`;
  viewerScenarioSubtitle.textContent = `${currentConfig.dimension}次元計算 · ${diagnostics.particleCount.toLocaleString()} particles`;
}

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  const response = event.data;
  workerBusy = false;
  if (response.type === 'error') {
    pauseSimulation();
    setStatus(response.message, 'error');
    console.error(response.stack ?? response.message);
    return;
  }

  const previousStep = lastDiagnostics?.step ?? -1;
  currentConfig = response.config;
  lastWorkerRuntime = response.runtime;
  initialized = true;
  updateColorControlsFromFrame(response.frame);
  renderer.setFrame(response.frame);
  updateResourcePanel();
  updateDiagnostics(response.diagnostics);
  if (previousStep < 0 || response.diagnostics.step === 0) renderConfigForm();
  if (running && response.diagnostics.step === previousStep) {
    pauseSimulation();
    setStatus('終了条件または最大stepへ到達しました。', 'ready');
  } else if (!running) {
    setStatus('準備完了', 'ready');
  }

  if (response.diagnostics.step === 0 && pendingAfterInitialization !== 'none') {
    const pending = pendingAfterInitialization;
    pendingAfterInitialization = 'none';
    if (pending === 'play') setRunning(true);
    if (pending === 'step') queueMicrotask(() => requestStep());
  }
  if (response.diagnostics.step === 0) window.setTimeout(() => void measureApplicationMemory(), 250);
};

worker.onerror = (event) => {
  workerBusy = false;
  pauseSimulation();
  setStatus(event.message || 'Workerでエラーが発生しました。', 'error');
};

function animationLoop(): void {
  if (running && initialized && !workerBusy) requestStep();
  requestAnimationFrame(animationLoop);
}
requestAnimationFrame(animationLoop);

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function encodeSharePayload(payload: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodeSharePayload(encoded: string): unknown {
  const normalized = encoded.replaceAll('-', '+').replaceAll('_', '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(normalized + padding);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function loadPayload(payload: unknown): void {
  if (typeof payload !== 'object' || payload === null) throw new Error('設定ファイルの形式が正しくありません。');
  const record = payload as Record<string, unknown>;
  const configCandidate = (record.config ?? payload) as SimulationConfig;
  if (configCandidate.engine !== 'nbody' && configCandidate.engine !== 'sph') throw new Error('engineがnbodyまたはsphではありません。');
  currentConfig = sanitizeConfig(configCandidate);
  if (typeof record.visualization === 'object' && record.visualization !== null) {
    visualization = sanitizeVisualizationConfig(
      record.visualization as Partial<VisualizationConfig>,
      visualization,
    );
  }
  syncVisualizationControls();
  renderConfigForm();
  dirty = true;
  pauseSimulation();
  setStatus('設定を読み込みました。初期条件を生成してください。', 'ready');
}

function syncVisualizationControls(): void {
  viewModeSelect.value = visualization.viewMode;
  colorChannelSelect.value = visualization.colorChannel;
  pointSizeInput.value = String(visualization.pointSize);
  showBoxCheckbox.checked = visualization.showBox;
  showAxesCheckbox.checked = visualization.showAxes;
  trailInput.value = String(visualization.backgroundTrail);
  renderParticleLimitInput.value = String(visualization.renderParticleLimit);
  renderer.setVisualization(visualization);
}

initializeButton.addEventListener('click', () => requestInitialization('none'));
playButton.addEventListener('click', () => {
  if (!initialized || dirty) requestInitialization('play');
  else setRunning(!running);
});
stepButton.addEventListener('click', () => {
  pauseSimulation();
  if (!initialized || dirty) requestInitialization('step');
  else requestStep();
});
resetButton.addEventListener('click', () => requestInitialization('none'));
advancedToggle.addEventListener('change', () => {
  advanced = advancedToggle.checked;
  configForm.classList.toggle('is-advanced', advanced);
});

computeWorkerSelect.addEventListener('change', () => {
  currentConfig.computeWorkers = Number(computeWorkerSelect.value);
  syncRuntimeWorkerSelection();
  dirty = true;
  lastWorkerRuntime = null;
  pauseSimulation();
  updateResourcePanel();
  setStatus('Worker設定を変更しました。再初期化してください。', 'ready');
});
systemMemoryInput.addEventListener('change', () => {
  const value = Number(systemMemoryInput.value);
  runtimeConfig.systemMemoryGiB = Number.isFinite(value) && value > 0 ? value : null;
  runtimeConfig.memorySource = runtimeConfig.systemMemoryGiB === null ? 'unknown' : 'manual';
  runtimeConfig.unsafeMemoryOverride = false;
  updateResourcePanel();
});
useDetectedMemoryButton.addEventListener('click', () => {
  runtimeConfig.systemMemoryGiB = hardwareProfile.browserDeviceMemoryGiB;
  runtimeConfig.memorySource = hardwareProfile.browserDeviceMemoryGiB === null ? 'unknown' : 'browser';
  runtimeConfig.unsafeMemoryOverride = false;
  updateResourcePanel();
});
measureMemoryButton.addEventListener('click', () => void measureApplicationMemory());
unsafeOverrideCheckbox.addEventListener('change', () => {
  runtimeConfig.unsafeMemoryOverride = unsafeOverrideCheckbox.checked;
  preflightStartButton.disabled = currentResourceEstimate.risk === 'blocked' && !unsafeOverrideCheckbox.checked;
});
preflightCancelButton.addEventListener('click', () => {
  pendingAfterInitialization = 'none';
  preflightDialog.close();
});
preflightStartButton.addEventListener('click', initializeSimulationNow);
preflightDialog.addEventListener('cancel', () => {
  pendingAfterInitialization = 'none';
});

document.querySelectorAll<HTMLButtonElement>('.engine-tab[data-engine]').forEach((button) => {
  button.addEventListener('click', () => {
    const engine = button.dataset.engine as EngineKind;
    if (engine === currentConfig.engine) return;
    const computeWorkers = currentConfig.computeWorkers;
    currentConfig = engine === 'nbody' ? getDefaultNBodyConfig('plummer', 3) : getDefaultSphConfig('sod-shock', 2);
    currentConfig.computeWorkers = computeWorkers;
    dirty = true;
    lastWorkerRuntime = null;
    pauseSimulation();
    renderConfigForm();
    setStatus('エンジンを切り替えました。初期条件を生成してください。', 'ready');
  });
});

viewModeSelect.addEventListener('change', () => {
  visualization.viewMode = viewModeSelect.value as VisualizationConfig['viewMode'];
  renderer.setVisualization(visualization);
});
colorChannelSelect.addEventListener('change', () => {
  visualization.colorChannel = colorChannelSelect.value as ColorChannel;
  renderer.setVisualization(visualization);
});
pointSizeInput.addEventListener('input', () => {
  visualization.pointSize = Number(pointSizeInput.value);
  renderer.setVisualization(visualization);
});
showBoxCheckbox.addEventListener('change', () => {
  visualization.showBox = showBoxCheckbox.checked;
  renderer.setVisualization(visualization);
});
showAxesCheckbox.addEventListener('change', () => {
  visualization.showAxes = showAxesCheckbox.checked;
  renderer.setVisualization(visualization);
});
renderParticleLimitInput.addEventListener('change', () => {
  visualization.renderParticleLimit = Math.max(500, Math.min(100000, Math.round(Number(renderParticleLimitInput.value) || 30000)));
  renderParticleLimitInput.value = String(visualization.renderParticleLimit);
  renderer.setVisualization(visualization);
  updateResourcePanel();
});
trailInput.addEventListener('input', () => {
  visualization.backgroundTrail = Number(trailInput.value);
  renderer.setVisualization(visualization);
});
cameraResetButton.addEventListener('click', () => renderer.resetCamera());
historyMetricSelect.addEventListener('change', () => historyChart.setMetric(historyMetricSelect.value as HistoryMetric));

exportConfigButton.addEventListener('click', () => {
  const payload = {
    app: 'Cosmic Web Simulator',
    version: '0.3.0',
    exportedAt: new Date().toISOString(),
    config: currentConfig,
    visualization,
  };
  downloadBlob('cosmic-web-simulator-config.json', new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
});

exportCsvButton.addEventListener('click', () => {
  const columns: Array<keyof DiagnosticsSnapshot> = [
    'step', 'time', 'dtUsed', 'particleCount', 'computeMilliseconds', 'kineticEnergy', 'potentialEnergy',
    'internalEnergy', 'totalEnergy', 'relativeEnergyError', 'totalMass', 'relativeMassError', 'centerOfMassDrift',
    'momentumMagnitude', 'angularMomentumMagnitude',
    'virialRatio', 'maximumAcceleration', 'maximumDensity', 'densityContrastRms', 'averageNeighbors', 'maximumMachNumber', 'scaleFactor', 'redshift',
  ];
  const rows = [columns.join(',')];
  for (const entry of diagnosticHistory) rows.push(columns.map((column) => String(entry[column] ?? '')).join(','));
  downloadBlob('cosmic-web-simulator-diagnostics.csv', new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
});

exportPngButton.addEventListener('click', () => renderer.exportPng());
shareLinkButton.addEventListener('click', async () => {
  const encoded = encodeSharePayload({ config: currentConfig, visualization });
  location.hash = `config=${encoded}`;
  try {
    await navigator.clipboard.writeText(location.href);
    setStatus('共有URLをクリップボードへコピーしました。', 'ready');
  } catch {
    setStatus('URL欄へ共有設定を反映しました。', 'ready');
  }
});

importConfigInput.addEventListener('change', async () => {
  const file = importConfigInput.files?.[0];
  if (!file) return;
  try {
    loadPayload(JSON.parse(await file.text()));
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), 'error');
  } finally {
    importConfigInput.value = '';
  }
});

new ResizeObserver(() => renderer.resize()).observe(element<HTMLElement>('canvasShell'));

function loadHash(): boolean {
  if (!location.hash.startsWith('#config=')) return false;
  try {
    loadPayload(decodeSharePayload(location.hash.slice('#config='.length)));
    return true;
  } catch (error) {
    console.warn('Could not load shared configuration.', error);
    return false;
  }
}

syncVisualizationControls();
renderConfigForm();
if (!loadHash()) setStatus('初期化待ち', 'idle');
updateResourcePanel();

document.addEventListener('visibilitychange', () => {
  if (document.hidden && running) {
    pauseSimulation();
    setStatus('タブが非表示になったため安全に一時停止しました。', 'ready');
  }
});
window.addEventListener('beforeunload', () => {
  const request: WorkerRequest = { type: 'dispose' };
  worker.postMessage(request);
  worker.terminate();
});
