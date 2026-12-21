import { LocalPersist } from './localPersist';
import { WorldCore } from '../../../server/src/world/WorldCore';
import { installInventory } from '../../../server/src/world/inventorySystem';
import { installGrowth, REGROW_MS } from '../../../server/src/world/growthSystem';
import { Block } from '@shared/blocks';
import { C, encodeClient } from '@shared/protocol';
import type { WorldBackup } from '../../../server/src/world/backup';

const conn = (id: string) => ({ id, send() {}, close() {} });

test('regrow timers survive a single-player save and reopen', () => {
  let now = 1_000_000, saved: WorldBackup | null = null;
  const p1 = new LocalPersist((b) => { saved = b; });
  p1.setMeta('seed', '42');
  const core = new WorldCore({ worldId: 'local', seed: 42, ownerKey: 'me', persist: p1, now: () => now, mode: 'survival' });
  installInventory(core); installGrowth(core);
  core.setBlock(600, 99, 600, Block.MossDirt); core.setBlock(600, 100, 600, Block.BerryBush);
  core.join(conn('c1'), { key: 'me', nickname: 'me' });
  core.teleport('c1', [600.5, 100, 602.5]);
  core.onMessage('c1', encodeClient({ t: C.Use, x: 600, y: 100, z: 600, slot: 0 }));
  expect(core.blockAt(600, 100, 600)).toBe(Block.BerryBushBare);
  core.leave('c1');
  const p2 = LocalPersist.fromBackup(JSON.parse(JSON.stringify(saved)))!;
  const core2 = new WorldCore({ worldId: 'local', seed: 42, ownerKey: 'me', persist: p2, now: () => now, mode: 'survival' });
  installInventory(core2); const g2 = installGrowth(core2);
  expect(g2.pending()).toBe(1);
  core2.join(conn('c2'), { key: 'me', nickname: 'me' });
  for (let t = 0; t < REGROW_MS + 2000; t += 1000) { now += 1000; core2.tick(); }
  expect(core2.blockAt(600, 100, 600)).toBe(Block.BerryBush);
});
