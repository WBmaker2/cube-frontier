import { LocalServer } from './localServer';
import { LocalPersist } from './localPersist';
import { NetClient } from '../net/netClient';
import { C, S } from '@shared/protocol';
import { spawnPoint } from '@shared/worldgen';
import type { WorldBackup } from '../../../server/src/world/backup';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('single player runs the server rules in the browser and saves what was built', async () => {
  const saved: WorldBackup[] = [];
  const persist = new LocalPersist((b) => saved.push(b));
  persist.setMeta('seed', '42');
  const server = new LocalServer(persist, { worldId: 'L1', seed: 42, mode: 'creative' });
  const net = new NetClient({ url: 'local', socket: () => server.socket() });
  const welcome: any[] = [];
  net.on(S.Welcome, (m) => welcome.push(m));
  net.connect();
  await tick(); await tick();
  expect(welcome).toHaveLength(1);
  expect(welcome[0].isOwner).toBe(true);
  expect(welcome[0].mode).toBe(1);
  const [x, y, z] = spawnPoint(42).map(Math.floor);
  net.send({ t: C.BlockReq, op: 0, x, y: y - 1, z, block: 0, slot: 0 }); // the ground under my feet
  await tick(); await tick();
  expect(server.core.lastRejection).toBeNull();
  expect(server.core.blockAt(x, y - 1, z)).toBe(0);
  net.close();
  await tick();
  server.stop();
  const last = saved[saved.length - 1];
  expect(last.deltas.length).toBeGreaterThan(0);
  expect(last.players[0].key).toBe('me');
  // load it again: the block is still there
  const again = LocalPersist.fromBackup(last)!;
  const k = last.deltas[0].k.split(',').map(Number);
  expect(again.loadSub(k[0], k[1], k[2]).size).toBeGreaterThan(0);
});
