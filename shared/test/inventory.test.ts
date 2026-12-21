import { emptyInventory, addItem, removeItem, moveSlot, countItem, INV_SIZE, HOTBAR, maxStack, blockDrop } from '../src/inventory';
import { Block } from '../src/blocks';
import { ItemId, toolItem, Tier } from '../src/items';

test('inventory has 36 slots, first 8 are the hotbar', () => {
  expect(INV_SIZE).toBe(36); expect(HOTBAR).toBe(8);
  expect(emptyInventory().slots.length).toBe(36);
});

test('blocks stack to 64, tools to 1', () => {
  expect(maxStack(Block.Dirt)).toBe(64);
  expect(maxStack(toolItem('hammer', Tier.Wood))).toBe(1);
  const inv = emptyInventory();
  expect(addItem(inv, Block.Dirt, 100)).toBe(0);
  expect(inv.slots[0]).toEqual({ item: Block.Dirt, count: 64 });
  expect(inv.slots[1]).toEqual({ item: Block.Dirt, count: 36 });
  addItem(inv, toolItem('hammer', Tier.Wood), 2);
  expect(inv.slots[2]?.count).toBe(1);
  expect(inv.slots[3]?.count).toBe(1);
  expect(inv.slots[2]?.durability).toBe(60);
});

test('addItem returns what did not fit', () => {
  const inv = emptyInventory();
  expect(addItem(inv, Block.Dirt, 64 * 36 + 5)).toBe(5);
});

test('removeItem takes across stacks and refuses when short', () => {
  const inv = emptyInventory();
  addItem(inv, ItemId.Stick, 70);
  expect(removeItem(inv, ItemId.Stick, 71)).toBe(false);
  expect(countItem(inv, ItemId.Stick)).toBe(70);
  expect(removeItem(inv, ItemId.Stick, 66)).toBe(true);
  expect(countItem(inv, ItemId.Stick)).toBe(4);
});

test('moveSlot swaps, or merges same items up to the stack limit', () => {
  const inv = emptyInventory();
  inv.slots[0] = { item: Block.Dirt, count: 60 };
  inv.slots[5] = { item: Block.Dirt, count: 10 };
  moveSlot(inv, 5, 0);
  expect(inv.slots[0]).toEqual({ item: Block.Dirt, count: 64 });
  expect(inv.slots[5]).toEqual({ item: Block.Dirt, count: 6 });
  inv.slots[7] = { item: Block.Sand, count: 1 };
  moveSlot(inv, 7, 5);
  expect(inv.slots[5]).toEqual({ item: Block.Sand, count: 1 });
  expect(inv.slots[7]).toEqual({ item: Block.Dirt, count: 6 });
  moveSlot(inv, 99, 0); moveSlot(inv, -1, 0); // ignored
  expect(inv.slots[0]?.count).toBe(64);
});

test('plants: grass tufts drop nothing, marsh caps drop a cap, bushes drop a bare bush to replant', () => {
  expect(blockDrop(Block.GrassTuft)).toBeNull();
  expect(blockDrop(Block.MarshCapPlant)).toEqual({ item: ItemId.MarshCap, count: 1 });
  expect(blockDrop(Block.BerryBush)).toEqual({ item: Block.BerryBushBare, count: 1 });
  expect(blockDrop(Block.BerryBushBare)).toEqual({ item: Block.BerryBushBare, count: 1 });
});
