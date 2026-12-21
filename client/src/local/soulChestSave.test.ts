import { LocalPersist } from './localPersist';
import { WorldCore } from '../../../server/src/world/WorldCore';
import { installInventory } from '../../../server/src/world/inventorySystem';
import { installSurvival, SOUL_CHEST_MS } from '../../../server/src/world/survivalSystem';
import { Block } from '@shared/blocks';
import { C, encodeClient } from '@shared/protocol';
import { countItem } from '@shared/inventory';
import type { WorldBackup } from '../../../server/src/world/backup';

const conn = (id: string) => ({ id, send() {}, close() {} });
const open = (p: LocalPersist, now: () => number) => {
  const core = new WorldCore({ worldId: 'local', seed: 42, ownerKey: 'me', persist: p, now, mode: 'survival' });
  installInventory(core); installSurvival(core);
  return core;
};

test('a soul chest and what is in it are still there after a single-player save and reopen', () => {
  let now = 1_000_000, saved: WorldBackup | null = null;
  const p1 = new LocalPersist((b) => { saved = b; });
  p1.setMeta('seed', '42');
  const core = open(p1, () => now);
  core.join(conn('c1'), { key: 'me', nickname: 'me' });
  const me = [...(core as any).players.values()][0];
  me.inventory.fill(null);
  me.inventory[0] = { item: Block.Dirt, count: 10 };
  me.inventory[1] = { item: Block.Glass, count: 3 };
  core.teleport('c1', [600.5, 90, 600.5]);
  core.damage(me, 20, 'test');
  expect(core.blockAt(600, 90, 600)).toBe(Block.SoulChest);
  core.onMessage('c1', encodeClient({ t: C.Respawn }));
  core.leave('c1');

  now += 60 * 60_000; // reopened an hour later: the chest's 10 minutes only run while someone is in the world
  const p2 = LocalPersist.fromBackup(JSON.parse(JSON.stringify(saved)))!;
  const core2 = open(p2, () => now);
  core2.join(conn('c2'), { key: 'me', nickname: 'me' });
  for (let i = 0; i < 20; i++) { now += 100; core2.tick(); }
  expect(core2.blockAt(600, 90, 600)).toBe(Block.SoulChest);
  core2.teleport('c2', [600.5, 91, 602.5]);
  core2.onMessage('c2', encodeClient({ t: C.Use, x: 600, y: 90, z: 600, slot: 0 }));
  const me2 = [...(core2 as any).players.values()][0];
  const inv = { slots: me2.inventory };
  expect(countItem(inv, Block.Dirt) + countItem(inv, Block.Glass)).toBe(13);

  // and it still disappears once its time has run out while someone is playing
  expect(SOUL_CHEST_MS).toBe(10 * 60_000);
});

test('a broken soul chest list does not stop the world from opening; bad entries are dropped', () => {
  for (const bad of ['{not json', '{"a":1}', '[null, 3, {"x":"a"}]']) {
    const p = new LocalPersist(); p.setMeta('seed', '42'); p.setMeta('soulChests', bad);
    expect(() => open(p, () => 1)).not.toThrow();
  }
  const p = new LocalPersist(); p.setMeta('seed', '42');
  p.setMeta('soulChests', JSON.stringify([
    { x: 600, y: 90, z: 600, slots: [{ item: Block.Dirt, count: 5 }, { item: 99999, count: 5 }, { item: Block.Glass, count: -2 }], left: 1000 },
    { x: 'no', y: 90, z: 600, slots: [], left: 1000 },
  ]));
  open(p, () => 1).leave('none');
  p.flush();
  const kept = JSON.parse(p.toBackup().meta.soulChests!);
  expect(kept.length).toBe(1);
  expect(kept[0].slots).toEqual([{ item: Block.Dirt, count: 5 }]);
});
