import type {
  HardwareProfile,
  ResourceBreakdown,
  ResourceEstimate,
  ResourceRisk,
  RuntimeConfig,
  SimulationConfig,
  VisualizationConfig,
} from './types.js';

const MEBIBYTE = 1024 ** 2;
const GIBIBYTE = 1024 ** 3;
const MAX_COMPUTE_WORKERS = 16;
const MAX_TYPED_ARRAY_ELEMENTS = 0xffff_ffff;

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number;
}

interface PerformanceWithMemory extends Performance {
  memory?: {
    jsHeapSizeLimit?: number;
    totalJSHeapSize?: number;
    usedJSHeapSize?: number;
  };
  measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
}

function finitePositive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function maximumUsefulComputeWorkers(config: SimulationConfig): number {
  if (config.engine === 'mesh') return 1;
  if (config.engine === 'nbody') {
    if (config.solver === 'particle-mesh') return 1;
    if (config.solver === 'direct') return Math.max(1, config.particleCount - 1);
  }
  return Math.max(1, config.particleCount);
}

export function detectHardwareProfile(): HardwareProfile {
  const logicalProcessors =
    typeof navigator !== 'undefined'
      ? Math.max(1, Math.round(finitePositive(navigator.hardwareConcurrency) ?? 1))
      : 1;
  const browserDeviceMemoryGiB =
    typeof navigator !== 'undefined'
      ? finitePositive((navigator as NavigatorWithMemory).deviceMemory)
      : null;
  const extendedPerformance =
    typeof performance !== 'undefined' ? (performance as PerformanceWithMemory) : null;
  const jsHeapLimitBytes = finitePositive(extendedPerformance?.memory?.jsHeapSizeLimit);
  const isolated = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;

  return {
    logicalProcessors,
    browserDeviceMemoryGiB,
    jsHeapLimitBytes,
    crossOriginIsolated: isolated,
    preciseMemoryMeasurementAvailable:
      isolated && typeof extendedPerformance?.measureUserAgentSpecificMemory === 'function',
  };
}

export function recommendedComputeWorkers(config: SimulationConfig, logicalProcessors: number): number {
  const logical = Math.max(1, Math.round(logicalProcessors));
  if (config.engine === 'mesh' || (config.engine === 'nbody' && config.solver === 'particle-mesh')) {
    return 1;
  }
  if (logical <= 2) return 1;
  const availableForCompute = Math.max(1, logical - 2); // reserve UI and coordinator capacity

  if (config.engine === 'nbody') {
    if (config.solver === 'direct') {
      if (config.particleCount < 700) return 1;
      return Math.min(8, availableForCompute);
    }
    if (config.particleCount < 2500) return 1;
    return Math.min(6, availableForCompute);
  }

  if (config.particleCount < (config.dimension === 3 ? 600 : 1100)) return 1;
  return Math.min(6, availableForCompute);
}

export function resolveComputeWorkers(config: SimulationConfig, logicalProcessors: number): number {
  const selected = Number.isFinite(config.computeWorkers) ? Math.round(config.computeWorkers) : 0;
  const usefulLimit = maximumUsefulComputeWorkers(config);
  if (selected <= 0) return Math.min(usefulLimit, recommendedComputeWorkers(config, logicalProcessors));
  return Math.max(1, Math.min(MAX_COMPUTE_WORKERS, Math.max(1, logicalProcessors), usefulLimit, selected));
}

export function defaultRuntimeConfig(profile: HardwareProfile, config: SimulationConfig): RuntimeConfig {
  return {
    requestedComputeWorkers: resolveComputeWorkers(config, profile.logicalProcessors),
    systemMemoryGiB: profile.browserDeviceMemoryGiB,
    memorySource: profile.browserDeviceMemoryGiB === null ? 'unknown' : 'browser',
    unsafeMemoryOverride: false,
  };
}

