import { RECIPES, craftable, craft, stationsNear, type Station } from '../src/recipes';
import { emptyInventory, addItem, countItem } from '../src/inventory';
import { ITEMS, ItemId, toolItem, Tier } from '../src/items';
import { Block } from '../src/blocks';

test('every item in recipes.json exists in items.ts', () => {
  for (const r of RECIPES) {
    expect(ITEMS[r.out.item], `${r.id} out`).toBeTruthy();
    for (const i of r.in) expect(ITEMS[i.item], `${r.id} in ${i.item}`).toBeTruthy();
    expect(['hand', 'anvil', 'smelter', 'altar']).toContain(r.station);
  }
  expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
});

test('recipes missing materials are not craftable', () => {
  const inv = emptyInventory();
  expect(craftable(inv, [])).toEqual([]);
  addItem(inv, Block.SilverBirchLog, 1);
  const ids = craftable(inv, []).map((r) => r.id);
  expect(ids).toContain('silverbirch_plank');
  expect(ids).not.toContain('stick_silverbirch');
});

test('anvil recipes only show near a workshop anvil', () => {
  const inv = emptyInventory();
  addItem(inv, Block.SilverBirchPlank, 20); addItem(inv, ItemId.Stick, 10);
  const hammer = 'hammer_wood_silverbirch';
  expect(craftable(inv, []).map((r) => r.id)).not.toContain(hammer);
  expect(craftable(inv, ['anvil']).map((r) => r.id)).toContain(hammer);
});

test('craft consumes inputs and adds output; null when not allowed', () => {
  const inv = emptyInventory();
  addItem(inv, Block.SilverBirchLog, 2);
  const after = craft(inv, 'silverbirch_plank', []);
  expect(after).not.toBeNull();
  expect(countItem(after!, Block.SilverBirchLog)).toBe(1);
  expect(countItem(after!, Block.SilverBirchPlank)).toBe(4);
  expect(countItem(inv, Block.SilverBirchLog)).toBe(2); // original untouched
  expect(craft(inv, 'hammer_wood_silverbirch', [])).toBeNull();
  expect(craft(inv, 'nope', ['anvil'])).toBeNull();
});

test('stationsNear finds stations within 4 blocks only', () => {
  const at = (ax: number, ay: number, az: number) => (b: number) => (x: number, y: number, z: number) => (x === ax && y === ay && z === az ? b : Block.Air);
  expect(stationsNear(at(14, 10, 10)(Block.WorkshopAnvil), 10, 10, 10)).toEqual(['anvil'] as Station[]);
  expect(stationsNear(at(15, 10, 10)(Block.WorkshopAnvil), 10, 10, 10)).toEqual([]);
  expect(stationsNear(at(10, 12, 10)(Block.SmelterPot), 10, 10, 10)).toEqual(['smelter']);
  expect(stationsNear(at(10, 12, 10)(Block.CrystalAltar), 10, 10, 10)).toEqual(['altar']);
});

test('a full survival chain reaches an iron hammer', () => {
  let inv = emptyInventory();
  addItem(inv, Block.SilverBirchLog, 10); addItem(inv, Block.Cobble, 20); addItem(inv, Block.IronVein, 4);
  const st: Station[] = ['anvil', 'smelter'];
  for (const id of ['silverbirch_plank', 'silverbirch_plank', 'stick_silverbirch', 'iron_ingot', 'iron_ingot', 'iron_ingot', 'iron_ingot', 'hammer_iron']) {
    const next = craft(inv, id, st); expect(next, id).not.toBeNull(); inv = next!;
  }
  expect(countItem(inv, toolItem('hammer', Tier.Iron))).toBe(1);
});
