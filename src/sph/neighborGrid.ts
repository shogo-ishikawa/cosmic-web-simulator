import { minimumImage } from '../core/math.js';
import type { BoundaryMode, Dimension } from '../core/types.js';

interface CellCoordinate {
  x: number;
  y: number;
  z: number;
}

function modulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

export class NeighborGrid {
  private readonly positions: Float64Array;
  private readonly count: number;
  private readonly dimension: Dimension;
  private readonly boundary: BoundaryMode;
  private readonly boxSize: number;
  private readonly halfBox: number;
  private readonly cellSize: number;
  private readonly cellsPerAxis: number;
  private readonly cells = new Map<string, number[]>();
  private readonly particleCells: CellCoordinate[];

  public constructor(
    positions: Float64Array,
    count: number,
    dimension: Dimension,
    boundary: BoundaryMode,
    boxSize: number,
    supportRadius: number,
  ) {
    this.positions = positions;
    this.count = count;
    this.dimension = dimension;
    this.boundary = boundary;
    this.boxSize = boxSize;
    this.halfBox = boxSize / 2;
    this.cellSize = Math.max(supportRadius, 1e-9);
    this.cellsPerAxis = Math.max(1, Math.floor(boxSize / this.cellSize));
    this.particleCells = new Array<CellCoordinate>(count);
    this.build();
  }

  private key(coordinate: CellCoordinate): string {
    return `${coordinate.x},${coordinate.y},${coordinate.z}`;
  }

  private coordinateForPosition(x: number, y: number, z: number): CellCoordinate {
    let ix = Math.floor((x + this.halfBox) / this.cellSize);
    let iy = Math.floor((y + this.halfBox) / this.cellSize);
    let iz = this.dimension === 3 ? Math.floor((z + this.halfBox) / this.cellSize) : 0;
    if (this.boundary === 'periodic') {
      ix = modulo(ix, this.cellsPerAxis);
      iy = modulo(iy, this.cellsPerAxis);
      if (this.dimension === 3) iz = modulo(iz, this.cellsPerAxis);
    }
    return { x: ix, y: iy, z: iz };
  }

  private build(): void {
    for (let i = 0; i < this.count; i += 1) {
      const offset = 3 * i;
      const coordinate = this.coordinateForPosition(
        this.positions[offset] ?? 0,
        this.positions[offset + 1] ?? 0,
        this.positions[offset + 2] ?? 0,
      );
      this.particleCells[i] = coordinate;
      const key = this.key(coordinate);
      const cell = this.cells.get(key);
      if (cell) cell.push(i);
      else this.cells.set(key, [i]);
    }
  }

  private neighborCell(coordinate: CellCoordinate, dx: number, dy: number, dz: number): CellCoordinate {
    let x = coordinate.x + dx;
    let y = coordinate.y + dy;
    let z = this.dimension === 3 ? coordinate.z + dz : 0;
    if (this.boundary === 'periodic') {
      x = modulo(x, this.cellsPerAxis);
      y = modulo(y, this.cellsPerAxis);
      if (this.dimension === 3) z = modulo(z, this.cellsPerAxis);
    }
    return { x, y, z };
  }

  public displacement(i: number, j: number): [number, number, number] {
    const io = 3 * i;
    const jo = 3 * j;
    let dx = (this.positions[jo] ?? 0) - (this.positions[io] ?? 0);
    let dy = (this.positions[jo + 1] ?? 0) - (this.positions[io + 1] ?? 0);
    let dz = this.dimension === 3 ? (this.positions[jo + 2] ?? 0) - (this.positions[io + 2] ?? 0) : 0;
    if (this.boundary === 'periodic') {
      dx = minimumImage(dx, this.boxSize);
      dy = minimumImage(dy, this.boxSize);
      if (this.dimension === 3) dz = minimumImage(dz, this.boxSize);
    }
    return [dx, dy, dz];
  }

  public forEachNeighbor(i: number, callback: (j: number, dx: number, dy: number, dz: number) => void): void {
    const coordinate = this.particleCells[i];
    if (!coordinate) return;
    const visitedCells = new Set<string>();
    const zMinimum = this.dimension === 3 ? -1 : 0;
    const zMaximum = this.dimension === 3 ? 1 : 0;
    for (let dz = zMinimum; dz <= zMaximum; dz += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const neighborCoordinate = this.neighborCell(coordinate, dx, dy, dz);
          const key = this.key(neighborCoordinate);
          if (visitedCells.has(key)) continue;
          visitedCells.add(key);
          const particles = this.cells.get(key);
          if (!particles) continue;
          for (const j of particles) {
            const displacement = this.displacement(i, j);
            callback(j, displacement[0], displacement[1], displacement[2]);
          }
        }
      }
    }
  }

  public forEachPair(callback: (i: number, j: number, dx: number, dy: number, dz: number) => void): void {
    for (let i = 0; i < this.count; i += 1) {
      this.forEachNeighbor(i, (j, dx, dy, dz) => {
        if (j <= i) return;
        callback(i, j, dx, dy, dz);
      });
    }
  }
}
