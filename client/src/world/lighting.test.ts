import { makeLightFn, unpackLight } from './lighting';
import { Block } from '@shared/blocks';

const idx = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x;
const heights = (h: number) => new Int16Array(18 * 18).fill(h);

test('cells above the column top get full sky light, buried cells get none', () => {
  const sub = new Uint8Array(4096);
  const f = makeLightFn(sub, [null, null, null, null, null, null], 0, heights(5));
  expect(unpackLight(f(3, 10, 3)).sky).toBe(15);
  expect(unpackLight(f(3, 2, 3)).sky).toBe(0);
});

test('glowstone lights nearby cells falling off by distance', () => {
  const sub = new Uint8Array(4096); sub[idx(8, 8, 8)] = Block.Glowstone;
  const f = makeLightFn(sub, [null, null, null, null, null, null], 0, heights(127));
  expect(unpackLight(f(9, 8, 8)).block).toBe(14);
  expect(unpackLight(f(8, 8, 12)).block).toBe(11);
  expect(unpackLight(f(0, 0, 0)).block).toBe(0);
});

test('light from a source in a neighbour sub crosses the border', () => {
  const sub = new Uint8Array(4096);
  const nb = new Uint8Array(4096); nb[idx(0, 5, 5)] = Block.Glowstone; // +x neighbour local (0,5,5) == (16,5,5)
  const f = makeLightFn(sub, [nb, null, null, null, null, null], 0, heights(127));
  expect(unpackLight(f(15, 5, 5)).block).toBe(14);
});
