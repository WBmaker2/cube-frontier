import { Block, BLOCKS, SHAPED_MATERIALS, SLAB_TOP_BASE, STAIR_BASE } from './blocks';

/** An axis-aligned box inside one block cell: [x0, y0, z0, x1, y1, z1], each 0..1. */
export type Box = readonly [number, number, number, number, number, number];

export const FULL: readonly Box[] = [[0, 0, 0, 1, 1, 1]];
const SLAB: readonly Box[] = [[0, 0, 0, 1, 0.5, 1]];
const SLAB_TOP: readonly Box[] = [[0, 0.5, 0, 1, 1, 1]];
// the bottom half plus the tall half on the facing side (0 +x, 1 -x, 2 +z, 3 -z)
const STAIR: readonly (readonly Box[])[] = [
  [[0, 0, 0, 1, 0.5, 1], [0.5, 0.5, 0, 1, 1, 1]],
  [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 0.5, 1, 1]],
  [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0.5, 1, 1, 1]],
  [[0, 0, 0, 1, 0.5, 1], [0, 0.5, 0, 1, 1, 0.5]],
];

/** The boxes a block collides with and is drawn from; null when it is not solid. */
export function shapeBoxes(b: number): readonly Box[] | null {
  const d = BLOCKS[b];
  if (!d?.solid) return null;
  if (d.shape === 'slab') return SLAB;
  if (d.shape === 'slabTop') return SLAB_TOP;
  if (d.shape === 'stair') return STAIR[d.facing ?? 0];
  return FULL;
}

const CROSS_PICK: readonly Box[] = [[0.2, 0, 0.2, 0.8, 0.7, 0.8]];
/** The boxes a ray aims at: the solid shape, a short box for cross plants, the whole cell for other see-through blocks. */
export function pickBoxes(b: number): readonly Box[] | null {
  if (b === Block.Air || b === Block.Water || !BLOCKS[b]) return null;
  if (BLOCKS[b].shape === 'cross') return CROSS_PICK;
  return shapeBoxes(b) ?? FULL;
}

/** Is the point (world coordinates, fractional) inside a solid part of the block `b` at its cell? */
export function pointInBlock(b: number, x: number, y: number, z: number): boolean {
  const boxes = shapeBoxes(b); if (!boxes) return false;
  const fx = x - Math.floor(x), fy = y - Math.floor(y), fz = z - Math.floor(z);
  return boxes.some((q) => fx >= q[0] && fx < q[3] && fy >= q[1] && fy < q[4] && fz >= q[2] && fz < q[5]);
}

/**
 * Which block an item becomes when placed: a slab goes on top when placed under a block or on the upper half
 * of a side, a step's tall side faces away from the player (so you walk up it).
 */
export function placedBlock(item: number, face: readonly number[], fracY: number, yaw: number): number {
  const i = SHAPED_MATERIALS.findIndex(([, slab, stair]) => slab === item || stair === item);
  if (i < 0) return item;
  const [, slab] = SHAPED_MATERIALS[i];
  if (item === slab) return face[1] === -1 || (face[1] === 0 && fracY > 0.5) ? SLAB_TOP_BASE + i : slab;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const facing = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 0 : 1) : fz > 0 ? 2 : 3;
  return facing === 0 ? item : STAIR_BASE + i * 3 + facing - 1;
}

export { Block };
