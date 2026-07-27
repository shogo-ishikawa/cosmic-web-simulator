import type { Dimension, GravityLaw } from '../core/types.js';

export interface BarnesHutOptions {
  dimension: Dimension;
  gravityLaw: GravityLaw;
  gravityConstant: number;
  softening: number;
  openingAngle: number;
  leafCapacity?: number;
  maximumDepth?: number;
}

function buildTree(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: Required<BarnesHutOptions>,
): { root: TreeNode; nodeCount: number } {
  const root = determineRoot(positions, count, options.dimension);
  for (let i = 0; i < count; i += 1) {
    insertParticle(root, i, positions, options.leafCapacity, options.maximumDepth);
  }
  accumulateMass(root, positions, masses);

  let nodeCount = 0;
  const stack: TreeNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    nodeCount += 1;
    if (node.children) stack.push(...node.children);
  }
  return { root, nodeCount };
}

export function computeBarnesHutGravityRange(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: BarnesHutOptions,
  startIndex: number,
  endIndex: number,
): { accelerations: Float64Array; maximumAcceleration: number; nodeCount: number; startIndex: number } {
  const resolved: Required<BarnesHutOptions> = {
    ...options,
    leafCapacity: options.leafCapacity ?? 4,
    maximumDepth: options.maximumDepth ?? 32,
  };
  const start = Math.max(0, Math.min(count, Math.round(startIndex)));
  const end = Math.max(start, Math.min(count, Math.round(endIndex)));
  const accelerations = new Float64Array(3 * (end - start));
  if (count === 0 || end <= start) {
    return { accelerations, maximumAcceleration: 0, nodeCount: 0, startIndex: start };
  }

  const { root, nodeCount } = buildTree(positions, masses, count, resolved);
  let maximumAcceleration = 0;
  for (let i = start; i < end; i += 1) {
    const acceleration: [number, number, number] = [0, 0, 0];
    addNodeForce(i, root, positions, masses, resolved, acceleration);
    const outputOffset = 3 * (i - start);
    accelerations[outputOffset] = acceleration[0];
    accelerations[outputOffset + 1] = acceleration[1];
    accelerations[outputOffset + 2] = resolved.dimension === 3 ? acceleration[2] : 0;
    maximumAcceleration = Math.max(
      maximumAcceleration,
      Math.sqrt(acceleration[0] ** 2 + acceleration[1] ** 2 + acceleration[2] ** 2),
    );
  }
  return { accelerations, maximumAcceleration, nodeCount, startIndex: start };
}

class TreeNode {
  public readonly centerX: number;
  public readonly centerY: number;
  public readonly centerZ: number;
  public readonly halfSize: number;
  public readonly depth: number;
  public readonly dimension: Dimension;
  public indices: number[] = [];
  public children: TreeNode[] | null = null;
  public mass = 0;
  public centerOfMassX = 0;
  public centerOfMassY = 0;
  public centerOfMassZ = 0;

  public constructor(
    centerX: number,
    centerY: number,
    centerZ: number,
    halfSize: number,
    depth: number,
    dimension: Dimension,
  ) {
    this.centerX = centerX;
    this.centerY = centerY;
    this.centerZ = centerZ;
    this.halfSize = halfSize;
    this.depth = depth;
    this.dimension = dimension;
  }

  public contains(x: number, y: number, z: number): boolean {
    return (
      x >= this.centerX - this.halfSize &&
      x <= this.centerX + this.halfSize &&
      y >= this.centerY - this.halfSize &&
      y <= this.centerY + this.halfSize &&
      (this.dimension === 2 || (z >= this.centerZ - this.halfSize && z <= this.centerZ + this.halfSize))
    );
  }
}

function childIndex(node: TreeNode, x: number, y: number, z: number): number {
  let index = 0;
  if (x >= node.centerX) index |= 1;
  if (y >= node.centerY) index |= 2;
  if (node.dimension === 3 && z >= node.centerZ) index |= 4;
  return index;
}

