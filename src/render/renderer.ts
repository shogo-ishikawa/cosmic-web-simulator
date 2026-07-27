import { clamp } from '../core/math.js';
import type { ColorChannel, SimulationFrame, ViewMode, VisualizationConfig } from '../core/types.js';

interface ProjectedParticle {
  index: number;
  x: number;
  y: number;
  depth: number;
  perspective: number;
}

const TYPE_PALETTE = ['#63b8ff', '#ffb55f', '#df79ff', '#fff0a6', '#70e1b5', '#ff7d8a', '#9ee06e', '#d7d9e5'];

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  perspective: number;
}

export class ParticleRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly tooltip: HTMLElement;
  private visualization: VisualizationConfig;
  private frame: SimulationFrame | null = null;
  private yaw = -0.62;
  private pitch = 0.42;
  private zoom = 0.9;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private projectedParticles: ProjectedParticle[] = [];
  private cssWidth = 1;
  private cssHeight = 1;

  public constructor(canvas: HTMLCanvasElement, tooltip: HTMLElement, visualization: VisualizationConfig) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    this.context = context;
    this.tooltip = tooltip;
    this.visualization = visualization;
    this.bindInteractions();
    this.resize();
  }

  public setVisualization(visualization: VisualizationConfig): void {
    const viewChanged = visualization.viewMode !== this.visualization.viewMode;
    this.visualization = visualization;
    if (viewChanged && visualization.viewMode !== 'perspective' && visualization.viewMode !== 'orthographic') {
      this.tooltip.hidden = true;
    }
    this.draw();
  }

  public setFrame(frame: SimulationFrame): void {
    this.frame = frame;
    this.draw();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.cssWidth = Math.max(1, rect.width);
    this.cssHeight = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.cssWidth * ratio);
    this.canvas.height = Math.round(this.cssHeight * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw();
  }

  public resetCamera(): void {
    this.yaw = -0.62;
    this.pitch = 0.42;
    this.zoom = 0.9;
    this.draw();
  }

  private bindInteractions(): void {
    this.canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.classList.add('is-dragging');
    });

    this.canvas.addEventListener('pointermove', (event) => {
      if (this.dragging) {
        const dx = event.clientX - this.lastPointerX;
        const dy = event.clientY - this.lastPointerY;
        this.lastPointerX = event.clientX;
        this.lastPointerY = event.clientY;
        if (this.visualization.viewMode === 'perspective' || this.visualization.viewMode === 'orthographic') {
          this.yaw += dx * 0.008;
          this.pitch = clamp(this.pitch + dy * 0.008, -1.48, 1.48);
          this.draw();
        }
      } else {
        this.updateTooltip(event);
      }
    });

    const stopDragging = (event: PointerEvent) => {
      this.dragging = false;
      this.canvas.classList.remove('is-dragging');
      if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    };
    this.canvas.addEventListener('pointerup', stopDragging);
    this.canvas.addEventListener('pointercancel', stopDragging);
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.dragging) this.tooltip.hidden = true;
    });

    this.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.zoom = clamp(this.zoom * Math.exp(-event.deltaY * 0.001), 0.16, 8);
        this.draw();
      },
      { passive: false },
    );
    this.canvas.addEventListener('dblclick', () => this.resetCamera());
    window.addEventListener('resize', () => this.resize());
  }

  private project(x: number, y: number, z: number): ProjectedPoint {
    let projectedX = x;
    let projectedY = y;
    let depth = z;
    let perspective = 1;

    switch (this.visualization.viewMode) {
      case 'xy':
        projectedX = x;
        projectedY = y;
        depth = z;
        break;
      case 'xz':
        projectedX = x;
        projectedY = z;
        depth = y;
        break;
      case 'yz':
        projectedX = y;
        projectedY = z;
        depth = x;
        break;
      case 'perspective':
      case 'orthographic': {
        const cosYaw = Math.cos(this.yaw);
        const sinYaw = Math.sin(this.yaw);
        const xYaw = cosYaw * x + sinYaw * z;
        const zYaw = -sinYaw * x + cosYaw * z;
        const cosPitch = Math.cos(this.pitch);
        const sinPitch = Math.sin(this.pitch);
        projectedX = xYaw;
        projectedY = cosPitch * y - sinPitch * zYaw;
        depth = sinPitch * y + cosPitch * zYaw;
        if (this.visualization.viewMode === 'perspective') {
          const cameraDistance = 3.6;
          perspective = cameraDistance / Math.max(0.7, cameraDistance - depth);
        }
        break;
      }
    }

    const scale = 0.41 * Math.min(this.cssWidth, this.cssHeight) * this.zoom;
    return {
      x: this.cssWidth / 2 + projectedX * scale * perspective,
      y: this.cssHeight / 2 - projectedY * scale * perspective,
      depth,
      perspective,
    };
  }

  private drawBackground(): void {
    const trail = clamp(this.visualization.backgroundTrail, 0, 0.96);
    this.context.fillStyle = trail > 0 ? `rgba(5, 9, 18, ${1 - trail})` : '#050912';
    this.context.fillRect(0, 0, this.cssWidth, this.cssHeight);

    const gradient = this.context.createRadialGradient(
      this.cssWidth * 0.52,
      this.cssHeight * 0.45,
      0,
      this.cssWidth * 0.52,
      this.cssHeight * 0.45,
      Math.max(this.cssWidth, this.cssHeight) * 0.72,
    );
    gradient.addColorStop(0, 'rgba(35, 55, 88, 0.22)');
    gradient.addColorStop(1, 'rgba(4, 8, 16, 0)');
    this.context.fillStyle = gradient;
    this.context.fillRect(0, 0, this.cssWidth, this.cssHeight);
  }

  private drawBox(): void {
    if (!this.visualization.showBox) return;
    const vertices: Array<[number, number, number]> = [
      [-1, -1, -1],
      [1, -1, -1],
      [-1, 1, -1],
      [1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [-1, 1, 1],
      [1, 1, 1],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [0, 2], [1, 3], [2, 3],
      [4, 5], [4, 6], [5, 7], [6, 7],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const projected = vertices.map(([x, y, z]) => this.project(x, y, this.frame?.dimension === 2 ? 0 : z));
    this.context.strokeStyle = 'rgba(145, 174, 214, 0.24)';
    this.context.lineWidth = 1;
    this.context.beginPath();
    for (const [a, b] of edges) {
      if (this.frame?.dimension === 2 && (a >= 4 || b >= 4)) continue;
      const first = projected[a];
      const second = projected[b];
      if (!first || !second) continue;
      this.context.moveTo(first.x, first.y);
      this.context.lineTo(second.x, second.y);
    }
    this.context.stroke();
  }

  private drawAxes(): void {
    if (!this.visualization.showAxes) return;
    const origin = this.project(-0.88, -0.88, this.frame?.dimension === 2 ? 0 : -0.88);
    const axes: Array<{ end: [number, number, number]; label: string; stroke: string }> = [
      { end: [-0.48, -0.88, this.frame?.dimension === 2 ? 0 : -0.88], label: 'x', stroke: 'rgba(255, 132, 120, .8)' },
      { end: [-0.88, -0.48, this.frame?.dimension === 2 ? 0 : -0.88], label: 'y', stroke: 'rgba(120, 220, 166, .8)' },
    ];
    if (this.frame?.dimension === 3) axes.push({ end: [-0.88, -0.88, -0.48], label: 'z', stroke: 'rgba(126, 174, 255, .8)' });
    this.context.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (const axis of axes) {
      const end = this.project(...axis.end);
      this.context.strokeStyle = axis.stroke;
      this.context.fillStyle = axis.stroke;
      this.context.lineWidth = 1.5;
      this.context.beginPath();
      this.context.moveTo(origin.x, origin.y);
      this.context.lineTo(end.x, end.y);
      this.context.stroke();
      this.context.fillText(axis.label, end.x + 4, end.y - 3);
    }
  }

  private channelValue(frame: SimulationFrame, index: number, channel: ColorChannel): number {
    switch (channel) {
      case 'speed': {
        const offset = 3 * index;
        const vx = frame.velocities[offset] ?? 0;
        const vy = frame.velocities[offset + 1] ?? 0;
        const vz = frame.velocities[offset + 2] ?? 0;
        return Math.sqrt(vx * vx + vy * vy + vz * vz);
      }
      case 'mass':
        return frame.masses[index] ?? 0;
      case 'density':
        return frame.density[index] ?? 0;
      case 'internalEnergy':
        return frame.internalEnergy[index] ?? 0;
      case 'type':
        return frame.particleTypes[index] ?? 0;
    }
  }

  private isLogarithmic(frame: SimulationFrame, channel: ColorChannel): boolean {
    return frame.metadata.logarithmicChannels.includes(channel);
  }

  private scalarRange(frame: SimulationFrame, channel: ColorChannel): [number, number] {
    if (channel === 'type') {
      let minimum = Number.POSITIVE_INFINITY;
      let maximum = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < frame.count; i += 1) {
        const value = frame.particleTypes[i] ?? 0;
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
      }
      return Number.isFinite(minimum) ? [minimum, maximum] : [0, 0];
    }
    const values: number[] = [];
    const logarithmic = this.isLogarithmic(frame, channel);
    const stride = Math.max(1, Math.floor(frame.count / 2400));
    for (let i = 0; i < frame.count; i += stride) {
      let value = this.channelValue(frame, i, channel);
      if (logarithmic) value = Math.log10(Math.max(value, 1e-30));
      if (Number.isFinite(value)) values.push(value);
    }
    if (values.length === 0) return [0, 1];
    values.sort((a, b) => a - b);
    const lower = values[Math.floor(0.03 * (values.length - 1))] ?? values[0] ?? 0;
    const upper = values[Math.floor(0.97 * (values.length - 1))] ?? values.at(-1) ?? 1;
    return [lower, upper];
  }

  private continuousColor(normalizedValue: number): string {
    const normalized = clamp(normalizedValue, 0, 1);
    const hue = 218 - 205 * normalized;
    const lightness = 62 + 12 * Math.sin(Math.PI * normalized);
    return `hsl(${hue} 92% ${lightness}%)`;
  }

  private particleColor(frame: SimulationFrame, index: number, range: [number, number]): string {
    const channel = this.visualization.colorChannel;
    if (channel === 'type') {
      return TYPE_PALETTE[(frame.particleTypes[index] ?? 0) % TYPE_PALETTE.length] ?? '#ffffff';
    }
    let value = this.channelValue(frame, index, channel);
    if (this.isLogarithmic(frame, channel)) value = Math.log10(Math.max(value, 1e-30));
    const span = range[1] - range[0];
    const normalized = Math.abs(span) < 1e-14 ? 0.5 : clamp((value - range[0]) / span, 0, 1);
    return this.continuousColor(normalized);
  }

  private formatLegendValue(value: number, logarithmic: boolean): string {
    const physical = logarithmic ? 10 ** value : value;
    if (!Number.isFinite(physical)) return '—';
    const absolute = Math.abs(physical);
    if ((absolute > 0 && absolute < 1e-3) || absolute >= 1e4) return physical.toExponential(2);
    return physical.toLocaleString(undefined, { maximumSignificantDigits: 4 });
  }

  private drawColorLegend(frame: SimulationFrame, range: [number, number]): void {
    const channel = this.visualization.colorChannel;
    const label = frame.metadata.scalarLabels[channel];
    const unit = frame.metadata.scalarUnits[channel];
    this.context.save();
    this.context.globalAlpha = 1;
    this.context.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    this.context.textBaseline = 'middle';

    if (channel === 'type') {
      const present = new Set<number>();
      for (const projected of this.projectedParticles) present.add(frame.particleTypes[projected.index] ?? 0);
      const entries = [...present].sort((a, b) => a - b);
      const width = Math.min(240, Math.max(160, this.cssWidth * 0.32));
      const height = 30 + 19 * Math.max(1, entries.length);
      const x = Math.max(8, this.cssWidth - width - 12);
      const y = 12;
      this.context.fillStyle = 'rgba(3, 8, 18, 0.82)';
      this.context.fillRect(x, y, width, height);
      this.context.strokeStyle = 'rgba(150, 181, 220, 0.28)';
      this.context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
      this.context.fillStyle = 'rgba(235, 243, 255, .92)';
      this.context.fillText(label, x + 10, y + 15);
      entries.forEach((type, row) => {
        const cy = y + 34 + row * 19;
        this.context.fillStyle = TYPE_PALETTE[type % TYPE_PALETTE.length] ?? '#ffffff';
        this.context.beginPath();
        this.context.arc(x + 15, cy, 4.5, 0, 2 * Math.PI);
        this.context.fill();
        this.context.fillStyle = 'rgba(225, 235, 250, .88)';
        const typeLabel = frame.metadata.particleTypeLabels[type] ?? `成分 ${type}`;
        this.context.fillText(typeLabel, x + 27, cy);
      });
      this.context.restore();
      return;
    }

    const panelWidth = Math.min(300, Math.max(220, this.cssWidth * 0.36));
    const panelHeight = 66;
    const x = Math.max(8, this.cssWidth - panelWidth - 12);
    const y = Math.max(8, this.cssHeight - panelHeight - 12);
    this.context.fillStyle = 'rgba(3, 8, 18, 0.82)';
    this.context.fillRect(x, y, panelWidth, panelHeight);
    this.context.strokeStyle = 'rgba(150, 181, 220, 0.28)';
    this.context.strokeRect(x + 0.5, y + 0.5, panelWidth - 1, panelHeight - 1);
    const title = unit && unit !== 'dimensionless' ? `${label} [${unit}]` : label;
    this.context.fillStyle = 'rgba(235, 243, 255, .92)';
    this.context.fillText(title, x + 10, y + 13);
    const barX = x + 10;
    const barY = y + 25;
    const barWidth = panelWidth - 20;
    const barHeight = 11;
    const gradient = this.context.createLinearGradient(barX, 0, barX + barWidth, 0);
    for (let step = 0; step <= 16; step += 1) {
      const normalized = step / 16;
      gradient.addColorStop(normalized, this.continuousColor(normalized));
    }
    this.context.fillStyle = gradient;
    this.context.fillRect(barX, barY, barWidth, barHeight);
    this.context.strokeStyle = 'rgba(255,255,255,.26)';
    this.context.strokeRect(barX + 0.5, barY + 0.5, barWidth - 1, barHeight - 1);
    const logarithmic = this.isLogarithmic(frame, channel);
    this.context.fillStyle = 'rgba(220, 232, 248, .78)';
    this.context.textAlign = 'left';
    this.context.fillText(this.formatLegendValue(range[0], logarithmic), barX, y + 48);
    this.context.textAlign = 'right';
    this.context.fillText(this.formatLegendValue(range[1], logarithmic), barX + barWidth, y + 48);
    this.context.textAlign = 'center';
    this.context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    this.context.fillText(`3–97 percentile${logarithmic ? ' · log₁₀ scale' : ''}`, x + panelWidth / 2, y + 59);
    this.context.textAlign = 'start';
    this.context.restore();
  }

  public draw(): void {
    this.drawBackground();
    if (!this.frame) {
      this.context.fillStyle = 'rgba(220, 232, 250, .72)';
      this.context.font = '500 15px system-ui, sans-serif';
      this.context.textAlign = 'center';
      this.context.fillText('初期条件を生成しています…', this.cssWidth / 2, this.cssHeight / 2);
      this.context.textAlign = 'start';
      return;
    }

    this.drawBox();
    this.drawAxes();
    const frame = this.frame;
    const halfBox = Math.max(frame.boxSize / 2, 1e-12);
    const renderLimit = Math.max(100, Math.round(this.visualization.renderParticleLimit));
    const renderStride = Math.max(1, Math.ceil(frame.count / renderLimit));
    this.projectedParticles = [];
    for (let i = 0; i < frame.count; i += renderStride) {
      const offset = 3 * i;
      const point = this.project(
        (frame.positions[offset] ?? 0) / halfBox,
        (frame.positions[offset + 1] ?? 0) / halfBox,
        frame.dimension === 3 ? (frame.positions[offset + 2] ?? 0) / halfBox : 0,
      );
      this.projectedParticles.push({ index: i, ...point });
    }
    this.projectedParticles.sort((a, b) => a.depth - b.depth);
    const range = this.scalarRange(frame, this.visualization.colorChannel);

    for (const projected of this.projectedParticles) {
      const index = projected.index;
      // Point size is deliberately independent of particle mass. Mass is encoded only
      // when the user selects the mass color channel, avoiding a hidden second encoding.
      const radius = clamp(this.visualization.pointSize * projected.perspective, 0.65, 12);
      if (
        projected.x < -radius ||
        projected.x > this.cssWidth + radius ||
        projected.y < -radius ||
        projected.y > this.cssHeight + radius
      ) {
        continue;
      }
      this.context.globalAlpha = clamp(0.58 + 0.34 * (projected.depth + 1) / 2, 0.42, 0.94);
      this.context.fillStyle = this.particleColor(frame, index, range);
      this.context.beginPath();
      this.context.arc(projected.x, projected.y, radius, 0, 2 * Math.PI);
      this.context.fill();
    }
    this.context.globalAlpha = 1;
    this.drawColorLegend(frame, range);
  }

  private updateTooltip(event: PointerEvent): void {
    const frame = this.frame;
    if (!frame || this.projectedParticles.length === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let nearest: ProjectedParticle | null = null;
    let nearestDistance2 = 100;
    for (const particle of this.projectedParticles) {
      const dx = particle.x - x;
      const dy = particle.y - y;
      const distance2 = dx * dx + dy * dy;
      if (distance2 < nearestDistance2) {
        nearestDistance2 = distance2;
        nearest = particle;
      }
    }
    if (!nearest) {
      this.tooltip.hidden = true;
      return;
    }

    const index = nearest.index;
    const offset = 3 * index;
    const vx = frame.velocities[offset] ?? 0;
    const vy = frame.velocities[offset + 1] ?? 0;
    const vz = frame.velocities[offset + 2] ?? 0;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const type = frame.particleTypes[index] ?? 0;
    const component = frame.metadata.particleTypeLabels[type] ?? `成分 ${type}`;
    const withUnit = (value: number, unit: string) =>
      `${Number.isFinite(value) ? value.toPrecision(4) : '—'}${unit && unit !== 'dimensionless' && unit !== 'categorical' ? ` ${unit}` : ''}`;
    this.tooltip.innerHTML = [
      `<strong>particle ${index} · ${component}</strong>`,
      `${frame.metadata.positionLabel}:`,
      `x = ${withUnit(frame.positions[offset] ?? 0, frame.metadata.positionUnit)}`,
      `y = ${withUnit(frame.positions[offset + 1] ?? 0, frame.metadata.positionUnit)}`,
      frame.dimension === 3 ? `z = ${withUnit(frame.positions[offset + 2] ?? 0, frame.metadata.positionUnit)}` : '',
      `${frame.metadata.scalarLabels.speed} = ${withUnit(speed, frame.metadata.scalarUnits.speed)}`,
      `${frame.metadata.scalarLabels.mass} = ${withUnit(frame.masses[index] ?? 0, frame.metadata.scalarUnits.mass)}`,
      Number.isFinite(frame.density[index] ?? Number.NaN) && (frame.density[index] ?? 0) > 0
        ? `${frame.metadata.scalarLabels.density} = ${withUnit(frame.density[index] ?? 0, frame.metadata.scalarUnits.density)}`
        : '',
      Number.isFinite(frame.internalEnergy[index] ?? Number.NaN) && (frame.internalEnergy[index] ?? 0) > 0
        ? `${frame.metadata.scalarLabels.internalEnergy} = ${withUnit(frame.internalEnergy[index] ?? 0, frame.metadata.scalarUnits.internalEnergy)}`
        : '',
    ].filter(Boolean).join('<br>');
    this.tooltip.style.left = `${clamp(x + 14, 8, this.cssWidth - 190)}px`;
    this.tooltip.style.top = `${clamp(y + 14, 8, this.cssHeight - 150)}px`;
    this.tooltip.hidden = false;
  }

  public exportPng(filename = 'cosmic-web-simulator.png'): void {
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }
}