export function sanitizeRuntimeConfig(
  runtime: RuntimeConfig,
  profile: HardwareProfile,
  config: SimulationConfig,
): RuntimeConfig {
  const automatic = resolveComputeWorkers(config, profile.logicalProcessors);
  const requestedComputeWorkers = Math.max(
    1,
    Math.min(
      MAX_COMPUTE_WORKERS,
      Math.max(1, profile.logicalProcessors),
      maximumUsefulComputeWorkers(config),
      Math.round(runtime.requestedComputeWorkers || automatic),
    ),
  );
  const systemMemoryGiB = finitePositive(runtime.systemMemoryGiB);
  let memorySource = runtime.memorySource;
  if (systemMemoryGiB === null) memorySource = 'unknown';
  if (memorySource === 'browser' && profile.browserDeviceMemoryGiB === null) memorySource = 'unknown';

  return {
    requestedComputeWorkers,
    systemMemoryGiB,
    memorySource,
    unsafeMemoryOverride: Boolean(runtime.unsafeMemoryOverride),
  };
}

function commonRenderBreakdown(
  count: number,
  renderParticleLimit: number,
  scalarArrays = 8,
): Pick<ResourceBreakdown, 'renderFrameBytes' | 'rendererOverheadBytes' | 'diagnosticHistoryBytes'> {
  const renderCount = Math.min(count, renderParticleLimit);
  return {
    // positions, velocities, masses, scalar fields, labels, optional cell width
    renderFrameBytes: count * (24 + scalarArrays * 4 + 1),
    rendererOverheadBytes: 44 * MEBIBYTE + renderCount * 128,
    diagnosticHistoryBytes: 4096 * 320,
  };
}

function nBodyBreakdown(
  config: Extract<SimulationConfig, { engine: 'nbody' }>,
  workers: number,
  renderParticleLimit: number,
): Omit<ResourceBreakdown, 'safetyMarginBytes'> {
  const n = config.particleCount;
  const render = commonRenderBreakdown(n, renderParticleLimit, 8);
  // Float64 position/velocity/acceleration/mass plus labels and optional canonical momentum.
  const simulationStateBytes = n * (24 + 24 + 24 + 8 + 1 + (config.scenario === 'cosmology' ? 24 : 0));
  let solverWorkspaceBytes = 5 * MEBIBYTE;
  let workerCopiesBytes = 0;

  if (config.solver === 'direct') {
    if (workers > 1) {
      workerCopiesBytes = workers * n * (24 + 8 + 24) + n * 24;
    }
  } else if (config.solver === 'barnes-hut') {
    const treeBytesPerCopy = n * (config.dimension === 3 ? 640 : 450);
    solverWorkspaceBytes += treeBytesPerCopy;
    if (workers > 1) {
      workerCopiesBytes = workers * (n * 32 + treeBytesPerCopy + n * 24) + n * 24;
    }
  } else {
    const cells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
    // CIC density, complex FFT work, three force components and 1LPT IC buffers.
    const arrays = config.scenario === 'cosmology' ? 13 : config.dimension === 3 ? 10 : 8;
    solverWorkspaceBytes += cells * arrays * 8 + n * 16;
  }

  if (config.contactModel === 'merge') solverWorkspaceBytes += n * 80;
  return {
    simulationStateBytes,
    solverWorkspaceBytes,
    workerCopiesBytes,
    ...render,
  };
}

