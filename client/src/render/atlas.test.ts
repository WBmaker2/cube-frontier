import { proceduralAtlas, makeTileLookup, averageTiles } from './atlas';
import { ALL_TILE_NAMES } from './tiles';
import { Block } from '@shared/blocks';

test('procedural atlas covers every tile name and is a power of two', () => {
  const a = proceduralAtlas();
  for (const n of ALL_TILE_NAMES) expect(a.meta.tiles[n]).toBeDefined();
  expect(Math.log2(a.meta.size) % 1).toBe(0);
  expect(a.pixels.length).toBe(a.meta.size * a.meta.size * 4);
});

test('procedural atlas is deterministic', () => {
  expect(Buffer.from(proceduralAtlas().pixels).equals(Buffer.from(proceduralAtlas().pixels))).toBe(true);
});

test('tile lookup uses top tile for +y face and falls back to missing', () => {
  const a = proceduralAtlas();
  const look = makeTileLookup(a.meta);
  expect(look(Block.MossDirt, 2)).toEqual(a.meta.tiles['moss_top']);
  expect(look(Block.MossDirt, 0)).toEqual(a.meta.tiles['moss_side']);
  expect(look(999 as Block, 0)).toEqual(a.meta.tiles['missing']);
});

test('glass and leaves tiles contain transparent pixels', () => {
  const a = proceduralAtlas();
  const alphaIn = (name: string) => {
    const [c, r] = a.meta.tiles[name]; let min = 255;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) min = Math.min(min, a.pixels[(((r * 16 + y) * a.meta.size) + c * 16 + x) * 4 + 3]);
    return min;
  };
  expect(alphaIn('glass')).toBeLessThan(255);
  expect(alphaIn('leaves')).toBeLessThan(255);
  expect(alphaIn('dirt')).toBe(255);
});

test('tile averages: colour of the visible texels; only mostly-filled cut-out tiles may turn solid far away', () => {
  const size = 6, tile = 2, px = new Uint8Array(size * size * 4);
  const put = (x: number, y: number, c: number[]) => px.set(c, (y * size + x) * 4);
  put(0, 0, [200, 100, 0, 255]); put(1, 0, [100, 50, 0, 255]); // tile (0,0): half cut out, like leaves
  for (let y = 0; y < 2; y++) for (let x = 2; x < 4; x++) put(x, y, [10, 20, 30, 255]); // tile (1,0): solid
  for (let y = 0; y < 2; y++) for (let x = 4; x < 6; x++) put(x, y, [40, 90, 160, 170]); // tile (2,0): see-through water
  put(0, 2, [1, 1, 1, 255]); // tile (0,1): thin frame, like glass
  const avg = averageTiles(px, size, tile), at = (i: number) => Array.from(avg.slice(i * 4, i * 4 + 4));
  expect(at(0)).toEqual([150, 75, 0, 255]);
  expect(at(1)).toEqual([10, 20, 30, 255]);
  expect(at(2)[3]).toBe(0);
  expect(at(3)[3]).toBe(0);
});
