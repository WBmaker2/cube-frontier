import { greedyMesh, type MeshData } from './mesher';
import { Block } from '@shared/blocks';

const empty = () => new Uint8Array(4096);
const idx = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x;
const quads = (m: MeshData) => m.indices.length / 6;
const none = [null, null, null, null, null, null] as (Uint8Array | null)[];

test('single block → 6 quads, 24 vertices, 36 indices', () => {
  const b = empty(); b[idx(5, 5, 5)] = Block.Dirt;
  const { opaque } = greedyMesh(b, none);
  expect(quads(opaque)).toBe(6);
  expect(opaque.positions.length / 3).toBe(24);
  expect(opaque.indices.length).toBe(36);
});

test('a full 16x16 floor of one block merges its top into one quad', () => {
  const b = empty();
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) b[idx(x, 0, z)] = Block.Greystone;
  const { opaque } = greedyMesh(b, none);
  expect(quads(opaque)).toBe(6); // top, bottom and 4 sides each merged
});

test('touching blocks hide shared faces', () => {
  const b = empty(); b[idx(1, 1, 1)] = Block.Dirt; b[idx(2, 1, 1)] = Block.Dirt;
  expect(quads(greedyMesh(b, none).opaque)).toBe(6);
  b[idx(2, 1, 1)] = Block.Clay; // different block: faces don't merge but shared face still hidden
  expect(quads(greedyMesh(b, none).opaque)).toBe(10);
});

test('opaque neighbour sub-chunk hides boundary faces', () => {
  const b = empty(); b[idx(15, 3, 3)] = Block.Dirt;
  const full = new Uint8Array(4096).fill(Block.Greystone);
  const n = [full, null, null, null, null, null]; // +x neighbour
  expect(quads(greedyMesh(b, n).opaque)).toBe(5);
});

test('glass goes to the transparent mesh; glass next to glass hides shared face', () => {
  const b = empty(); b[idx(1, 1, 1)] = Block.Glass; b[idx(2, 1, 1)] = Block.Glass;
  const m = greedyMesh(b, none);
  expect(quads(m.opaque)).toBe(0);
  expect(quads(m.transparent)).toBe(6);
});

test('faces with different light do not merge', () => {
  const b = empty(); b[idx(1, 1, 1)] = Block.Dirt; b[idx(2, 1, 1)] = Block.Dirt;
  const lit = greedyMesh(b, none, (x) => (x === 1 ? 1 : 0.5));
  expect(quads(lit.opaque)).toBe(10); // top, bottom, front, back split in two; ±x faces stay single
});

test('solid block faces facing a dirt block of another sub are hidden, glass faces visible', () => {
  const b = empty(); b[idx(0, 0, 0)] = Block.Dirt;
  const glassN = new Uint8Array(4096).fill(Block.Glass);
  expect(quads(greedyMesh(b, [null, glassN, null, null, null, null]).opaque)).toBe(6);
});

test('a half block is 6 quads from y 0 to 0.5, and leaves the block under it its top face', () => {
  const b = empty(); b[idx(5, 5, 5)] = Block.CobbleSlab; b[idx(5, 4, 5)] = Block.Dirt;
  const { opaque } = greedyMesh(b, none);
  expect(quads(opaque)).toBe(6 + 6 - 1); // the slab's bottom face is hidden by the dirt; the dirt's top is not
  const ys = new Set<number>();
  for (let i = 0; i < opaque.positions.length; i += 3) if (opaque.positions[i] >= 5 && opaque.positions[i] <= 6 && opaque.positions[i + 1] > 5) ys.add(opaque.positions[i + 1]);
  expect([...ys]).toEqual([5.5]);
});

test('a step is two boxes', () => {
  const b = empty(); b[idx(5, 5, 5)] = Block.CobbleStair;
  expect(quads(greedyMesh(b, none).opaque)).toBe(12);
});

test('draws a cross plant as two crossing quads, both sides, in the see-through mesh', () => {
  const b = empty(); b[idx(3, 3, 3)] = Block.GrassTuft;
  const { opaque, transparent } = greedyMesh(b, none);
  expect(quads(transparent)).toBe(4);
  expect(quads(opaque)).toBe(0);
  // the planes run corner to corner through the cell
  const xs = [...transparent.positions].filter((_, i) => i % 3 === 0);
  expect(Math.min(...xs)).toBe(3); expect(Math.max(...xs)).toBe(4);
});

test('a plant does not hide the faces of the block under it', () => {
  const b = empty(); b[idx(3, 3, 3)] = Block.GrassTuft; b[idx(3, 2, 3)] = Block.Dirt;
  expect(quads(greedyMesh(b, none).opaque)).toBe(6);
});