function sphBreakdown(
  config: Extract<SimulationConfig, { engine: 'sph' }>,
  workers: number,
  renderParticleLimit: number,
): Omit<ResourceBreakdown, 'safetyMarginBytes'> {
  const n = config.particleCount;
  const render = commonRenderBreakdown(n, renderParticleLimit, 8);
  // Full Float64 hydrodynamic state and derivative fields.
  const simulationStateBytes = n * (24 + 24 + 8 * 10 + 24 + 1 + 2);
  const gridBytes = n * (config.dimension === 3 ? 144 : 104) + 6 * MEBIBYTE;
  let solverWorkspaceBytes = gridBytes;
  let workerCopiesBytes = 0;

  if (workers > 1) {
    const inputPerWorker = n * (24 + 24 + 8 * 8);
    const gridPerWorker = n * (config.dimension === 3 ? 144 : 104);
    workerCopiesBytes = workers * (inputPerWorker + gridPerWorker) + n * (24 + 8 * 4);
  }

  if (config.selfGravity) {
    const treeBytes = config.boundary === 'open' ? n * (config.dimension === 3 ? 640 : 450) : 0;
    solverWorkspaceBytes += treeBytes + n * 24;
    if (workers > 1) {
      workerCopiesBytes = Math.max(
        workerCopiesBytes,
        workers * (n * 32 + treeBytes + n * 24) + n * 24,
      );
    }
  }

  return {
    simulationStateBytes,
    solverWorkspaceBytes,
    workerCopiesBytes,
    ...render,
  };
}

function meshBreakdown(
  config: Extract<SimulationConfig, { engine: 'mesh' }>,
  renderParticleLimit: number,
): Omit<ResourceBreakdown, 'safetyMarginBytes'> {
  const n = config.cellCount;
  const render = commonRenderBreakdown(n, renderParticleLimit, 8);
  // Faces + extensive conserved fields + primitive reconstruction/flux work.
  const simulationStateBytes = (n + 1) * 8 + n * 8 * 7;
  const solverWorkspaceBytes = n * 8 * 18 + 4 * MEBIBYTE;
  return {
    simulationStateBytes,
    solverWorkspaceBytes,
    workerCopiesBytes: 0,
    ...render,
  };
}

export function estimateInteractionsPerStep(config: SimulationConfig, averageNeighbors?: number): number {
  if (config.engine === 'mesh') return Math.max(1, config.cellCount) * 40;
  const n = config.particleCount;
  if (config.engine === 'nbody') {
    if (config.solver === 'direct') return (n * Math.max(0, n - 1)) / 2;
    if (config.solver === 'particle-mesh') {
      const cells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
      const cicStencil = config.dimension === 3 ? 8 : 4;
      return 2 * n * cicStencil + cells * config.dimension * Math.max(1, Math.log2(config.pmGridSize));
    }
    const coefficient = config.dimension === 3 ? 18 : 12;
    return n * Math.max(8, coefficient * Math.log2(Math.max(2, n)));
  }

  const neighbors =
    Number.isFinite(averageNeighbors) && (averageNeighbors ?? 0) > 0
      ? (averageNeighbors as number)
      : config.targetNeighbors;
  const hydroPairs = (n * Math.max(8, neighbors)) / 2;
  if (!config.selfGravity) return hydroPairs;
  const gravity =
    config.boundary === 'open'
      ? n * (config.dimension === 3 ? 18 : 12) * Math.log2(Math.max(2, n))
      : (n * Math.max(0, n - 1)) / 2;
  return hydroPairs + gravity;
}

function complexityLabel(config: SimulationConfig): string {
  if (config.engine === 'mesh') {
    return `${config.meshMotion === 'moving' ? 'ALE moving' : 'fixed'} mesh · HLLC finite volume O(Ncell)`;
  }
  if (config.engine === 'sph') {
    const gravity = config.selfGravity ? ' + Barnes–Hut自己重力' : '';
    return `SPH cell-linked近傍探索${gravity}`;
  }
  if (config.solver === 'direct') return 'Direct gravity O(N²)';
  if (config.solver === 'particle-mesh') return `CIC + FFT PM ${config.pmGridSize}^${config.dimension}`;
  return 'Barnes–Hut O(N log N)';
}

