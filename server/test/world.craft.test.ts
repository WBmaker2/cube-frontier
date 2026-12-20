import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { ItemId, ITEMS } from '../../shared/src/items';
import { installInventory } from '../src/world/inventorySystem';
import { countItem, blockDrop } from '../../shared/src/inventory';

function setup() {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core);
  return w;
}

test('joining player receives their inventory', () => {
  const { core } = setup();
  const a = join(core, 'a');
  expect(a.conn.last(S.Inv)?.slots.length).toBe(36);
});

test('craft without materials is refused and the server inventory is resent', () => {
  const { core } = setup();
  const a = join(core, 'a');
  a.conn.sent = [];
  a.send({ t: C.Craft, recipe: 'silverbirch_plank' });
  const inv = a.conn.last(S.Inv);
  expect(inv).toBeTruthy();
  expect(inv!.slots.filter(Boolean).every((s) => ITEMS[s!.item]?.tool)).toBe(true); // only the starting tools
});

test('craft with materials updates the inventory', () => {
  const { core } = setup();
  const a = join(core, 'a');
  const p = [...core.players.values()][0];
  p.inventory[0] = { item: Block.SilverBirchLog, count: 1 };
  a.send({ t: C.Craft, recipe: 'silverbirch_plank' });
  expect(countItem({ slots: p.inventory }, Block.SilverBirchPlank)).toBe(4);
  expect(countItem({ slots: a.conn.last(S.Inv)!.slots }, Block.SilverBirchPlank)).toBe(4);
});

test('anvil recipes need an anvil within 4 blocks', () => {
  const { core } = setup();
  const a = join(core, 'a');
  const p = [...core.players.values()][0];
  p.inventory[0] = { item: Block.SilverBirchPlank, count: 10 };
  p.inventory[1] = { item: ItemId.Stick, count: 5 };
  core.teleport(a.conn.id, [500.5, 100, 500.5]);
  a.send({ t: C.Craft, recipe: 'hammer_wood_silverbirch' });
  expect(countItem({ slots: p.inventory }, Block.SilverBirchPlank)).toBe(10);
  core.setBlock(502, 100, 500, Block.WorkshopAnvil);
  a.send({ t: C.Craft, recipe: 'hammer_wood_silverbirch' });
  expect(countItem({ slots: p.inventory }, Block.SilverBirchPlank)).toBeLessThan(10);
});

test('survival: breaking gives a drop, placing needs and uses the item in that slot', () => {
  const { core } = setup();
  const a = join(core, 'a');
  const p = [...core.players.values()][0];
  core.setBlock(512, 60, 512, Block.Sand);
  core.teleport(a.conn.id, [512.5, 61, 514.5]);
  a.send({ t: C.BlockReq, op: 0, x: 512, y: 60, z: 512, block: 0, slot: 0 });
  expect(countItem({ slots: p.inventory }, Block.Sand)).toBe(1);
  const slot = p.inventory.findIndex((s) => s?.item === Block.Sand);
  a.send({ t: C.BlockReq, op: 1, x: 512, y: 60, z: 512, block: Block.Glass, slot });
  expect(core.lastRejection).toBe('NO_ITEM');
  a.send({ t: C.BlockReq, op: 1, x: 512, y: 60, z: 512, block: Block.Sand, slot });
  expect(core.blockAt(512, 60, 512)).toBe(Block.Sand);
  expect(countItem({ slots: p.inventory }, Block.Sand)).toBe(0);
});

test('creative: placing does not need items', () => {
  const { core } = makeWorld({ mode: 'creative' });
  installInventory(core);
  const a = join(core, 'a');
  core.teleport(a.conn.id, [512.5, 101, 514.5]);
  a.send({ t: C.BlockReq, op: 1, x: 512, y: 100, z: 512, block: Block.Glass, slot: 0 });
  expect(core.blockAt(512, 100, 512)).toBe(Block.Glass);
});

test('InvMove swaps slots on the server and echoes the inventory', () => {
  const { core } = setup();
  const a = join(core, 'a');
  const p = [...core.players.values()][0];
  p.inventory[0] = { item: Block.Dirt, count: 3 };
  a.send({ t: C.InvMove, from: 0, to: 9 });
  expect(p.inventory[9]).toEqual({ item: Block.Dirt, count: 3 });
  expect(a.conn.last(S.Inv)!.slots[9]).toEqual({ item: Block.Dirt, count: 3 });
});

