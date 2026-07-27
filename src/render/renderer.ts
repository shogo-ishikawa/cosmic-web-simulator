import { clamp } from '../core/math.js';
import type { ColorChannel, SimulationFrame, VisualizationConfig } from '../core/types.js';

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  perspective: number;
}

interface ProjectedParticle extends ProjectedPoint {
  index: number;
}

const TYPE_PALETTE = ['#63b8ff', '#ffb55f', '#df79ff', '#fff0a6', '#70e1b5', '#ff7d8a', '#9ee06e', '#d7d9e5'];

function hslToRgb(hueDegrees: number, saturation: number, lightness: number): [number, number, number] {
  const h = ((hueDegrees % 360) + 360) % 360 / 360;
  const s = clamp(saturation, 0, 1);
  const l = clamp(lightness, 0, 1);
  if (s === 0) {
    const gray = Math.round(255 * l);
    return [gray, gray, gray];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const convert = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [convert(h + 1 / 3), convert(h), convert(h - 1 / 3)].map((value) => Math.round(255 * value)) as [number, number, number];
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
    if (viewChanged) this.tooltip.hidden = true;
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
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom = clamp(this.zoom * Math.exp(-event.deltaY * 0.001), 0.16, 8);
      this.draw();
    }, { passive: false });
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
      this.cssWidth * 0.52, this.cssHeight * 0.45, 0,
      this.cssWidth * 0.52, this.cssHeight * 0.45,
      Math.max(this.cssWidth, this.cssHeight) * 0.72,
    );
    gradient.addColorStop(0, 'rgba(35, 55, 88, 0.22)');
    gradient.addColorStop(1, 'rgba(4, 8, 16, 0)');
    this.context.fillStyle = gradient;
    this.context.fillRect(0, 0, this.cssWidth, this.cssHeight);
  }

  private drawBox(): void {
    if (!this.visualization.showBox || this.frame?.metadata.renderPrimitive === 'cells-1d') return;
    const vertices: Array<[number, number, number]> = [
      [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [0, 2], [1, 3], [2, 3], [4, 5], [4, 6], [5, 7], [6, 7],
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
    if (!this.visualization.showAxes || this.frame?.metadata.renderPrimitive === 'cells-1d') return;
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

  private selectedChannel(frame: SimulationFrame): ColorChannel {
    return frame.metadata.availableChannels.includes(this.visualization.colorChannel)
      ? this.visualization.colorChannel
      : frame.metadata.availableChannels[0] ?? 'speed';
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
      case 'radialVelocity': return frame.radialVelocity[index] ?? 0;
      case 'mass': return frame.masses[index] ?? 0;
      case 'density': return frame.density[index] ?? 0;
      case 'pressure': return frame.pressure[index] ?? 0;
      case 'temperature': return frame.temperature[index] ?? 0;
      case 'mach': return frame.machNumber[index] ?? 0;
      case 'divergence': return frame.divergence[index] ?? 0;
      case 'internalEnergy': return frame.internalEnergy[index] ?? 0;
      case 'type': return frame.particleTypes[index] ?? 0;
    }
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
    const logarithmic = frame.metadata.logarithmicChannels.includes(channel);
    const stride = Math.max(1, Math.floor(frame.count / 4000));
    for (let i = 0; i < frame.count; i += stride) {
      let value = this.channelValue(frame, i, channel);
      if (logarithmic) value = Math.log10(Math.max(value, 1e-30));
      if (Number.isFinite(value)) values.push(value);
    }
    if (values.length === 0) return [0, 1];
    values.sort((a, b) => a - b);
    const lower = values[Math.floor(0.03 * (values.length - 1))] ?? values[0] ?? 0;
    const upper = values[Math.floor(0.97 * (values.length - 1))] ?? values.at(-1) ?? 1;
    if (frame.metadata.divergingChannels.includes(channel)) {
      const magnitude = Math.max(Math.abs(lower), Math.abs(upper), 1e-30);
      return [-magnitude, magnitude];
    }
    return [lower, upper];
  }

  private continuousRgb(normalizedValue: number): [number, number, number] {
    const normalized = clamp(normalizedValue, 0, 1);
    const hue = 218 - 205 * normalized;
    const lightness = 0.62 + 0.12 * Math.sin(Math.PI * normalized);
    return hslToRgb(hue, 0.92, lightness);
  }

  private divergingRgb(normalizedValue: number): [number, number, number] {
    const t = clamp(normalizedValue, 0, 1);
    if (t < 0.5) {
      const u = t * 2;
      return [Math.round(55 + 200 * u), Math.round(110 + 140 * u), Math.round(235 + 20 * u)];
    }
    const u = (t - 0.5) * 2;
    return [255, Math.round(250 - 185 * u), Math.round(250 - 190 * u)];
  }

  private colorCss(frame: SimulationFrame, index: number, channel: ColorChannel, range: [number, number]): string {
    if (channel === 'type') return TYPE_PALETTE[(frame.particleTypes[index] ?? 0) % TYPE_PALETTE.length] ?? '#fff';
    let value = this.channelValue(frame, index, channel);
    if (frame.metadata.logarithmicChannels.includes(channel)) value = Math.log10(Math.max(value, 1e-30));
    const span = range[1] - range[0];
    const normalized = Math.abs(span) < 1e-14 ? 0.5 : clamp((value - range[0]) / span, 0, 1);
    const rgb = frame.metadata.divergingChannels.includes(channel)
      ? this.divergingRgb(normalized)
      : this.continuousRgb(normalized);
    return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
  }

  private prepareProjectedParticles(frame: SimulationFrame): void {
    const halfBox = Math.max(frame.boxSize / 2, 1e-12);
    const renderLimit = Math.max(100, Math.round(this.visualization.renderParticleLimit));
    const stride = Math.max(1, Math.ceil(frame.count / renderLimit));
    this.projectedParticles = [];
    for (let i = 0; i < frame.count; i += stride) {
      const offset = 3 * i;
      const point = this.project(
        (frame.positions[offset] ?? 0) / halfBox,
        (frame.positions[offset + 1] ?? 0) / halfBox,
        frame.dimension === 3 ? (frame.positions[offset + 2] ?? 0) / halfBox : 0,
      );
      this.projectedParticles.push({ index: i, ...point });
    }
    this.projectedParticles.sort((a, b) => a.depth - b.depth);
  }

  private drawDensityMap(frame: SimulationFrame): void {
    const resolution = Math.round(clamp(this.visualization.densityResolution, 24, 192));
    const bins = new Float64Array(resolution * resolution);
    // Limit binning cost but use more samples than point rendering where possible.
    const stride = Math.max(1, Math.ceil(frame.count / 180_000));
    const halfBox = Math.max(frame.boxSize / 2, 1e-12);
    for (let i = 0; i < frame.count; i += stride) {
      const offset = 3 * i;
      const point = this.project(
        (frame.positions[offset] ?? 0) / halfBox,
        (frame.positions[offset + 1] ?? 0) / halfBox,
        frame.dimension === 3 ? (frame.positions[offset + 2] ?? 0) / halfBox : 0,
      );
      const gx = Math.floor(point.x / this.cssWidth * resolution);
      const gy = Math.floor(point.y / this.cssHeight * resolution);
      if (gx < 0 || gx >= resolution || gy < 0 || gy >= resolution) continue;
      const binIndex = gy * resolution + gx;
      bins[binIndex] = (bins[binIndex] ?? 0) + Math.max(0, frame.masses[i] ?? 1);
    }
    const positive = Array.from(bins).filter((value) => value > 0).map((value) => Math.log10(value));
    positive.sort((a, b) => a - b);
    const low = positive[Math.floor(0.02 * Math.max(0, positive.length - 1))] ?? 0;
    const high = positive[Math.floor(0.995 * Math.max(0, positive.length - 1))] ?? low + 1;
    const span = Math.max(1e-12, high - low);
    const image = this.context.createImageData(resolution, resolution);
    for (let i = 0; i < bins.length; i += 1) {
      const value = bins[i] ?? 0;
      const pixel = 4 * i;
      if (value <= 0) {
        image.data[pixel + 3] = 0;
        continue;
      }
      const normalized = clamp((Math.log10(value) - low) / span, 0, 1);
      const [r, g, b] = this.continuousRgb(normalized);
      image.data[pixel] = r;
      image.data[pixel + 1] = g;
      image.data[pixel + 2] = b;
      image.data[pixel + 3] = Math.round(55 + 195 * normalized);
    }
    const offscreen = document.createElement('canvas');
    offscreen.width = resolution;
    offscreen.height = resolution;
    offscreen.getContext('2d')?.putImageData(image, 0, 0);
    this.context.save();
    this.context.globalCompositeOperation = 'screen';
    this.context.imageSmoothingEnabled = true;
    this.context.drawImage(offscreen, 0, 0, this.cssWidth, this.cssHeight);
    this.context.restore();
    this.drawDensityLegend(low, high);
  }

  private drawDensityLegend(low: number, high: number): void {
    const width = Math.min(300, Math.max(220, this.cssWidth * 0.36));
    const height = 60;
    const x = 12;
    const y = this.cssHeight - height - 12;
    this.context.save();
    this.context.fillStyle = 'rgba(3,8,18,.82)';
    this.context.fillRect(x, y, width, height);
    this.context.strokeStyle = 'rgba(150,181,220,.28)';
    this.context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    this.context.fillStyle = 'rgba(235,243,255,.92)';
    this.context.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    this.context.fillText('投影mass density（画面bin内の相対量）', x + 10, y + 15);
    const gradient = this.context.createLinearGradient(x + 10, 0, x + width - 10, 0);
    for (let i = 0; i <= 16; i += 1) {
      const t = i / 16;
      const [r, g, b] = this.continuousRgb(t);
      gradient.addColorStop(t, `rgb(${r} ${g} ${b})`);
    }
    this.context.fillStyle = gradient;
    this.context.fillRect(x + 10, y + 25, width - 20, 10);
    this.context.fillStyle = 'rgba(220,232,248,.78)';
    this.context.textAlign = 'left';
    this.context.fillText(`10^${low.toFixed(2)}`, x + 10, y + 49);
    this.context.textAlign = 'right';
    this.context.fillText(`10^${high.toFixed(2)}`, x + width - 10, y + 49);
    this.context.textAlign = 'start';
    this.context.restore();
  }

  private drawParticles(frame: SimulationFrame, channel: ColorChannel, range: [number, number]): void {
    for (const projected of this.projectedParticles) {
      const radius = clamp(this.visualization.pointSize * projected.perspective, 0.65, 12);
      if (projected.x < -radius || projected.x > this.cssWidth + radius || projected.y < -radius || projected.y > this.cssHeight + radius) continue;
      this.context.globalAlpha = clamp(0.58 + 0.34 * (projected.depth + 1) / 2, 0.42, 0.94);
      this.context.fillStyle = this.colorCss(frame, projected.index, channel, range);
      this.context.beginPath();
      this.context.arc(projected.x, projected.y, radius, 0, 2 * Math.PI);
      this.context.fill();
    }
    this.context.globalAlpha = 1;
  }

  private drawVelocityVectors(frame: SimulationFrame): void {
    if (!this.visualization.showVelocityVectors || this.projectedParticles.length === 0) return;
    const skip = Math.max(1, Math.ceil(this.projectedParticles.length / 220));
    let speedScale = 0;
    for (let i = 0; i < frame.count; i += Math.max(1, Math.floor(frame.count / 1000))) {
      speedScale = Math.max(speedScale, this.channelValue(frame, i, 'speed'));
    }
    speedScale = Math.max(speedScale, 1e-12);
    const halfBox = Math.max(frame.boxSize / 2, 1e-12);
    const physicalScale = this.visualization.vectorScale / speedScale;
    this.context.save();
    this.context.strokeStyle = 'rgba(245,250,255,.72)';
    this.context.fillStyle = 'rgba(245,250,255,.72)';
    this.context.lineWidth = 0.9;
    for (let p = 0; p < this.projectedParticles.length; p += skip) {
      const projected = this.projectedParticles[p];
      if (!projected) continue;
      const i = projected.index;
      const offset = 3 * i;
      const x = (frame.positions[offset] ?? 0) / halfBox;
      const y = (frame.positions[offset + 1] ?? 0) / halfBox;
      const z = frame.dimension === 3 ? (frame.positions[offset + 2] ?? 0) / halfBox : 0;
      const vx = (frame.velocities[offset] ?? 0) * physicalScale;
      const vy = (frame.velocities[offset + 1] ?? 0) * physicalScale;
      const vz = (frame.velocities[offset + 2] ?? 0) * physicalScale;
      const end = this.project(x + vx, y + vy, z + vz);
      this.context.beginPath();
      this.context.moveTo(projected.x, projected.y);
      this.context.lineTo(end.x, end.y);
      this.context.stroke();
      const angle = Math.atan2(end.y - projected.y, end.x - projected.x);
      this.context.beginPath();
      this.context.moveTo(end.x, end.y);
      this.context.lineTo(end.x - 4 * Math.cos(angle - 0.55), end.y - 4 * Math.sin(angle - 0.55));
      this.context.lineTo(end.x - 4 * Math.cos(angle + 0.55), end.y - 4 * Math.sin(angle + 0.55));
      this.context.closePath();
      this.context.fill();
    }
    this.context.restore();
  }

  private drawAnnotations(frame: SimulationFrame): void {
    if (frame.annotations.length === 0) return;
    const halfBox = Math.max(frame.boxSize / 2, 1e-12);
    this.context.save();
    this.context.font = '600 11px system-ui, sans-serif';
    for (const annotation of frame.annotations) {
      const point = this.project(annotation.x / halfBox, annotation.y / halfBox, annotation.z / halfBox);
      const radius = clamp(annotation.radius / halfBox * 0.41 * Math.min(this.cssWidth, this.cssHeight) * this.zoom, 5, 18);
      if (annotation.kind === 'black-hole') {
        this.context.fillStyle = '#020204';
        this.context.strokeStyle = '#ff9d5c';
      } else if (annotation.kind === 'neutron-star') {
        this.context.fillStyle = '#eff8ff';
        this.context.strokeStyle = '#6ac8ff';
      } else {
        this.context.fillStyle = '#ffe995';
        this.context.strokeStyle = '#ffbd5f';
      }
      this.context.lineWidth = 2;
      this.context.beginPath();
      this.context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
      this.context.fill();
      this.context.stroke();
      this.context.fillStyle = 'rgba(242,247,255,.9)';
      this.context.fillText(annotation.label, point.x + radius + 5, point.y - radius - 2);
    }
    this.context.restore();
  }

  private drawCells1d(frame: SimulationFrame, channel: ColorChannel, range: [number, number]): void {
    const left = 36;
    const right = this.cssWidth - 24;
    const top = this.cssHeight * 0.22;
    const bottom = this.cssHeight * 0.78;
    const xMin = -frame.boxSize / 2;
    const scale = (right - left) / frame.boxSize;
    this.projectedParticles = [];
    this.context.save();
    for (let i = 0; i < frame.count; i += 1) {
      const center = frame.positions[3 * i] ?? 0;
      const width = frame.cellWidths[i] ?? frame.boxSize / frame.count;
      const x = left + (center - width / 2 - xMin) * scale;
      const w = Math.max(0.5, width * scale);
      this.context.fillStyle = this.colorCss(frame, i, channel, range);
      this.context.fillRect(x, top, w + 0.25, bottom - top);
      if (frame.count <= 256) {
        this.context.strokeStyle = 'rgba(255,255,255,.16)';
        this.context.strokeRect(x + 0.5, top + 0.5, Math.max(0, w - 1), bottom - top - 1);
      }
      this.projectedParticles.push({ index: i, x: x + w / 2, y: (top + bottom) / 2, depth: 0, perspective: 1 });
    }
    this.context.strokeStyle = 'rgba(220,232,250,.6)';
    this.context.strokeRect(left, top, right - left, bottom - top);
    this.context.fillStyle = 'rgba(220,232,250,.75)';
    this.context.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    this.context.fillText((-frame.boxSize / 2).toPrecision(3), left, bottom + 18);
    this.context.textAlign = 'right';
    this.context.fillText((frame.boxSize / 2).toPrecision(3), right, bottom + 18);
    this.context.textAlign = 'center';
    this.context.fillText('x', (left + right) / 2, bottom + 18);
    this.context.textAlign = 'start';
    this.context.restore();
  }

  private formatLegendValue(value: number, logarithmic: boolean): string {
    const physical = logarithmic ? 10 ** value : value;
    if (!Number.isFinite(physical)) return '—';
    const absolute = Math.abs(physical);
    if ((absolute > 0 && absolute < 1e-3) || absolute >= 1e4) return physical.toExponential(2);
    return physical.toLocaleString(undefined, { maximumSignificantDigits: 4 });
  }

  private drawColorLegend(frame: SimulationFrame, channel: ColorChannel, range: [number, number]): void {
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
      const width = Math.min(260, Math.max(180, this.cssWidth * 0.32));
      const height = 30 + 19 * Math.max(1, entries.length);
      const x = Math.max(8, this.cssWidth - width - 12);
      const y = 12;
      this.context.fillStyle = 'rgba(3,8,18,.82)';
      this.context.fillRect(x, y, width, height);
      this.context.strokeStyle = 'rgba(150,181,220,.28)';
      this.context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
      this.context.fillStyle = 'rgba(235,243,255,.92)';
      this.context.fillText(label, x + 10, y + 15);
      entries.forEach((type, row) => {
        const cy = y + 34 + row * 19;
        this.context.fillStyle = TYPE_PALETTE[type % TYPE_PALETTE.length] ?? '#fff';
        this.context.beginPath();
        this.context.arc(x + 15, cy, 4.5, 0, 2 * Math.PI);
        this.context.fill();
        this.context.fillStyle = 'rgba(225,235,250,.88)';
        this.context.fillText(frame.metadata.particleTypeLabels[type] ?? `成分 ${type}`, x + 27, cy);
      });
      this.context.restore();
      return;
    }
    const panelWidth = Math.min(300, Math.max(220, this.cssWidth * 0.36));
    const panelHeight = 68;
    const x = Math.max(8, this.cssWidth - panelWidth - 12);
    const y = Math.max(8, this.cssHeight - panelHeight - 12);
    this.context.fillStyle = 'rgba(3,8,18,.82)';
    this.context.fillRect(x, y, panelWidth, panelHeight);
    this.context.strokeStyle = 'rgba(150,181,220,.28)';
    this.context.strokeRect(x + 0.5, y + 0.5, panelWidth - 1, panelHeight - 1);
    this.context.fillStyle = 'rgba(235,243,255,.92)';
    this.context.fillText(unit && unit !== 'dimensionless' ? `${label} [${unit}]` : label, x + 10, y + 13);
    const barX = x + 10;
    const barY = y + 25;
    const barWidth = panelWidth - 20;
    const gradient = this.context.createLinearGradient(barX, 0, barX + barWidth, 0);
    const diverging = frame.metadata.divergingChannels.includes(channel);
    for (let step = 0; step <= 16; step += 1) {
      const t = step / 16;
      const [r, g, b] = diverging ? this.divergingRgb(t) : this.continuousRgb(t);
      gradient.addColorStop(t, `rgb(${r} ${g} ${b})`);
    }
    this.context.fillStyle = gradient;
    this.context.fillRect(barX, barY, barWidth, 11);
    this.context.strokeStyle = 'rgba(255,255,255,.26)';
    this.context.strokeRect(barX + 0.5, barY + 0.5, barWidth - 1, 10);
    const logarithmic = frame.metadata.logarithmicChannels.includes(channel);
    this.context.fillStyle = 'rgba(220,232,248,.78)';
    this.context.textAlign = 'left';
    this.context.fillText(this.formatLegendValue(range[0], logarithmic), barX, y + 48);
    this.context.textAlign = 'right';
    this.context.fillText(this.formatLegendValue(range[1], logarithmic), barX + barWidth, y + 48);
    this.context.textAlign = 'center';
    this.context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    this.context.fillText(`${diverging ? 'zero-centered · ' : ''}3–97 percentile${logarithmic ? ' · log₁₀' : ''}`, x + panelWidth / 2, y + 61);
    this.context.textAlign = 'start';
    this.context.restore();
  }

  public draw(): void {
    this.drawBackground();
    if (!this.frame) {
      this.context.fillStyle = 'rgba(220,232,250,.72)';
      this.context.font = '500 15px system-ui, sans-serif';
      this.context.textAlign = 'center';
      this.context.fillText('初期条件を生成しています…', this.cssWidth / 2, this.cssHeight / 2);
      this.context.textAlign = 'start';
      return;
    }
    const frame = this.frame;
    const channel = this.selectedChannel(frame);
    const range = this.scalarRange(frame, channel);
    if (frame.metadata.renderPrimitive === 'cells-1d') {
      this.drawCells1d(frame, channel, range);
      this.drawColorLegend(frame, channel, range);
      return;
    }
    this.drawBox();
    this.drawAxes();
    this.prepareProjectedParticles(frame);
    if (this.visualization.displayMode === 'density' || this.visualization.displayMode === 'hybrid') {
      this.drawDensityMap(frame);
    }
    if (this.visualization.displayMode !== 'density') {
      this.drawParticles(frame, channel, range);
      this.drawVelocityVectors(frame);
      this.drawAnnotations(frame);
      this.drawColorLegend(frame, channel, range);
    } else {
      this.drawAnnotations(frame);
    }
  }

  private updateTooltip(event: PointerEvent): void {
    const frame = this.frame;
    if (!frame || this.projectedParticles.length === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let nearest: ProjectedParticle | null = null;
    let nearestDistance2 = frame.metadata.renderPrimitive === 'cells-1d' ? 900 : 100;
    for (const item of this.projectedParticles) {
      const dx = item.x - x;
      const dy = item.y - y;
      const distance2 = dx * dx + dy * dy;
      if (distance2 < nearestDistance2) {
        nearestDistance2 = distance2;
        nearest = item;
      }
    }
    if (!nearest) {
      this.tooltip.hidden = true;
      return;
    }
    const index = nearest.index;
    const offset = 3 * index;
    const type = frame.particleTypes[index] ?? 0;
    const component = frame.metadata.particleTypeLabels[type] ?? `成分 ${type}`;
    const withUnit = (value: number, unit: string) => `${Number.isFinite(value) ? value.toPrecision(4) : '—'}${unit && unit !== 'dimensionless' && unit !== 'categorical' ? ` ${unit}` : ''}`;
    const lines = [
      `<strong>${frame.metadata.renderPrimitive === 'cells-1d' ? 'cell' : 'particle'} ${index} · ${component}</strong>`,
      `x = ${withUnit(frame.positions[offset] ?? 0, frame.metadata.positionUnit)}`,
      frame.metadata.renderPrimitive === 'cells-1d' ? `Δx = ${withUnit(frame.cellWidths[index] ?? 0, frame.metadata.positionUnit)}` : '',
      frame.dimension >= 2 && frame.metadata.renderPrimitive !== 'cells-1d' ? `y = ${withUnit(frame.positions[offset + 1] ?? 0, frame.metadata.positionUnit)}` : '',
      frame.dimension === 3 ? `z = ${withUnit(frame.positions[offset + 2] ?? 0, frame.metadata.positionUnit)}` : '',
    ];
    for (const channel of frame.metadata.availableChannels) {
      if (channel === 'type') continue;
      const value = this.channelValue(frame, index, channel);
      if (!Number.isFinite(value)) continue;
      lines.push(`${frame.metadata.scalarLabels[channel]} = ${withUnit(value, frame.metadata.scalarUnits[channel])}`);
    }
    this.tooltip.innerHTML = lines.filter(Boolean).join('<br>');
    this.tooltip.style.left = `${clamp(x + 14, 8, this.cssWidth - 230)}px`;
    this.tooltip.style.top = `${clamp(y + 14, 8, this.cssHeight - 220)}px`;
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
