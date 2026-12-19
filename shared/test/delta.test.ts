import { encodeDelta, decodeDelta, applyDelta, mergeDelta, pruneDelta, type SubDelta } from '../src/delta';
import { Block } from '../src/blocks';

test('round trip', () => {
  const d: SubDelta = new Map([[0, Block.Dirt], [4095, Block.Glass], [300, Block.Air]]);
  expect(decodeDelta(encodeDelta(d))).toEqual(d);
});
test('empty delta encodes to 0 bytes', () => {
  expect(encodeDelta(new Map()).length).toBe(0);
  expect(decodeDelta(new Uint8Array(0))).toEqual(new Map());
});
test('3 bytes per entry', () => {
  expect(encodeDelta(new Map([[1, 2], [3, 4]])).length).toBe(6);
});
test('setting the same cell twice keeps the last value', () => {
  const a: SubDelta = new Map([[5, Block.Dirt]]), b: SubDelta = new Map([[5, Block.Clay]]);
  expect(mergeDelta(a, b).get(5)).toBe(Block.Clay);
});
test('apply overlays changes on generated base without mutating it', () => {
  const base = new Uint8Array(4096).fill(Block.Greystone);
  const out = applyDelta(base, new Map([[7, Block.Air]]));
  expect(out[7]).toBe(Block.Air); expect(base[7]).toBe(Block.Greystone);
});
test('prune removes cells equal to the generated terrain', () => {
  const base = new Uint8Array(4096).fill(Block.Greystone);
  const d: SubDelta = new Map([[1, Block.Greystone], [2, Block.Air]]);
  expect([...pruneDelta(base, d).keys()]).toEqual([2]);
});
test('bad length or out-of-range index decodes to null', () => {
  expect(decodeDelta(new Uint8Array([0, 1]))).toBeNull();
  expect(decodeDelta(new Uint8Array([0x10, 0x00, 1]))).toBeNull(); // index 4096
});