function estimatedSteps(config: SimulationConfig): number {
  if (config.engine === 'nbody' && config.scenario === 'cosmology') {
    const initialA = 1 / (1 + config.initialRedshift);
    const finalA = 1 / (1 + config.finalRedshift);
    return Math.min(config.maxSteps, Math.max(1, Math.ceil((finalA - initialA) / Math.max(config.timeStep, 1e-9))));
  }
  const nominal = Math.ceil(config.endTime / Math.max(config.timeStep, 1e-9));
  // SPH and ALE CFL control generally reduce the actual dt; use conservative multipliers.
  const multiplier = config.engine === 'sph' ? 2.6 : config.engine === 'mesh' ? 1.8 : config.adaptiveTimeStep ? 1.35 : 1;
  return Math.min(config.maxSteps, Math.max(1, Math.ceil(nominal * multiplier)));
}

function predictedStepMilliseconds(
  config: SimulationConfig,
  interactions: number,
  workers: number,
): number {
  // Deliberately conservative browser-JavaScript heuristic. The preflight labels it as an
  // estimate; the in-app benchmark replaces it after a few real steps.
  const parallelEfficiency = workers <= 1 ? 1 : Math.max(1, 0.72 * workers);
  if (config.engine === 'mesh') return Math.max(0.04, config.cellCount / 28_000);
  if (config.engine === 'nbody') {
    if (config.solver === 'particle-mesh') {
      const cells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
      return Math.max(0.25, (cells * Math.max(1, Math.log2(config.pmGridSize))) / 180_000 + config.particleCount / 90_000);
    }
    if (config.solver === 'direct') return Math.max(0.05, interactions / (7_000_000 * parallelEfficiency));
    return Math.max(0.08, interactions / (3_000_000 * parallelEfficiency));
  }
  const eosFactor = config.equationOfState === 'tait-liquid' ? 1.15 : 1;
  const gravityFactor = config.selfGravity ? 1.7 : 1;
  return Math.max(0.12, eosFactor * gravityFactor * interactions / (1_250_000 * parallelEfficiency));
}

function browserRepresentationLimits(config: SimulationConfig): string[] {
  const reasons: string[] = [];
  const count = config.engine === 'mesh' ? config.cellCount : config.particleCount;
  const vectorElements = count * 3;
  if (config.engine !== 'mesh' && vectorElements > MAX_TYPED_ARRAY_ELEMENTS) {
    reasons.push(`位置・速度配列には3N=${vectorElements.toLocaleString()}要素が必要で、単一TypedArrayの標準的な32-bit index上限 ${MAX_TYPED_ARRAY_ELEMENTS.toLocaleString()} を超えます。`);
  }
  if (config.engine === 'nbody' && config.solver === 'particle-mesh') {
    const cells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
    if (cells > MAX_TYPED_ARRAY_ELEMENTS) {
      reasons.push(`PM meshは${cells.toLocaleString()} cellとなり、各FFT配列が単一TypedArrayの要素数上限を超えます。`);
    }
  }
  return reasons;
}

function riskFromMemoryFractions(memoryFraction: number | null, heapFraction: number | null): ResourceRisk {
  const maximum = Math.max(memoryFraction ?? 0, heapFraction ?? 0);
  if (maximum >= 0.9) return 'blocked';
  if (maximum >= 0.6) return 'high';
  if (maximum >= 0.3) return 'moderate';
  return 'low';
}

function cpuRisk(config: SimulationConfig, workers: number, logical: number, stepMs: number): ResourceRisk {
  const totalThreads = workers > 1 ? workers + 2 : 2; // coordinator + UI
  const oversubscription = totalThreads / Math.max(1, logical);
  if (oversubscription > 1.5 || stepMs > 900) return 'high';
  if (oversubscription > 0.9 || stepMs > 180) return 'moderate';
  if (config.engine === 'nbody' && config.solver === 'direct' && config.particleCount > 5000) return 'high';
  return 'low';
}

function runtimeRisk(seconds: number): ResourceRisk {
  if (seconds >= 600) return 'high';
  if (seconds >= 90) return 'moderate';
  return 'low';
}

