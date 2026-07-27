import {
  N_BODY_SCENARIOS,
  SPH_SCENARIOS,
  cloneConfig,
  defaultVisualizationConfig,
  getDefaultNBodyConfig,
  getDefaultSphConfig,
  sanitizeConfig,
} from './core/config.js';
import { getCosmologyPreset, listCosmologyPresets, omegaCurvature } from './core/cosmology.js';
import type {
  ColorChannel,
  DiagnosticsSnapshot,
  Dimension,
  EngineKind,
  NBodyConfig,
  NBodyScenario,
  SimulationConfig,
  SphConfig,
  SphScenario,
  VisualizationConfig,
  WorkerRequest,
  WorkerResponse,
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

const renderer = new ParticleRenderer(
  element<HTMLCanvasElement>('particleCanvas'),
  element<HTMLElement>('particleTooltip'),
  defaultVisualizationConfig(),
);
const historyChart = new HistoryChart(element<HTMLCanvasElement>('historyCanvas'));

let currentConfig: SimulationConfig = getDefaultNBodyConfig('plummer', 3);
let visualization: VisualizationConfig = defaultVisualizationConfig();
let initialized = false;
let running = false;
let workerBusy = false;
let lastDiagnostics: DiagnosticsSnapshot | null = null;
let diagnosticHistory: DiagnosticsSnapshot[] = [];
let advanced = false;
let dirty = true;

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
  return `<div class="${classes.join(' ')}"${options.title ? ` title="${options.title}"` : ''}><label>${label}</label><select data-path="${path}" data-value-kind="string"${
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
  const fixedCount = config.engine === 'nbody' && (config.scenario === 'two-body' || config.scenario === 'figure-eight');
  const timeUnit = config.engine === 'nbody' && config.scenario === 'cosmology' ? 'Δa' : 'code';
  return [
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
    ),
    numberField('粒子数（目標）', 'particleCount', config.particleCount, {
      min: 2,
      max: 30000,
      step: 1,
      disabled: fixedCount,
      title: fixedCount ? 'この初期条件では粒子数が固定です。' : undefined,
    }),
    numberField('box / 表示範囲', 'boxSize', config.boxSize, {
      min: 0.001,
      step: 0.1,
      unit: config.engine === 'nbody' && config.scenario === 'cosmology' ? 'Mpc/h' : 'unit',
    }),
    numberField(config.engine === 'nbody' && config.scenario === 'cosmology' ? 'scale factor刻み' : '最大時間刻み', 'timeStep', config.timeStep, {
      min: 1e-7,
      step: config.engine === 'nbody' && config.scenario === 'cosmology' ? 0.0001 : 0.0001,
      unit: timeUnit,
    }),
    numberField('乱数seed', 'seed', config.seed, { step: 1 }),
    selectField(
      '境界条件',
      'boundary',
      config.boundary,
      option('open', 'Open', config.boundary === 'open') +
        option('periodic', 'Periodic', config.boundary === 'periodic') +
        option('reflecting', 'Reflecting', config.boundary === 'reflecting', config.engine === 'nbody'),
      { advanced: true },
    ),
    numberField('1画面あたりstep', 'stepsPerFrame', config.stepsPerFrame, { min: 1, max: 100, step: 1, advanced: true }),
    numberField('最大step数', 'maxSteps', config.maxSteps, { min: 1, step: 1000, advanced: true }),
  ].join('');
}

function renderNBodyFields(config: NBodyConfig): string {
  const periodic = config.boundary === 'periodic' || config.scenario === 'cosmology';
  const collisional = config.regime === 'collisional';
  const solverRestricted = periodic || collisional;
  const cosmology = config.scenario === 'cosmology';
  const gravityLawOptions =
    option('newton-3d', config.dimension === 2 ? '3D Newton重力を平面拘束' : '3D Newton重力', config.gravityLaw === 'newton-3d') +
    option('poisson-2d-log', '真の2D Poisson（log Φ）', config.gravityLaw === 'poisson-2d-log', config.dimension === 3);
  let html = formSubheading('GRAVITY');
  html += selectField('重力モデル', 'gravityLaw', config.gravityLaw, gravityLawOptions, { wide: true });
  html += selectField(
    '重力solver',
    'solver',
    config.solver,
    option('direct', 'Direct O(N²)', config.solver === 'direct') +
      option('barnes-hut', 'Barnes–Hut tree', config.solver === 'barnes-hut', solverRestricted),
    {
      title: periodic
        ? 'このMVPのperiodic重力はdirect minimum-imageのみです。'
        : collisional
          ? 'collisional modeでは近接遭遇をtree近似せずdirect summationを使用します。'
          : undefined,
    },
  );
  html += numberField('softening ε', 'softening', config.softening, { min: 0, step: 0.001 });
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
  html += numberField('opening angle θ', 'openingAngle', config.openingAngle, { min: 0.1, max: 2, step: 0.05, advanced: true });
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
    html += numberField('粒子半径', 'collisionRadius', config.collisionRadius, { min: 0, step: 0.001, advanced: config.scenario !== 'planetesimal-ring' });
  }
  if (config.scenario === 'plummer') {
    html += numberField('初期 2K/|U|', 'targetVirialRatio', config.targetVirialRatio, { min: 0, max: 3, step: 0.05, advanced: true });
  }

  if (cosmology) {
    const presets = listCosmologyPresets();
    html += formSubheading('COSMOLOGY — TOY COMOVING MODE');
    html += selectField(
      '宇宙論preset',
      'cosmology.preset',
      config.cosmology.preset,
      presets.map((preset) => option(preset.key, preset.name, preset.key === config.cosmology.preset)).join(''),
      { wide: true },
    );
    html += numberField('initial redshift', 'initialRedshift', config.initialRedshift, { min: -0.9, step: 1 });
    html += numberField('final redshift', 'finalRedshift', config.finalRedshift, { min: -0.9, step: 0.1 });
    html += numberField('初期変位 / 格子間隔', 'initialPerturbationAmplitude', config.initialPerturbationAmplitude, { min: 0, max: 0.8, step: 0.01 });
    html += numberField('Fourier mode数', 'cosmologyModeCount', config.cosmologyModeCount, { min: 1, max: 256, step: 1 });
    html += numberField('H₀', 'cosmology.H0', config.cosmology.H0, { min: 1, step: 0.1, unit: 'km/s/Mpc', advanced: true });
    html += numberField('Ωm', 'cosmology.omegaM', config.cosmology.omegaM, { min: 0, step: 0.001, advanced: true });
    html += numberField('Ωb', 'cosmology.omegaB', config.cosmology.omegaB, { min: 0, step: 0.0001, advanced: true });
    html += numberField('ΩΛ', 'cosmology.omegaLambda', config.cosmology.omegaLambda, { min: 0, step: 0.001, advanced: true });
    html += numberField('σ₈（表示用）', 'cosmology.sigma8', config.cosmology.sigma8, { min: 0, step: 0.001, advanced: true });
    html += numberField('nₛ', 'cosmology.ns', config.cosmology.ns, { min: 0, step: 0.001, advanced: true });
    html += numberField('WDM mass', 'cosmology.warmDarkMatterMassKeV', config.cosmology.warmDarkMatterMassKeV ?? 0, {
      min: 0,
      step: 0.1,
      unit: 'keV',
      advanced: true,
      title: '0はCDM。WDMは初期モード振幅のtransfer suppressionとして扱います。',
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
    currentConfig =
      currentConfig.engine === 'nbody'
        ? getDefaultNBodyConfig(value as NBodyScenario, dimension)
        : getDefaultSphConfig(value as SphScenario, dimension);
    currentConfig.seed = seed;
  } else if (path === 'dimension') {
    const dimension = Number(value) as Dimension;
    const seed = currentConfig.seed;
    currentConfig =
      currentConfig.engine === 'nbody'
        ? getDefaultNBodyConfig(currentConfig.scenario as NBodyScenario, dimension)
        : getDefaultSphConfig(currentConfig.scenario as SphScenario, dimension);
    currentConfig.seed = seed;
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
  pauseSimulation();
  setStatus('設定を変更しました。初期条件を再生成してください。', 'ready');
  const formAffectingPaths = new Set(['boundary', 'regime', 'contactModel', 'adaptiveTimeStep']);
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
  }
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
  if (densityOption) densityOption.disabled = currentConfig.engine === 'nbody';
  if (internalOption) internalOption.disabled = currentConfig.engine === 'nbody';
  if (currentConfig.engine === 'nbody' && (visualization.colorChannel === 'density' || visualization.colorChannel === 'internalEnergy')) {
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
        <p><strong>背景膨張：</strong>E(a)は入力したΩm・ΩΛ・Ωkから計算します。</p>
        <p><strong>初期条件：</strong>格子へ有限個のlongitudinal Fourier modeを重ねたZel’dovich型toy ICです。WDMはtransfer suppressionとして入ります。</p>
        <p><strong>限界：</strong>PM/FFT、Ewald和、厳密な一様背景差し引き、CLASS/CAMB transferは未実装です。</p>`;
    } else if (currentConfig.gravityLaw === 'poisson-2d-log') {
      conceptText.innerHTML = `
        <p><strong>真の2D Poisson：</strong>点質量のGreen関数は対数ポテンシャルとなり、力の大きさは1/rです。</p>
        <p><strong>用途：</strong>次元依存性やPoisson方程式の教材には有用ですが、3D宇宙論を安価に置き換えるモードではありません。</p>`;
    } else {
      conceptText.innerHTML = `
        <p><strong>標準：</strong>${currentConfig.dimension === 3 ? '3次元Newton重力を3次元で積分' : '3次元Newton重力をz=0平面へ拘束'}し、画面へ射影します。</p>
        <p><strong>solver：</strong>${currentConfig.solver === 'direct' ? '全粒子対を直接総和します。' : '3Dではoctree、2Dではquadtree相当のBarnes–Hut近似です。'}</p>
        <p><strong>衝突：</strong>collisionalではDirect法とadaptive global timestepを既定にします。mergeは有限半径の物理的接触です。</p>`;
    }
  } else {
    conceptText.innerHTML = `
      <p><strong>SPH：</strong>cubic-spline kernel、固定h、対称圧力項、Monaghan型人工粘性、CFL時間刻みを使用します。</p>
      <p><strong>${currentConfig.dimension}D：</strong>${currentConfig.dimension === 2 ? '密度は面密度であり、kernelも2次元規格化です。' : '体積密度と3次元kernelを使用します。'}</p>
      <p><strong>自己重力：</strong>流体圧力とは別のNewton重力項として追加されます。</p>`;
  }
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
    if (currentConfig.boundary === 'periodic') {
      warnings.push('periodic重力はminimum-image近似です。精密な宇宙論計算用PM/Ewald solverではありません。');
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

function initializeSimulation(): void {
  pauseSimulation();
  currentConfig = sanitizeConfig(currentConfig);
  diagnosticHistory = [];
  historyChart.reset();
  initialized = false;
  workerBusy = true;
  dirty = false;
  setStatus('初期条件を生成中…', 'idle');
  const request: WorkerRequest = { type: 'init', config: cloneConfig(currentConfig) };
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

function updateDiagnostics(diagnostics: DiagnosticsSnapshot): void {
  const previousStep = lastDiagnostics?.step ?? -1;
  lastDiagnostics = diagnostics;
  if (diagnostics.step !== previousStep) {
    diagnosticHistory.push(diagnostics);
    historyChart.append(diagnostics);
  }
  element<HTMLElement>('diagTime').textContent = diagnostics.timeLabel;
  element<HTMLElement>('diagStep').textContent = diagnostics.step.toLocaleString();
  element<HTMLElement>('diagParticles').textContent = diagnostics.particleCount.toLocaleString();
  element<HTMLElement>('diagCompute').textContent = `${formatNumber(diagnostics.computeMilliseconds, 2)} ms`;
  element<HTMLElement>('diagKinetic').textContent = formatNumber(diagnostics.kineticEnergy);
  element<HTMLElement>('diagPotential').textContent = formatNumber(diagnostics.potentialEnergy);
  element<HTMLElement>('diagInternal').textContent = formatNumber(diagnostics.internalEnergy);
  element<HTMLElement>('diagTotal').textContent = formatNumber(diagnostics.totalEnergy);
  element<HTMLElement>('diagEnergyError').textContent = formatNumber(diagnostics.relativeEnergyError);
  element<HTMLElement>('diagMomentum').textContent = formatNumber(diagnostics.momentumMagnitude);
  element<HTMLElement>('diagAngularMomentum').textContent = formatNumber(diagnostics.angularMomentumMagnitude);
  element<HTMLElement>('diagVirial').textContent = formatNumber(diagnostics.virialRatio);
  element<HTMLElement>('diagAcceleration').textContent = formatNumber(diagnostics.maximumAcceleration);
  element<HTMLElement>('diagDensity').textContent = formatNumber(diagnostics.maximumDensity);
  element<HTMLElement>('diagNeighbors').textContent = formatNumber(diagnostics.averageNeighbors, 1);
  element<HTMLElement>('diagMach').textContent = formatNumber(diagnostics.maximumMachNumber, 2);
  element<HTMLElement>('diagnosticNote').textContent = diagnostics.note || '—';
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
  initialized = true;
  renderer.setFrame(response.frame);
  updateDiagnostics(response.diagnostics);
  if (previousStep < 0 || response.diagnostics.step === 0) renderConfigForm();
  if (running && response.diagnostics.step === previousStep) {
    pauseSimulation();
    setStatus('終了条件または最大stepへ到達しました。', 'ready');
  } else if (!running) {
    setStatus('準備完了', 'ready');
  }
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
    visualization = { ...visualization, ...(record.visualization as Partial<VisualizationConfig>) };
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
  renderer.setVisualization(visualization);
}

initializeButton.addEventListener('click', initializeSimulation);
playButton.addEventListener('click', () => {
  if (!initialized || dirty) initializeSimulation();
  else setRunning(!running);
});
stepButton.addEventListener('click', () => {
  pauseSimulation();
  if (!initialized || dirty) initializeSimulation();
  else requestStep();
});
resetButton.addEventListener('click', initializeSimulation);
advancedToggle.addEventListener('change', () => {
  advanced = advancedToggle.checked;
  configForm.classList.toggle('is-advanced', advanced);
});

document.querySelectorAll<HTMLButtonElement>('.engine-tab[data-engine]').forEach((button) => {
  button.addEventListener('click', () => {
    const engine = button.dataset.engine as EngineKind;
    if (engine === currentConfig.engine) return;
    currentConfig = engine === 'nbody' ? getDefaultNBodyConfig('plummer', 3) : getDefaultSphConfig('sod-shock', 2);
    dirty = true;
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
trailInput.addEventListener('input', () => {
  visualization.backgroundTrail = Number(trailInput.value);
  renderer.setVisualization(visualization);
});
cameraResetButton.addEventListener('click', () => renderer.resetCamera());
historyMetricSelect.addEventListener('change', () => historyChart.setMetric(historyMetricSelect.value as HistoryMetric));

exportConfigButton.addEventListener('click', () => {
  const payload = {
    app: 'AstroSim Lab',
    version: '0.1.0',
    exportedAt: new Date().toISOString(),
    config: currentConfig,
    visualization,
  };
  downloadBlob('astrosim-config.json', new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
});

exportCsvButton.addEventListener('click', () => {
  const columns: Array<keyof DiagnosticsSnapshot> = [
    'step', 'time', 'dtUsed', 'particleCount', 'computeMilliseconds', 'kineticEnergy', 'potentialEnergy',
    'internalEnergy', 'totalEnergy', 'relativeEnergyError', 'momentumMagnitude', 'angularMomentumMagnitude',
    'virialRatio', 'maximumAcceleration', 'maximumDensity', 'averageNeighbors', 'maximumMachNumber', 'scaleFactor', 'redshift',
  ];
  const rows = [columns.join(',')];
  for (const entry of diagnosticHistory) rows.push(columns.map((column) => String(entry[column] ?? '')).join(','));
  downloadBlob('astrosim-diagnostics.csv', new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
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
initializeSimulation();
