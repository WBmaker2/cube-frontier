import { shapeBoxes } from '@shared/shapes';
import { Block } from '@shared/blocks';
import { raycast } from './raycast';
const one = (bx: number, by: number, bz: number) => (x: number, y: number, z: number) => x === bx && y === by && z === bz;

test('hits a block straight ahead and reports the face normal', () => {
  const r = raycast([0.5, 0.5, 0.5], [1, 0, 0], 5, one(3, 0, 0));
  expect(r).toMatchObject({ hit: [3, 0, 0], face: [-1, 0, 0] });
  expect(r!.point[0]).toBeCloseTo(3);
});
test('hits from above with +y normal', () => {
  expect(raycast([0.5, 5.5, 0.5], [0, -1, 0], 5, one(0, 1, 0))).toMatchObject({ hit: [0, 1, 0], face: [0, 1, 0] });
});
test('does not reach past 5 blocks', () => {
  expect(raycast([0.5, 0.5, 0.5], [1, 0, 0], 5, one(7, 0, 0))).toBeNull();
});
test('diagonal ray', () => {
  const r = raycast([0.5, 0.5, 0.5], [1, 1, 0], 5, one(2, 2, 0));
  expect(r?.hit).toEqual([2, 2, 0]);
});

test('a half block is hit on its top half-way down, and missed above it', () => {
  const slab = (x: number, y: number, z: number) => (x === 0 && y === 0 && z === 3 ? shapeBoxes(Block.CobbleSlab) : null);
  expect(raycast([0.5, 0.75, 0.5], [0, 0, 1], 5, slab)).toBeNull();
  const down = raycast([0.5, 2.5, 3.5], [0, -1, 0], 5, slab);
  expect(down).toMatchObject({ hit: [0, 0, 3], face: [0, 1, 0] });
  expect(down!.point[1]).toBeCloseTo(0.5);
  const side = raycast([0.5, 0.25, 0.5], [0, 0, 1], 5, slab);
  expect(side).toMatchObject({ hit: [0, 0, 3], face: [0, 0, -1] });
});
