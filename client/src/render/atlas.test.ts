import { proceduralAtlas, makeTileLookup } from './atlas';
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
