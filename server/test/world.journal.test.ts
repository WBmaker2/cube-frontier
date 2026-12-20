import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { Mob } from '../../shared/src/mobs';
import { installInventory } from '../src/world/inventorySystem';
import { installMobs } from '../src/world/mobSystem';
import { installJournal } from '../src/world/journalSystem';
import { DAY_MS } from '../../shared/src/survival';

function setup(mode: 'survival' | 'creative' = 'survival') {
  const w = makeWorld({ mode });
  installInventory(w.core);
  const mobs = installMobs(w.core);
  const journal = installJournal(w.core, mobs);
  return { ...w, mobs, journal };
}
const byKey = (core: any, key: string) => [...core.players.values()].find((p: any) => p.key === key);
const sys = (c: { all: (t: S) => any[] }) => c.all(S.Chat).filter((m: any) => m.system).map((m: any) => m.text).join(' ');

test('the first break unlocks first_break once, with a message, and it survives a rejoin', () => {
  const w = setup();
  const a = join(w.core, 'a');
  expect(a.conn.last(S.Journal)).toEqual({ t: S.Journal, ids: [], fresh: [] });
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(501, 80, 500, Block.Dirt); w.core.setBlock(501, 81, 500, Block.Dirt);
  w.advance(5000); a.send({ t: C.BlockReq, op: 0, x: 501, y: 80, z: 500, block: 0, slot: 0 });
  expect(a.conn.last(S.Journal)).toEqual({ t: S.Journal, ids: ['first_break'], fresh: ['first_break'] });
  expect(sys(a.conn)).toContain('탐험 기록: 첫 블록');
  w.advance(5000); a.send({ t: C.BlockReq, op: 0, x: 501, y: 81, z: 500, block: 0, slot: 0 });
  expect(a.conn.all(S.Journal).filter((m) => m.fresh.length)).toHaveLength(1);
  w.core.leave(a.conn.id);
  const a2 = join(w.core, 'a');
  expect(a2.conn.last(S.Journal)?.ids).toEqual(['first_break']);
});

test('crafting a tool, smelting and the crystal altar each unlock their entry', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = byKey(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(502, 80, 500, Block.SmelterPot);
  w.core.setBlock(500, 80, 502, Block.WorkshopAnvil);
  p.inventory[0] = { item: Block.SilverBirchPlank, count: 20 };
  p.inventory[1] = { item: 256, count: 10 };
  p.inventory[2] = { item: Block.Sand, count: 4 };
  a.send({ t: C.Craft, recipe: 'hammer_wood_silverbirch' });
  a.send({ t: C.Craft, recipe: 'glass' });
  expect(p.journal).toEqual(expect.arrayContaining(['first_tool', 'fire_hands']));
  p.inventory[3] = { item: 259, count: 3 }; p.inventory[4] = { item: 29, count: 8 }; p.inventory[5] = { item: 265, count: 4 };
  a.send({ t: C.Craft, recipe: 'crystal_altar' });
  expect(p.journal).toContain('altar_light');
});

test('going below y 20, breaking glowstone and placing 100 blocks unlock deep, crystal_cave and builder', () => {
  const w = setup('creative');
  const a = join(w.core, 'a');
  const p = byKey(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 21, 500.5]);
  for (let y = 15; y <= 23; y++) w.core.setBlock(500, y, 500, Block.Air);
  w.advance(200); a.send({ t: C.Move, x: 500.5, y: 19, z: 500.5, yaw: 0, pitch: 0, flags: 0 });
  expect(p.journal).toContain('deep');
  w.core.setBlock(501, 19, 500, Block.Glowstone);
  a.send({ t: C.BlockReq, op: 0, x: 501, y: 19, z: 500, block: 0, slot: 0 });
  expect(p.journal).toContain('crystal_cave');
  for (let i = 0; i < 100; i++) {
    const x = 498 + (i % 5), z = 498 + Math.floor(i / 5) % 5, y = 19 + Math.floor(i / 25);
    if (x === 500 && z === 500) { p.placed++; continue; }
    w.core.setBlock(x, y, z, Block.Air);
    a.send({ t: C.BlockReq, op: 1, x, y, z, block: Block.Glass, slot: 4 });
  }
  expect(p.placed).toBeGreaterThanOrEqual(100);
  expect(p.journal).toContain('builder');
});

test('standing near a fluff sheep unlocks friend', () => {
  const w = setup();
  const a = join(w.core, 'a');
  for (let x = 496; x <= 506; x++) for (let z = 496; z <= 506; z++) { w.core.setBlock(x, 79, z, Block.Greystone); w.core.setBlock(x, 80, z, Block.Air); w.core.setBlock(x, 81, z, Block.Air); }
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  w.mobs.add(Mob.FluffSheep, [501.5, 80, 500.5]);
  for (let i = 0; i < 6; i++) { w.advance(200); w.core.tick(); }
  expect(byKey(w.core, 'a').journal).toContain('friend');
});

test('staying through a night until morning unlocks night_owl', () => {
  const w = setup();
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 200, 500.5]); // out of reach of mobs
  for (let t = 0; t < DAY_MS + 5000; t += 5000) { w.advance(5000); w.core.tick(); }
  expect(byKey(w.core, 'a').journal).toContain('night_owl');
});

test('unlock() from other systems (class goal) works and ignores unknown ids', () => {
  const w = setup();
  join(w.core, 'a');
  const p = byKey(w.core, 'a');
  w.journal.unlock(p, 'together');
  w.journal.unlock(p, 'nope');
  expect(p.journal).toEqual(['together']);
});

test('the journal suggests the next goal in tutorial order', async () => {
  const { nextJournal, JOURNAL, JOURNAL_ORDER } = await import('../../shared/src/journal');
  expect(new Set(JOURNAL_ORDER)).toEqual(new Set(JOURNAL.map((e) => e.id)));
  expect(nextJournal([])!.id).toBe('first_break');
  expect(nextJournal(['first_break'])!.id).toBe('first_tool');
  expect(nextJournal(JOURNAL_ORDER)).toBeNull();
});
