import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival, SOUL_CHEST_MS } from '../src/world/survivalSystem';
import { countItem } from '../../shared/src/inventory';
import { MOVE_SPRINT } from '../../shared/src/survival';
import { ItemId } from '../../shared/src/items';

function setup(pvp = false) {
  const w = makeWorld({ mode: 'survival', pvp });
  installInventory(w.core); installSurvival(w.core);
  return w;
}
const player = (core: any, i = 0) => [...core.players.values()][i];
const tick = (w: ReturnType<typeof setup>, ms: number) => { for (let t = 0; t < ms; t += 100) { w.advance(100); w.core.tick(); } };

test('falling 6 blocks costs 3 hp', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  for (let y = 74; y <= 82; y++) w.core.setBlock(500, y, 500, Block.Air);
  w.core.setBlock(500, 73, 500, Block.Greystone); // the ground is derived on the server
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  for (let y = 80; y >= 74; y -= 1) { w.advance(100); a.send({ t: C.Move, x: 500.5, y, z: 500.5, yaw: 0, pitch: 0, flags: 0 }); }
  expect(p.stats.hp).toBe(7);
  expect(a.conn.last(S.Stats)?.hp).toBe(7);
});

test('touching boiling mud costs 2 hp per second', () => {
  const w = setup();
  const a = join(w.core, 'a');
  w.core.setBlock(500, 60, 500, Block.BoilingMud);
  w.core.teleport(a.conn.id, [500.5, 60, 500.5]);
  tick(w, 1000);
  expect(player(w.core).stats.hp).toBe(8);
});

test('sprinting drains stamina and the server refuses sprint at 0', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  p.flags = MOVE_SPRINT | 2;
  tick(w, 5000);
  expect(p.stats.stamina).toBeLessThan(10);
  p.stats.stamina = 0;
  expect(w.core.allowSprint(p)).toBe(false);
});

test('death leaves a soul chest with half the inventory (rounded up) and respawns at spawn', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  const p = player(w.core, 0);
  p.inventory.fill(null); // without the starting tools
  p.inventory[0] = { item: Block.Dirt, count: 10 };
  p.inventory[1] = { item: Block.Sand, count: 5 };
  p.inventory[2] = { item: Block.Glass, count: 1 };
  w.core.teleport(a.conn.id, [600.5, 90, 600.5]);
  w.core.damage(p, 20, 'test');
  expect(w.core.blockAt(600, 90, 600)).toBe(Block.SoulChest);
  const kept = [Block.Dirt, Block.Sand, Block.Glass].filter((it) => countItem({ slots: p.inventory }, it) > 0).length;
  expect(kept).toBe(1); // 3 non-empty slots → 2 go into the chest
  expect(a.conn.last(S.Stats)?.hp).toBe(0);
  a.send({ t: C.Respawn });
  expect(p.stats.hp).toBe(10);
  expect(p.pos).toEqual(w.core.spawn);

  // another player can open it
  const q = player(w.core, 1);
  w.core.teleport(b.conn.id, [600.5, 91, 602.5]);
  b.send({ t: C.Use, x: 600, y: 90, z: 600, slot: 0 });
  const got = [Block.Dirt, Block.Sand, Block.Glass].reduce((n, it) => n + countItem({ slots: q.inventory }, it), 0);
  expect(got).toBeGreaterThan(0);
  expect(w.core.blockAt(600, 90, 600)).toBe(Block.Air); // emptied → gone
});

test('soul chests vanish after 10 minutes', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  p.inventory[0] = { item: Block.Dirt, count: 10 };
  w.core.teleport(a.conn.id, [600.5, 90, 600.5]);
  w.core.damage(p, 20, 'test');
  expect(SOUL_CHEST_MS).toBe(10 * 60_000);
  w.advance(SOUL_CHEST_MS + 1000); w.core.tick();
  expect(w.core.blockAt(600, 90, 600)).toBe(Block.Air);
});

test('in a world with PvP off, attacking a player does no damage; with PvP on it does', () => {
  for (const pvp of [false, true]) {
    const w = setup(pvp);
    const a = join(w.core, 'a'), b = join(w.core, 'b');
    w.core.teleport(a.conn.id, [500.5, 80, 500.5]); w.core.teleport(b.conn.id, [501.5, 80, 500.5]);
    a.send({ t: C.Attack, target: player(w.core, 1).slot, kind: 0, slot: 0 });
    expect(player(w.core, 1).stats.hp).toBe(pvp ? 9 : 10);
  }
});

