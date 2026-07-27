import type { DiagnosticsSnapshot } from '../core/types.js';

export type HistoryMetric =
  | 'relativeEnergyError'
  | 'relativeMassError'
  | 'totalEnergy'
  | 'maximumDensity'
  | 'densityContrastRms'
  | 'computeMilliseconds'
  | 'particleCount';

interface HistoryPoint {
  step: number;
  diagnostics: DiagnosticsSnapshot;
}

const METRIC_LABELS: Record<HistoryMetric, string> = {
  relativeEnergyError: '相対エネルギー誤差',
  relativeMassError: '相対質量誤差',
  totalEnergy: '全エネルギー',
  maximumDensity: '最大密度',
  densityContrastRms: '密度contrast RMS',
  computeMilliseconds: '計算時間 / batch [ms]',
  particleCount: '粒子数',
};

export class HistoryChart {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private points: HistoryPoint[] = [];
  private metric: HistoryMetric = 'relativeEnergyError';
  private cssWidth = 1;
  private cssHeight = 1;

  public constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('History chart canvas is unavailable.');
    this.context = context;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  public setMetric(metric: HistoryMetric): void {
    this.metric = metric;
    this.draw();
  }

  public reset(): void {
    this.points = [];
    this.draw();
  }

  public append(diagnostics: DiagnosticsSnapshot): void {
    if (this.points.at(-1)?.step === diagnostics.step) return;
    this.points.push({ step: diagnostics.step, diagnostics });
    if (this.points.length > 260) this.points.shift();
    this.draw();
  }

  private value(point: HistoryPoint): number {
    return point.diagnostics[this.metric];
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.cssWidth = Math.max(1, rect.width);
    this.cssHeight = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.cssWidth * ratio);
    this.canvas.height = Math.round(this.cssHeight * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw();
  }

  private draw(): void {
    const context = this.context;
    context.clearRect(0, 0, this.cssWidth, this.cssHeight);
    context.fillStyle = 'rgba(9, 15, 27, .92)';
    context.fillRect(0, 0, this.cssWidth, this.cssHeight);
    context.font = '11px system-ui, sans-serif';
    context.fillStyle = 'rgba(210, 224, 245, .74)';
    context.fillText(METRIC_LABELS[this.metric], 12, 17);

    const finite = this.points.filter((point) => Number.isFinite(this.value(point)));
    if (finite.length < 2) {
      context.fillStyle = 'rgba(185, 202, 226, .45)';
      context.fillText('実行すると履歴が表示されます', 12, this.cssHeight - 12);
      return;
    }

    const values = finite.map((point) => this.value(point));
    let minimum = Math.min(...values);
    let maximum = Math.max(...values);
    if (maximum === minimum) {
      const margin = Math.abs(maximum) > 0 ? 0.05 * Math.abs(maximum) : 1;
      minimum -= margin;
      maximum += margin;
    } else {
      const margin = 0.08 * (maximum - minimum);
      minimum -= margin;
      maximum += margin;
    }

    const left = 12;
    const right = this.cssWidth - 10;
    const top = 27;
    const bottom = this.cssHeight - 18;
    context.strokeStyle = 'rgba(125, 153, 190, .16)';
    context.lineWidth = 1;
    for (let line = 0; line <= 3; line += 1) {
      const y = top + ((bottom - top) * line) / 3;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
    }

    const firstStep = finite[0]?.step ?? 0;
    const lastStep = finite.at(-1)?.step ?? firstStep + 1;
    context.strokeStyle = '#62b8ff';
    context.lineWidth = 1.6;
    context.beginPath();
    for (let i = 0; i < finite.length; i += 1) {
      const point = finite[i];
      if (!point) continue;
      const x = left + ((point.step - firstStep) / Math.max(lastStep - firstStep, 1)) * (right - left);
      const y = bottom - ((this.value(point) - minimum) / (maximum - minimum)) * (bottom - top);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();

    context.fillStyle = 'rgba(210, 224, 245, .55)';
    context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    context.fillText(maximum.toExponential(2), right - 64, top + 9);
    context.fillText(minimum.toExponential(2), right - 64, bottom - 2);
  }
}