function createChildren(node: TreeNode): TreeNode[] {
  const childHalf = node.halfSize / 2;
  const childCount = node.dimension === 3 ? 8 : 4;
  const children: TreeNode[] = [];
  for (let index = 0; index < childCount; index += 1) {
    const sx = (index & 1) !== 0 ? 1 : -1;
    const sy = (index & 2) !== 0 ? 1 : -1;
    const sz = node.dimension === 3 && (index & 4) !== 0 ? 1 : -1;
    children.push(
      new TreeNode(
        node.centerX + sx * childHalf,
        node.centerY + sy * childHalf,
        node.dimension === 3 ? node.centerZ + sz * childHalf : 0,
        childHalf,
        node.depth + 1,
        node.dimension,
      ),
    );
  }
  return children;
}

function insertParticle(
  node: TreeNode,
  particleIndex: number,
  positions: Float64Array,
  leafCapacity: number,
  maximumDepth: number,
): void {
  const offset = 3 * particleIndex;
  const x = positions[offset] ?? 0;
  const y = positions[offset + 1] ?? 0;
  const z = positions[offset + 2] ?? 0;

  if (node.children === null && (node.indices.length < leafCapacity || node.depth >= maximumDepth)) {
    node.indices.push(particleIndex);
    return;
  }

  if (node.children === null) {
    node.children = createChildren(node);
    const previous = node.indices;
    node.indices = [];
    for (const previousIndex of previous) {
      const previousOffset = 3 * previousIndex;
      const previousChildIndex = childIndex(
        node,
        positions[previousOffset] ?? 0,
        positions[previousOffset + 1] ?? 0,
        positions[previousOffset + 2] ?? 0,
      );
      const child = node.children[previousChildIndex];
      if (child) insertParticle(child, previousIndex, positions, leafCapacity, maximumDepth);
    }
  }

  const index = childIndex(node, x, y, z);
  const child = node.children[index];
  if (child) insertParticle(child, particleIndex, positions, leafCapacity, maximumDepth);
}

function accumulateMass(node: TreeNode, positions: Float64Array, masses: Float64Array): void {
  node.mass = 0;
  node.centerOfMassX = 0;
  node.centerOfMassY = 0;
  node.centerOfMassZ = 0;

  if (node.children === null) {
    for (const index of node.indices) {
      const mass = masses[index] ?? 0;
      const offset = 3 * index;
      node.mass += mass;
      node.centerOfMassX += mass * (positions[offset] ?? 0);
      node.centerOfMassY += mass * (positions[offset + 1] ?? 0);
      node.centerOfMassZ += mass * (positions[offset + 2] ?? 0);
    }
  } else {
    for (const child of node.children) {
      accumulateMass(child, positions, masses);
      node.mass += child.mass;
      node.centerOfMassX += child.mass * child.centerOfMassX;
      node.centerOfMassY += child.mass * child.centerOfMassY;
      node.centerOfMassZ += child.mass * child.centerOfMassZ;
    }
  }

  if (node.mass > 0) {
    node.centerOfMassX /= node.mass;
    node.centerOfMassY /= node.mass;
    node.centerOfMassZ /= node.mass;
  }
}

function determineRoot(positions: Float64Array, count: number, dimension: Dimension): TreeNode {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < count; i += 1) {
    const offset = 3 * i;
    const x = positions[offset] ?? 0;
    const y = positions[offset + 1] ?? 0;
    const z = dimension === 3 ? positions[offset + 2] ?? 0 : 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }

  if (!Number.isFinite(minX)) return new TreeNode(0, 0, 0, 1, 0, dimension);
  const centerX = 0.5 * (minX + maxX);
  const centerY = 0.5 * (minY + maxY);
  const centerZ = dimension === 3 ? 0.5 * (minZ + maxZ) : 0;
  const span = Math.max(maxX - minX, maxY - minY, dimension === 3 ? maxZ - minZ : 0, 1e-6);
  return new TreeNode(centerX, centerY, centerZ, 0.500001 * span + 1e-9, 0, dimension);
}

