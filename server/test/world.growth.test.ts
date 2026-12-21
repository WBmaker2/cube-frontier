import { makeWorld, join } from './helpers';
import { C } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { ItemId } from '../../shared/src/items';
import { countItem } from '../../shared/src/inventory';
import { WorldCore } from '../src/world/WorldCore';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';
import { installGrowth, REGROW_MS, HARVEST_COUNT } from '../src/world/growthSystem';

const X = 600, Y = 100, Z = 600;
function setup() {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core); installSurvival(w.core);
  const g = installGrowth(w.core);
  w.core.setBlock(X, Y - 1, Z, Block.MossDirt);
  w.core.setBlock(X, Y, Z, Block.BerryBush);
  return Object.assign(w, { g }); // keeps the live `now` getter
}
const player = (core: any, i = 0) => [...core.players.values()][i];
const berries = (p: any) => countItem({ slots: p.inventory }, ItemId.Berry);
const tick = (w: { advance: (n: number) => void; core: WorldCore }, ms: number) => { for (let t = 0; t < ms; t += 1000) { w.advance(1000); w.core.tick(); } };
const near = (core: WorldCore, conn: { id: string }) => core.teleport(conn.id, [X + 0.5, Y, Z + 2.5]);

test('harvesting a ripe bush gives berries and leaves a bare bush', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(berries(player(w.core))).toBe(HARVEST_COUNT);
  expect(HARVEST_COUNT).toBe(2);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBushBare);
  expect(w.g.pending()).toBe(1);
});

test('harvest twice gives berries once', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  near(w.core, a.conn); near(w.core, b.conn);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  b.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(berries(player(w.core, 0)) + berries(player(w.core, 1))).toBe(2);
});

test('too far away picks nothing', () => {
  const w = setup();
  const a = join(w.core, 'a'); w.core.teleport(a.conn.id, [X + 20.5, Y, Z + 0.5]);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(berries(player(w.core))).toBe(0);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBush);
});

test('a bare bush ripens after REGROW_MS', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(REGROW_MS).toBe(5 * 60_000);
  tick(w, REGROW_MS - 2000);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBushBare);
  tick(w, 3000);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBush);
  expect(w.g.pending()).toBe(0);
});

test('a planted bare bush ripens too', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  const p = player(w.core);
  w.core.setBlock(X + 1, Y - 1, Z, Block.Dirt);
  p.inventory[0] = { item: Block.BerryBushBare, count: 1 };
  a.send({ t: C.BlockReq, op: 1, x: X + 1, y: Y, z: Z, block: Block.BerryBushBare, slot: 0 });
  expect(w.core.blockAt(X + 1, Y, Z)).toBe(Block.BerryBushBare);
  tick(w, REGROW_MS + 1000);
  expect(w.core.blockAt(X + 1, Y, Z)).toBe(Block.BerryBush);
});

test('does not regrow a spot that is no longer a bare bush', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  w.core.setBlock(X, Y, Z, Block.Dirt);
  tick(w, REGROW_MS + 1000);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.Dirt);
  expect(w.g.pending()).toBe(0);
});

test('regrow list survives a reload', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  w.core.leave(a.conn.id); // last player out → flush
  const core2 = new WorldCore({ worldId: 'w1', seed: 42, ownerKey: 'owner', persist: w.persist, now: () => w.now, mode: 'survival' });
  const g2 = installGrowth(core2);
  expect(g2.pending()).toBe(1);
  expect(core2.blockAt(X, Y, Z)).toBe(Block.BerryBushBare);
  join(core2, 'a');
  tick({ advance: w.advance, core: core2 }, REGROW_MS + 1000);
  expect(core2.blockAt(X, Y, Z)).toBe(Block.BerryBush);
});

test('a full bag leaves the bush ripe', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  const p = player(w.core);
  p.inventory = p.inventory.map(() => ({ item: Block.Cobble, count: 64 }));
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBush);
});

test('breaking the ground under a plant takes the plant too', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  w.core.setBlock(X + 2, Y - 1, Z, Block.MossDirt);
  w.core.setBlock(X + 2, Y, Z, Block.GrassTuft);
  a.send({ t: C.BlockReq, op: 0, x: X + 2, y: Y - 1, z: Z, block: 0, slot: 0 });
  w.advance(5000); // digging takes time in survival; tolerate the speed check by waiting first
  a.send({ t: C.BlockReq, op: 0, x: X + 2, y: Y - 1, z: Z, block: 0, slot: 0 });
  expect(w.core.blockAt(X + 2, Y - 1, Z)).toBe(Block.Air);
  expect(w.core.blockAt(X + 2, Y, Z)).toBe(Block.Air);
});

test('in creative, picking works even with a full palette bag', () => {
  const w = makeWorld({ mode: 'creative' });
  installInventory(w.core);
  const g = installGrowth(w.core);
  w.core.setBlock(X, Y - 1, Z, Block.MossDirt); w.core.setBlock(X, Y, Z, Block.BerryBush);
  const a = join(w.core, 'a'); near(w.core, a.conn);
  const p = player(w.core);
  p.inventory = p.inventory.map(() => ({ item: Block.Cobble, count: 64 }));
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBushBare);
  expect(g.pending()).toBe(1);
});

test('a bush broken and replanted waits the full time again', () => {
  const w = setup();
  const a = join(w.core, 'a'); near(w.core, a.conn);
  const p = player(w.core);
  a.send({ t: C.Use, x: X, y: Y, z: Z, slot: 0 });
  w.advance(REGROW_MS - 300); // just before the first check would ripen it
  w.core.setBlock(X, Y, Z, Block.Air);
  p.inventory[0] = { item: Block.BerryBushBare, count: 1 };
  a.send({ t: C.BlockReq, op: 1, x: X, y: Y, z: Z, block: Block.BerryBushBare, slot: 0 });
  tick(w, 3000);
  expect(w.core.blockAt(X, Y, Z)).toBe(Block.BerryBushBare);
  expect(w.g.pending()).toBe(1);
});

test('a broken regrow list does not stop the world from opening', () => {
  for (const bad of ['{not json', '{"a":1}', '[[1,2,"x",4],null,[600,100,600,5]]']) {
    const w = makeWorld({ mode: 'survival' });
    w.persist.setMeta('regrow', bad);
    expect(() => installGrowth(w.core)).not.toThrow();
  }
  const w = makeWorld({ mode: 'survival' });
  w.persist.setMeta('regrow', '[[1,2,"x",4],[600,100,600,5]]');
  expect(installGrowth(w.core).pending()).toBe(1);
});