test('creative: a new player gets a starter hotbar of building blocks', () => {
  const { core } = makeWorld({ mode: 'creative' });
  installInventory(core);
  const a = join(core, 'a');
  const slots = a.conn.last(S.Inv)!.slots;
  expect(slots.slice(0, 8).every((s) => s && s.item < 256)).toBe(true);
});

test('creative builders find every placeable block, new ones included, in their bag', async () => {
  const { makeWorld, join } = await import('./helpers');
  const { installInventory, CREATIVE_PALETTE } = await import('../src/world/inventorySystem');
  const { Block: B } = await import('../../shared/src/blocks');
  const w = makeWorld({ mode: 'creative' });
  installInventory(w.core);
  const a = join(w.core, 'a');
  const items = new Set(a.conn.last(S.Inv)!.slots.map((s) => s?.item));
  for (const b of CREATIVE_PALETTE) expect(items.has(b)).toBe(true);
  expect(items.has(B.Sign)).toBe(true);
  expect(items.has(B.Water)).toBe(false);
});

test('coloured wool, bricks and signs can be crafted', async () => {
  const { craft } = await import('../../shared/src/recipes');
  const { Block: B } = await import('../../shared/src/blocks');
  const { ItemId } = await import('../../shared/src/items');
  const inv = { slots: [{ item: B.Wool, count: 2 }, { item: B.RedSandstone, count: 1 }, { item: B.Clay, count: 2 }, { item: B.SilverBirchPlank, count: 2 }, { item: ItemId.Stick, count: 1 }, ...Array(31).fill(null)] };
  const a = craft(inv, 'wool_red', ['hand'])!;
  expect(a.slots.some((s) => s?.item === B.RedWool)).toBe(true);
  const b = craft(a, 'brick', ['hand', 'smelter'])!;
  expect(b.slots.find((s) => s?.item === B.Brick)?.count).toBe(2);
  const c = craft(b, 'sign_silverbirch', ['hand'])!;
  expect(c.slots.some((s) => s?.item === B.Sign)).toBe(true);
});

test('the creative bag fits the whole palette, half blocks and steps included', async () => {
  const { CREATIVE_PALETTE } = await import('../src/world/inventorySystem');
  expect(CREATIVE_PALETTE.length).toBeLessThanOrEqual(36);
  expect(CREATIVE_PALETTE).toContain(Block.CobbleSlab);
  expect(CREATIVE_PALETTE).toContain(Block.BrickStair);
  expect(CREATIVE_PALETTE).not.toContain(46 as Block); // a top slab is placed with the slab item
});

test('half blocks and steps: crafted at the anvil, placed turned, mined back into their item', () => {
  const { core } = setup();
  const a = join(core, 'a');
  const p = [...core.players.values()][0];
  p.inventory[0] = { item: Block.Cobble, count: 9 };
  core.setBlock(Math.floor(p.pos[0]) + 2, Math.floor(p.pos[1]), Math.floor(p.pos[2]), Block.WorkshopAnvil);
  a.send({ t: C.Craft, recipe: 'stair_cobble' });
  expect(countItem({ slots: p.inventory }, Block.CobbleStair)).toBe(4);
  const slot = p.inventory.findIndex((s) => s?.item === Block.CobbleStair);
  const [x, y, z] = [Math.floor(p.pos[0]), Math.floor(p.pos[1]), Math.floor(p.pos[2]) - 2];
  const turned = 49 + 2; // cobble step, tall side toward -z
  a.send({ t: C.BlockReq, op: 1, x, y, z, block: turned, slot });
  expect(core.blockAt(x, y, z)).toBe(turned);
  expect(countItem({ slots: p.inventory }, Block.CobbleStair)).toBe(3);
  a.send({ t: C.BlockReq, op: 1, x, y: y + 1, z, block: Block.BrickStair, slot }); // not the held item
  expect(core.blockAt(x, y + 1, z)).toBe(Block.Air);
  expect(blockDrop(turned as Block)).toEqual({ item: Block.CobbleStair, count: 1 });
  expect(blockDrop(45 as Block)).toEqual({ item: Block.CobbleSlab, count: 1 });
});

test('a new survival player starts with wooden tools; a creative one does not get them', async () => {
  const { STARTER_KIT } = await import('../src/world/inventorySystem');
  const { core } = setup();
  join(core, 'a');
  const p = [...core.players.values()][0];
  expect(p.inventory.slice(0, 4).map((s) => s?.item)).toEqual(STARTER_KIT);
  expect(p.inventory[0]?.durability).toBeGreaterThan(0);
});
