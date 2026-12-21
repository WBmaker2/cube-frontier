import { Block, isReplaceable, plantSoil } from '../src/blocks';
import { shapeBoxes, pickBoxes } from '../src/shapes';

test('cross plants do not collide but can be aimed at', () => {
  for (const b of [Block.GrassTuft, Block.MarshCapPlant, Block.LanternShroom]) {
    expect(shapeBoxes(b)).toBeNull();
    const box = pickBoxes(b)![0];
    expect(box[4]).toBeLessThan(1); // a short box, not the whole cell
  }
});

test('bushes are walked through and aimed at as a whole cell', () => {
  expect(shapeBoxes(Block.BerryBush)).toBeNull();
  expect(pickBoxes(Block.BerryBush)).toEqual([[0, 0, 0, 1, 1, 1]]);
  expect(pickBoxes(Block.Air)).toBeNull();
  expect(pickBoxes(Block.Water)).toBeNull();
  expect(pickBoxes(Block.CobbleSlab)).toEqual(shapeBoxes(Block.CobbleSlab));
});

test('only air, water and grass tufts are replaced by a placed block', () => {
  expect([Block.Air, Block.Water, Block.GrassTuft].every(isReplaceable)).toBe(true);
  expect([Block.BerryBush, Block.MarshCapPlant, Block.Dirt].some(isReplaceable)).toBe(false);
});

test('plants say which ground they grow on', () => {
  expect(plantSoil(Block.BerryBushBare)).toEqual([Block.Dirt, Block.MossDirt, Block.FrostSnow]);
  expect(plantSoil(Block.MarshCapPlant)).toContain(Block.Clay);
  expect(plantSoil(Block.Cobble)).toBeNull();
});