test('dead players cannot break blocks until they respawn', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(500, 79, 500, Block.Sand);
  w.core.damage(p, 20, 'test');
  a.send({ t: C.BlockReq, op: 0, x: 500, y: 79, z: 500, block: 0, slot: 0 });
  expect(w.core.blockAt(500, 79, 500)).toBe(Block.Sand);
});

test('breaking a soul chest hands its contents to the breaker instead of losing them', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  const p = player(w.core, 0), q = player(w.core, 1);
  p.inventory.fill(null); // without the starting tools
  p.inventory[0] = { item: Block.Dirt, count: 10 };
  w.core.teleport(a.conn.id, [600.5, 90, 600.5]);
  w.core.damage(p, 20, 'test');
  w.core.teleport(b.conn.id, [600.5, 91, 602.5]);
  b.send({ t: C.BlockReq, op: 0, x: 600, y: 90, z: 600, block: 0, slot: 0 });
  expect(countItem({ slots: q.inventory }, Block.Dirt)).toBe(10);
});

test('creative worlds take no damage (falls, mud, mobs)', () => {
  const w = makeWorld({ mode: 'creative' });
  installInventory(w.core); installSurvival(w.core);
  const a = join(w.core, 'a');
  const p = player(w.core);
  w.core.damage(p, 5, 'test');
  w.core.setBlock(500, 60, 500, Block.BoilingMud);
  w.core.teleport(a.conn.id, [500.5, 60, 500.5]);
  for (let t = 0; t < 2000; t += 100) { w.advance(100); w.core.tick(); }
  expect(p.stats.hp).toBe(10);
});

test('a player saved dead (left on the death screen) comes back alive at spawn', () => {
  const w = setup();
  w.persist.players.set('a', { key: 'a', name: 'a', pos: [700, 90, 700], inventory: [], stats: { hp: 0, stamina: 0 }, lastSeen: 1 });
  const a = join(w.core, 'a');
  const p = player(w.core);
  expect(p.stats.hp).toBe(10);
  expect(p.stats.stamina).toBeGreaterThanOrEqual(5);
  expect(p.pos).toEqual([...w.core.spawn]);
  expect(a.conn.last(S.Welcome)?.spawn).toEqual(p.pos);
});

test('holding breath: 10 s of air under water, then 1 hp per second; air comes back on land', () => {
  const w = setup();
  const a = join(w.core, 'a');
  for (let y = 60; y <= 63; y++) w.core.setBlock(500, y, 500, Block.Water);
  w.core.teleport(a.conn.id, [500.5, 60, 500.5]);
  const p = player(w.core);
  tick(w, 9_000);
  expect(p.stats.hp).toBe(10);
  expect(a.conn.last(S.Stats)?.air).toBeLessThanOrEqual(1);
  tick(w, 3_000);
  expect(p.stats.hp).toBe(8);
  for (let y = 60; y <= 63; y++) w.core.setBlock(500, y, 500, Block.Air);
  tick(w, 5_000);
  expect(a.conn.last(S.Stats)?.air).toBe(10);
});

test('eating a skewer restores stamina and health', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  p.stats = { hp: 5, stamina: 1 };
  p.inventory[0] = { item: ItemId.Skewer, count: 1 };
  a.send({ t: C.Eat, slot: 0 });
  expect(p.stats).toEqual({ hp: 7, stamina: 9 });
  expect(p.inventory[0]).toBeNull();
});

test('health from food stops at the maximum', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  p.stats = { hp: 10, stamina: 2 };
  p.inventory[0] = { item: ItemId.RoastEgg, count: 1 };
  a.send({ t: C.Eat, slot: 0 });
  expect(p.stats).toEqual({ hp: 10, stamina: 6 });
});

test('a raw frost egg cannot be eaten', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = player(w.core);
  p.stats = { hp: 5, stamina: 1 };
  p.inventory[0] = { item: ItemId.FrostEgg, count: 1 };
  a.send({ t: C.Eat, slot: 0 });
  expect(p.stats).toEqual({ hp: 5, stamina: 1 });
  expect(p.inventory[0]).toEqual({ item: ItemId.FrostEgg, count: 1 });
});
