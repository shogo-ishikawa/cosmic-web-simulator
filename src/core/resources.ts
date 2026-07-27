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

export function maximumUsefulComputeWorkers(config: SimulationConfig): number {
  if (config.engine === 'nbody') {
    if (config.solver === 'particle-mesh') return 1;
    if (config.solver === 'direct') return Math.max(1, config.particleCount - 1);
  }
  return Math.max(1, config.particleCount);
}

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
  if (logical <= 2) return 1;
  const availableForCompute = Math.max(1, logical - 2); // UI + coordinator remain responsive.

  if (config.engine === 'nbody') {
    if (config.solver === 'particle-mesh') return 1;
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

function nBodyBreakdown(
  config: Extract<SimulationConfig, { engine: 'nbody' }>,
  workers: number,
  renderParticleLimit: number,
): Omit<ResourceBreakdown, 'safetyMarginBytes'> {
  const n = config.particleCount;
  // Float64 state: x/v/a, mass, type, and optional cosmological canonical momentum.
  const simulationStateBytes = n * (24 + 24 + 24 + 8 + 1 + (config.scenario === 'cosmology' ? 24 : 0));
  const renderFrameBytes = n * (12 + 12 + 4 + 4 + 4 + 1);
  const renderCount = Math.min(n, renderParticleLimit);
  const rendererOverheadBytes = 36 * MEBIBYTE + renderCount * 96;
  const diagnosticHistoryBytes = 4096 * 224;

  let solverWorkspaceBytes = 3 * MEBIBYTE;
  let workerCopiesBytes = 0;
  if (config.solver === 'direct') {
    if (workers > 1) {
      // Each helper receives positions + masses and returns a full acceleration contribution.
      workerCopiesBytes = workers * n * (24 + 8 + 24) + n * 24;
    }
  } else if (config.solver === 'barnes-hut') {
    // JavaScript tree nodes have substantial object/array overhead. This is intentionally conservative.
    const treeBytesPerCopy = n * (config.dimension === 3 ? 620 : 430);
    solverWorkspaceBytes += treeBytesPerCopy;
    if (workers > 1) {
      workerCopiesBytes = workers * (n * (24 + 8) + treeBytesPerCopy) + n * 24;
    }
  } else {
    const meshCells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
    // Runtime PM uses CIC density, Fourier work arrays and spectral force fields.
    // Cosmological initialization briefly holds a Gaussian field, k magnitudes,
    // sigma8 smoothing buffers and three complex 1LPT displacement fields (11
    // Float64 mesh arrays), so budget one additional array conservatively.
    const meshArrays =
      config.scenario === 'cosmology' ? 12 : config.dimension === 3 ? 10 : 8;
    solverWorkspaceBytes += meshCells * meshArrays * 8 + n * 8;
  }

  if (config.contactModel === 'merge') solverWorkspaceBytes += n * 72;
  return {
    simulationStateBytes,
    solverWorkspaceBytes,
    workerCopiesBytes,
    renderFrameBytes,
    rendererOverheadBytes,
    diagnosticHistoryBytes,
  };
}

function sphBreakdown(
  config: Extract<SimulationConfig, { engine: 'sph' }>,
  workers: number,
  renderParticleLimit: number,
): Omit<ResourceBreakdown, 'safetyMarginBytes'> {
  const n = config.particleCount;
  // State + pressure/sound speed + current derivative arrays.
  const simulationStateBytes = n * (24 + 24 + 8 + 8 + 8 + 8 + 8 + 1 + 24 + 8 + 2);
  const gridBytes = n * (config.dimension === 3 ? 128 : 92) + 5 * MEBIBYTE;
  let solverWorkspaceBytes = gridBytes;
  const renderFrameBytes = n * (12 + 12 + 4 + 4 + 4 + 1);
  const renderCount = Math.min(n, renderParticleLimit);
  const rendererOverheadBytes = 36 * MEBIBYTE + renderCount * 96;
  const diagnosticHistoryBytes = 4096 * 224;

  let workerCopiesBytes = 0;
  if (workers > 1) {
    // Peak hydro phase: read-only state + one cell-linked grid per worker + returned range arrays.
    const inputPerWorker = n * (24 + 24 + 8 + 8 + 8 + 8);
    const gridPerWorker = n * (config.dimension === 3 ? 128 : 92);
    workerCopiesBytes = workers * (inputPerWorker + gridPerWorker) + n * (24 + 8 + 2);
  }

  if (config.selfGravity) {
    const treeBytes = config.boundary === 'open' ? n * (config.dimension === 3 ? 620 : 430) : 0;
    solverWorkspaceBytes += treeBytes + n * 24;
    if (workers > 1) {
      const gravityPeak = workers * (n * 32 + treeBytes + n * 24) + n * 24;
      workerCopiesBytes = Math.max(workerCopiesBytes, gravityPeak);
    }
  }

  return {
    simulationStateBytes,
    solverWorkspaceBytes,
    workerCopiesBytes,
    renderFrameBytes,
    rendererOverheadBytes,
    diagnosticHistoryBytes,
  };
}

export function estimateInteractionsPerStep(config: SimulationConfig, averageNeighbors?: number): number {
  const n = config.particleCount;
  if (config.engine === 'nbody') {
    if (config.solver === 'direct') return (n * Math.max(0, n - 1)) / 2;
    if (config.solver === 'particle-mesh') {
      const cells = config.dimension === 3 ? config.pmGridSize ** 3 : config.pmGridSize ** 2;
      const cicStencil = config.dimension === 3 ? 8 : 4;
      return 2 * n * cicStencil + cells * config.dimension * Math.log2(config.pmGridSize);
    }
    const coefficient = config.dimension === 3 ? 18 : 12;
    return n * Math.max(8, coefficient * Math.log2(Math.max(2, n)));
  }
  const neighbors =
    Number.isFinite(averageNeighbors) && (averageNeighbors ?? 0) > 0
      ? (averageNeighbors as number)
      : config.dimension === 3
        ? 64
        : 36;
  const hydroPairs = (n * neighbors) / 2;
  if (!config.selfGravity) return hydroPairs;
  const gravity =
    config.boundary === 'open'
      ? n * (config.dimension === 3 ? 18 : 12) * Math.log2(Math.max(2, n))
      : (n * Math.max(0, n - 1)) / 2;
  return hydroPairs + gravity;
}

function complexityLabel(config: SimulationConfig): string {
  if (config.engine === 'sph') {
    return config.selfGravity ? 'SPH近傍探索 + 自己重力' : 'SPH cell-linked近傍探索';
  }
  if (config.solver === 'direct') return 'Direct gravity O(N²)';
  if (config.solver === 'particle-mesh') {
    return `CIC + FFT PM ${config.pmGridSize}^${config.dimension}`;
  }
  return 'Barnes–Hut O(N log N)';
}

function riskFromFractions(memoryFraction: number | null, heapFraction: number | null): ResourceRisk {
  const maximum = Math.max(memoryFraction ?? 0, heapFraction ?? 0);
  if (maximum >= 0.9) return 'blocked';
  if (maximum >= 0.6) return 'high';
  if (maximum >= 0.3) return 'moderate';
  return 'low';
}

function riskMessage(risk: ResourceRisk): string {
  switch (risk) {
    case 'low':
      return '推定上は十分な余裕があります。';
    case 'moderate':
      return '他のタブやアプリを閉じると、より安定して実行できます。';
    case 'high':
      return 'メモリ圧迫やOSによるタブ停止の可能性があります。粒子数またはWorker数を下げることを推奨します。';
    case 'blocked':
      return '推定ピークが利用可能メモリまたはJavaScript heapの90%以上です。安全のため既定では開始しません。';
  }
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
    Math.min(
      requestedComputeWorkers,
      hardware.logicalProcessors,
      maximumUsefulComputeWorkers(config),
    ),
  );
  const base =
    config.engine === 'nbody'
      ? nBodyBreakdown(config, effectiveComputeWorkers, visualization.renderParticleLimit)
      : sphBreakdown(config, effectiveComputeWorkers, visualization.renderParticleLimit);
  const subtotal =
    base.simulationStateBytes +
    base.solverWorkspaceBytes +
    base.workerCopiesBytes +
    base.renderFrameBytes +
    base.rendererOverheadBytes +
    base.diagnosticHistoryBytes;
  const safetyMarginBytes = Math.max(72 * MEBIBYTE, 0.3 * subtotal);
  const breakdown: ResourceBreakdown = { ...base, safetyMarginBytes };
  const peakBytes = subtotal + safetyMarginBytes;
  const availableMemoryGiB = runtime.systemMemoryGiB;
  const memoryPercent =
    availableMemoryGiB === null ? null : (100 * peakBytes) / (availableMemoryGiB * GIBIBYTE);
  const heapPercent =
    hardware.jsHeapLimitBytes === null ? null : (100 * peakBytes) / hardware.jsHeapLimitBytes;
  const risk = riskFromFractions(
    memoryPercent === null ? null : memoryPercent / 100,
    heapPercent === null ? null : heapPercent / 100,
  );
  const logicalProcessors = Math.max(1, hardware.logicalProcessors);
  const theoreticalThreadSharePercent = Math.min(
    100,
    (100 * effectiveComputeWorkers) / logicalProcessors,
  );
  const notes: string[] = [];

  if (runtime.memorySource === 'browser') {
    notes.push('RAM容量はDevice Memory APIのプライバシー保護された概算値です。実搭載量と異なる場合があります。');
  } else if (runtime.memorySource === 'manual') {
    notes.push('RAM容量は手入力値です。ブラウザ固有のJavaScript heap上限とは別です。');
  } else {
    notes.push('RAM総量を取得できないため、PCメモリに対する割合は未算出です。手入力すると安全判定が改善します。');
  }
  notes.push('物理CPUコア数はWeb APIから取得できないため、表示値はブラウザが公開する論理プロセッサ数です。');
  const plannedWebWorkers = effectiveComputeWorkers > 1 ? effectiveComputeWorkers + 1 : 1;
  if (plannedWebWorkers + 1 > logicalProcessors) {
    notes.push('複数compute Worker時はcoordinator Workerも加わり、さらにUI main threadが動くため、論理プロセッサを過剰使用する可能性があります。');
  }
  if (config.engine === 'nbody' && config.solver === 'barnes-hut' && effectiveComputeWorkers > 1) {
    notes.push('Barnes–Hut並列版は各Workerがtreeを構築するため、Worker追加時のメモリ増加が大きくなります。');
  }
  if (config.engine === 'nbody' && config.solver === 'particle-mesh') {
    notes.push('Particle–MeshのFFTは現在coordinator Worker内で実行するため、計算幅は1 Worker固定です。');
    notes.push('PMメモリは粒子数よりmeshセル数に強く依存し、3Dではgrid sizeの3乗で増加します。');
  }
  if (config.engine === 'sph' && effectiveComputeWorkers > 1) {
    notes.push('SPH並列版は粒子配列と近傍gridを各Workerへ複製するため、Worker数に比例してピークメモリが増えます。');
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
    estimatedInteractionsPerStep: estimateInteractionsPerStep(config),
    complexityLabel: complexityLabel(config),
    risk,
    riskMessage: riskMessage(risk),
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