const RISK_ORDER: Record<ResourceRisk, number> = { low: 0, moderate: 1, high: 2, blocked: 3 };
function maximumRisk(...risks: ResourceRisk[]): ResourceRisk {
  return risks.reduce((maximum, risk) => (RISK_ORDER[risk] > RISK_ORDER[maximum] ? risk : maximum), 'low');
}

function riskMessage(
  risk: ResourceRisk,
  memoryRisk: ResourceRisk,
  runtimeSeconds: number,
  hardLimitReasons: string[],
): string {
  if (hardLimitReasons.length > 0) {
    return `ブラウザ実装上の配列上限を超えるため開始できません。${hardLimitReasons[0] ?? ''}`;
  }
  if (risk === 'blocked') {
    return '推定ピークが利用可能RAMまたはJavaScript heapの90%以上です。安全のため既定では開始しません。';
  }
  if (risk === 'high') {
    return `高負荷の可能性があります（事前推定 ${formatDuration(runtimeSeconds)}）。粒子・mesh・Worker数を下げるか、まず短いbenchmarkを実行してください。`;
  }
  if (risk === 'moderate') {
    return `対話的に動く可能性はありますが、事前推定は ${formatDuration(runtimeSeconds)} です。開始後の実測値を確認してください。`;
  }
  if (memoryRisk === 'low') return 'メモリには余裕があります。実行時間は開始後の実測benchmarkでも確認してください。';
  return '推定上は実行可能です。';
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 1) return `${Math.max(0, seconds).toFixed(1)}秒`;
  if (seconds < 60) return `${seconds.toFixed(0)}秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分${Math.round(seconds % 60)}秒`;
  return `${Math.floor(seconds / 3600)}時間${Math.round((seconds % 3600) / 60)}分`;
}