function addNodeForce(
  targetIndex: number,
  node: TreeNode,
  positions: Float64Array,
  masses: Float64Array,
  options: Required<BarnesHutOptions>,
  acceleration: [number, number, number],
): void {
  if (node.mass <= 0) return;
  const offset = 3 * targetIndex;
  const targetX = positions[offset] ?? 0;
  const targetY = positions[offset + 1] ?? 0;
  const targetZ = options.dimension === 3 ? positions[offset + 2] ?? 0 : 0;

  if (node.children === null) {
    for (const sourceIndex of node.indices) {
      if (sourceIndex === targetIndex) continue;
      const sourceOffset = 3 * sourceIndex;
      const dx = (positions[sourceOffset] ?? 0) - targetX;
      const dy = (positions[sourceOffset + 1] ?? 0) - targetY;
      const dz = options.dimension === 3 ? (positions[sourceOffset + 2] ?? 0) - targetZ : 0;
      const r2 = dx * dx + dy * dy + dz * dz + options.softening * options.softening;
      const factor =
        options.gravityLaw === 'poisson-2d-log'
          ? options.gravityConstant * (masses[sourceIndex] ?? 0) / r2
          : options.gravityConstant * (masses[sourceIndex] ?? 0) / (r2 * Math.sqrt(r2));
      acceleration[0] += factor * dx;
      acceleration[1] += factor * dy;
      acceleration[2] += factor * dz;
    }
    return;
  }

  const dx = node.centerOfMassX - targetX;
  const dy = node.centerOfMassY - targetY;
  const dz = options.dimension === 3 ? node.centerOfMassZ - targetZ : 0;
  const distance2 = dx * dx + dy * dy + dz * dz + options.softening * options.softening;
  const distance = Math.sqrt(distance2);
  const containsTarget = node.contains(targetX, targetY, targetZ);
  const acceptable = !containsTarget && (2 * node.halfSize) / Math.max(distance, 1e-12) < options.openingAngle;

  if (acceptable) {
    const factor =
      options.gravityLaw === 'poisson-2d-log'
        ? options.gravityConstant * node.mass / distance2
        : options.gravityConstant * node.mass / (distance2 * distance);
    acceleration[0] += factor * dx;
    acceleration[1] += factor * dy;
    acceleration[2] += factor * dz;
    return;
  }

  for (const child of node.children) addNodeForce(targetIndex, child, positions, masses, options, acceleration);
}

export function computeBarnesHutGravity(
  positions: Float64Array,
  masses: Float64Array,
  count: number,
  options: BarnesHutOptions,
  output?: Float64Array,
): { accelerations: Float64Array; maximumAcceleration: number; nodeCount: number } {
  const resolved: Required<BarnesHutOptions> = {
    ...options,
    leafCapacity: options.leafCapacity ?? 4,
    maximumDepth: options.maximumDepth ?? 32,
  };
  const accelerations = output && output.length === 3 * count ? output : new Float64Array(3 * count);
  accelerations.fill(0);
  if (count === 0) return { accelerations, maximumAcceleration: 0, nodeCount: 0 };

  const { root, nodeCount } = buildTree(positions, masses, count, resolved);

  let maximumAcceleration = 0;
  for (let i = 0; i < count; i += 1) {
    const acceleration: [number, number, number] = [0, 0, 0];
    addNodeForce(i, root, positions, masses, resolved, acceleration);
    const offset = 3 * i;
    accelerations[offset] = acceleration[0];
    accelerations[offset + 1] = acceleration[1];
    accelerations[offset + 2] = resolved.dimension === 3 ? acceleration[2] : 0;
    maximumAcceleration = Math.max(
      maximumAcceleration,
      Math.sqrt(acceleration[0] ** 2 + acceleration[1] ** 2 + acceleration[2] ** 2),
    );
  }

  return { accelerations, maximumAcceleration, nodeCount };
}
