import { ChunkStore } from './chunkStore';
import { Block } from '@shared/blocks';

test('set then get returns the block once its sub is loaded', () => {
  const s = new ChunkStore();
  s.putSub(1, 1, 1, new Uint8Array(4096));
  s.set(17, 18, 19, Block.Clay);
  expect(s.get(17, 18, 19)).toBe(Block.Clay);
  expect(s.get(500, 5, 5)).toBe(Block.Air); // unloaded → air
});

test('change notifies own sub and neighbours touching the border', () => {
  const s = new ChunkStore();
  for (const [x, y, z] of [[1, 1, 1], [0, 1, 1], [1, 0, 1], [1, 1, 0]]) s.putSub(x, y, z, new Uint8Array(4096));
  const seen: string[] = [];
  s.onChange((cx, cy, cz) => seen.push(`${cx},${cy},${cz}`));
  s.set(16, 16, 16, Block.Dirt); // corner of sub (1,1,1): touches -x, -y, -z neighbours
  expect(seen.sort()).toEqual(['0,1,1', '1,0,1', '1,1,0', '1,1,1']);
  seen.length = 0;
  s.set(20, 20, 20, Block.Dirt); // interior
  expect(seen).toEqual(['1,1,1']);
});

test('column height tracks the highest opaque block', () => {
  const s = new ChunkStore();
  const sub = new Uint8Array(4096); sub[(5 << 8) | (3 << 4) | 2] = Block.Greystone; // local (2,5,3)
  s.putSub(0, 2, 0, sub);
  expect(s.heightAt(2, 3)).toBe(37);
  s.set(2, 40, 3, Block.Glass); // not opaque
  expect(s.heightAt(2, 3)).toBe(37);
  s.putSub(0, 3, 0, new Uint8Array(4096));
  s.set(2, 50, 3, Block.Dirt);
  expect(s.heightAt(2, 3)).toBe(50);
  s.set(2, 50, 3, Block.Air);
  expect(s.heightAt(2, 3)).toBe(37);
});

test('drop forgets a sub', () => {
  const s = new ChunkStore();
  s.putSub(2, 0, 2, new Uint8Array(4096).fill(Block.Dirt));
  s.drop(2, 0, 2);
  expect(s.getSub(2, 0, 2)).toBeUndefined();
});
