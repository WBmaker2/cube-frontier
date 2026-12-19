import { raycast } from './raycast';
const one = (bx: number, by: number, bz: number) => (x: number, y: number, z: number) => x === bx && y === by && z === bz;

test('hits a block straight ahead and reports the face normal', () => {
  const r = raycast([0.5, 0.5, 0.5], [1, 0, 0], 5, one(3, 0, 0));
  expect(r).toEqual({ hit: [3, 0, 0], face: [-1, 0, 0] });
});
test('hits from above with +y normal', () => {
  expect(raycast([0.5, 5.5, 0.5], [0, -1, 0], 5, one(0, 1, 0))).toEqual({ hit: [0, 1, 0], face: [0, 1, 0] });
});
test('does not reach past 5 blocks', () => {
  expect(raycast([0.5, 0.5, 0.5], [1, 0, 0], 5, one(7, 0, 0))).toBeNull();
});
test('diagonal ray', () => {
  const r = raycast([0.5, 0.5, 0.5], [1, 1, 0], 5, one(2, 2, 0));
  expect(r?.hit).toEqual([2, 2, 0]);
});