export function estimateResources(
  config: SimulationConfig,
  runtime: RuntimeConfig,
  hardware: HardwareProfile,
  visualization: VisualizationConfig,
): ResourceEstimate {
  const requestedComputeWorkers = Math.max(1, runtime.requestedComputeWorkers);
  const effectiveComputeWorkers = Math.max(
    1,
    Math.min(requestedComputeWorkers, hardware.logicalProcessors, maximumUsefulComputeWorkers(config)),
  );
  const base =
    config.engine === 'nbody'
      ? nBodyBreakdown(config, effectiveComputeWorkers, visualization.renderParticleLimit)
      : config.engine === 'sph'
        ? sphBreakdown(config, effectiveComputeWorkers, visualization.renderParticleLimit)
        : meshBreakdown(config, visualization.renderParticleLimit);
  const subtotal = Object.values(base).reduce((sum, value) => sum + value, 0);
  const safetyMarginBytes = Math.max(96 * MEBIBYTE, 0.35 * subtotal);
  const breakdown: ResourceBreakdown = { ...base, safetyMarginBytes };
  const peakBytes = subtotal + safetyMarginBytes;
  const availableMemoryGiB = runtime.systemMemoryGiB;
  const memoryPercent = availableMemoryGiB === null ? null : 100 * peakBytes / (availableMemoryGiB * GIBIBYTE);
  const heapPercent = hardware.jsHeapLimitBytes === null ? null : 100 * peakBytes / hardware.jsHeapLimitBytes;
  const memoryRisk = riskFromMemoryFractions(
    memoryPercent === null ? null : memoryPercent / 100,
    heapPercent === null ? null : heapPercent / 100,
  );
  const hardLimitReasons = browserRepresentationLimits(config);
  const hardLimitExceeded = hardLimitReasons.length > 0;
  const logicalProcessors = Math.max(1, hardware.logicalProcessors);
  const theoreticalThreadSharePercent = Math.min(100, 100 * effectiveComputeWorkers / logicalProcessors);
  const interactions = estimateInteractionsPerStep(config);
  const steps = estimatedSteps(config);
  const stepMilliseconds = predictedStepMilliseconds(config, interactions, effectiveComputeWorkers);
  const runtimeSeconds = steps * stepMilliseconds / 1000;
  const cpu = cpuRisk(config, effectiveComputeWorkers, logicalProcessors, stepMilliseconds);
  const run = runtimeRisk(runtimeSeconds);
  const risk = hardLimitExceeded ? 'blocked' : maximumRisk(memoryRisk, cpu, run);
  const notes: string[] = [];

  if (runtime.memorySource === 'browser') {
    notes.push('RAMはDevice Memory APIが返す丸め済み概算値です。実搭載量と異なる場合があります。');
  } else if (runtime.memorySource === 'manual') {
    notes.push('RAMは手入力値です。ブラウザ固有のJavaScript heap上限とは別に評価します。');
  } else {
    notes.push('RAM総量を取得できないため、PCメモリ比は未算出です。手入力すると判定が改善します。');
  }
  notes.push('CPU表示は物理コア数ではなく、ブラウザが公開する論理プロセッサ数です。WorkerはOS/browser schedulerが配置します。');
  notes.push('実行時間はアルゴリズム規模からの保守的な事前推定です。開始後の数step実測を優先してください。');
  if (config.engine === 'mesh') notes.push('1D ALE moving-mesh engineは保存量更新を単一Workerで逐次実行します。');
  if (config.engine === 'nbody' && config.solver === 'barnes-hut' && effectiveComputeWorkers > 1) {
    notes.push('Barnes–Hut並列版は各Workerがtreeを構築するため、Worker追加に伴いメモリも増えます。');
  }
  if (config.engine === 'nbody' && config.solver === 'particle-mesh') {
    notes.push('FFT Particle–Meshはcoordinator Worker内で実行するため、compute Workerは1固定です。3Dメモリと計算量はmesh一辺の3乗で増えます。');
  }
  if (config.engine === 'sph' && effectiveComputeWorkers > 1) {
    notes.push('SPH helper Workerは粒子配列と近傍gridを複製するため、並列度とピークメモリのtrade-offがあります。');
  }
  if (hardLimitExceeded) {
    notes.push(...hardLimitReasons.map((reason) => `解除不可: ${reason}`));
  }

  return {
    peakBytes,
    peakGiB: peakBytes / GIBIBYTE,
    memoryPercent,
    heapPercent,
    availableMemoryGiB,
    requestedComputeWorkers,
    effectiveComputeWorkers,
    logicalProcessors,
    theoreticalThreadSharePercent,
    estimatedInteractionsPerStep: interactions,
    estimatedSteps: steps,
    predictedStepMilliseconds: stepMilliseconds,
    estimatedRuntimeSeconds: runtimeSeconds,
    complexityLabel: complexityLabel(config),
    memoryRisk,
    cpuRisk: cpu,
    runtimeRisk: run,
    risk,
    hardLimitExceeded,
    hardLimitReasons,
    riskMessage: riskMessage(risk, memoryRisk, runtimeSeconds, hardLimitReasons),
    breakdown,
    notes,
  };
}

export async function measureCurrentAppMemoryBytes(): Promise<{
  bytes: number;
  scope: 'page-and-workers' | 'main-js-heap';
} | null> {
  if (typeof performance === 'undefined') return null;
  const extended = performance as PerformanceWithMemory;
  if (
    typeof extended.measureUserAgentSpecificMemory === 'function' &&
    typeof crossOriginIsolated !== 'undefined' &&
    crossOriginIsolated
  ) {
    try {
      const result = await extended.measureUserAgentSpecificMemory();
      const bytes = finitePositive(result.bytes);
      if (bytes !== null) return { bytes, scope: 'page-and-workers' };
    } catch {
      // Fall through to Chromium's non-standard main-heap counter.
    }
  }
  const bytes = finitePositive(extended.memory?.usedJSHeapSize);
  return bytes === null ? null : { bytes, scope: 'main-js-heap' };
}

export function bytesToGiB(bytes: number): number {
  return bytes / GIBIBYTE;
}

export function bytesToMiB(bytes: number): number {
  return bytes / MEBIBYTE;
}
