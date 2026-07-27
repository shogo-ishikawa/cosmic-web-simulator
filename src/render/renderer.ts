import { clamp } from '../core/math.js';
import type { ColorChannel, SimulationFrame, ViewMode, VisualizationConfig } from '../core/types.js';

interface ProjectedParticle {
  index: number;
  x: number;
  y: number;
  depth: number;
  perspective: number;
}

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

  private scalarRange(frame: SimulationFrame, channel: ColorChannel): [number, number] {
    if (channel === 'type') return [0, 3];
    const values: number[] = [];
    const stride = Math.max(1, Math.floor(frame.count / 1800));
    for (let i = 0; i < frame.count; i += stride) {
      let value = this.channelValue(frame, i, channel);
      if (channel === 'mass' || channel === 'density' || channel === 'internalEnergy') {
        value = Math.log10(Math.max(value, 1e-16));
      }
      if (Number.isFinite(value)) values.push(value);
    }
    if (values.length === 0) return [0, 1];
    values.sort((a, b) => a - b);
    const lower = values[Math.floor(0.03 * (values.length - 1))] ?? values[0] ?? 0;
    const upper = values[Math.floor(0.97 * (values.length - 1))] ?? values.at(-1) ?? 1;
    return upper > lower ? [lower, upper] : [lower - 0.5, upper + 0.5];
  }

  private particleColor(frame: SimulationFrame, index: number, range: [number, number]): string {
    const channel = this.visualization.colorChannel;
    if (channel === 'type') {
      const palette = ['#63b8ff', '#ffb55f', '#df79ff', '#fff0a6', '#70e1b5'];
      return palette[(frame.particleTypes[index] ?? 0) % palette.length] ?? '#ffffff';
    }
    let value = this.channelValue(frame, index, channel);
    if (channel === 'mass' || channel === 'density' || channel === 'internalEnergy') {
      value = Math.log10(Math.max(value, 1e-16));
    }
    const normalized = clamp((value - range[0]) / Math.max(range[1] - range[0], 1e-12), 0, 1);
    const hue = 218 - 205 * normalized;
    const lightness = 62 + 12 * Math.sin(Math.PI * normalized);
    return `hsl(${hue} 92% ${lightness}%)`;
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
    const massRange = this.scalarRange(frame, 'mass');

    for (const projected of this.projectedParticles) {
      const index = projected.index;
      const logMass = Math.log10(Math.max(frame.masses[index] ?? 0, 1e-16));
      const massNormalized = clamp((logMass - massRange[0]) / Math.max(massRange[1] - massRange[0], 1e-12), 0, 1);
      const radius = clamp(this.visualization.pointSize * projected.perspective * (0.78 + 1.1 * massNormalized), 0.65, 12);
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
    this.tooltip.innerHTML = [
      `<strong>particle ${index}</strong>`,
      `x = ${(frame.positions[offset] ?? 0).toPrecision(4)}`,
      `y = ${(frame.positions[offset + 1] ?? 0).toPrecision(4)}`,
      frame.dimension === 3 ? `z = ${(frame.positions[offset + 2] ?? 0).toPrecision(4)}` : '',
      `|v| = ${speed.toPrecision(4)}`,
      `m = ${(frame.masses[index] ?? 0).toPrecision(4)}`,
      frame.density[index] ? `ρ/Σ = ${(frame.density[index] ?? 0).toPrecision(4)}` : '',
      frame.internalEnergy[index] ? `u = ${(frame.internalEnergy[index] ?? 0).toPrecision(4)}` : '',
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
