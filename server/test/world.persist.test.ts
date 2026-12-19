import { SqlPersist } from '../src/world/persistence';
import { sqlShim } from './sqlShim';
import { WorldCore } from '../src/world/WorldCore';
import { FakeConn, makeWorld, join } from './helpers';
import { C } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';

test('100 changes in one sub-chunk flush as a single row', () => {
  const sql = sqlShim(); const p = new SqlPersist(sql as any); p.migrate();
  for (let i = 0; i < 100; i++) p.queue(3, 2, 3, new Map([[i, Block.Glass]]));
  expect(p.flush()).toBe(1);
  expect(p.loadSub(3, 2, 3).size).toBe(100);
  expect(p.flush()).toBe(0);
});

test('later flushes merge with stored deltas', () => {
  const sql = sqlShim(); const p = new SqlPersist(sql as any); p.migrate();
  p.queue(1, 1, 1, new Map([[1, 5]])); p.flush();
  p.queue(1, 1, 1, new Map([[2, 6], [1, 7]])); p.flush();
  expect(p.loadSub(1, 1, 1)).toEqual(new Map([[1, 7], [2, 6]]));
});

test('meta and player records persist', () => {
  const sql = sqlShim(); const p = new SqlPersist(sql as any); p.migrate();
  p.setMeta('seed', '42'); expect(p.meta('seed')).toBe('42'); expect(p.meta('nope')).toBeNull();
  p.savePlayer({ key: 'k', name: '토끼', pos: [1, 2, 3], inventory: [null, { item: 3, count: 5 }], stats: { hp: 8, stamina: 9 }, lastSeen: 5 });
  expect(p.loadPlayer('k')?.inventory[1]).toEqual({ item: 3, count: 5 });
  expect(p.loadPlayer('zz')).toBeNull();
});

test('core flushes every 30 s while players are online', () => {
  const w = makeWorld();
  join(w.core, 'a');
  const before = w.persist.flushes;
  w.advance(29_000); w.core.tick(); expect(w.persist.flushes).toBe(before);
  w.advance(1_500); w.core.tick(); expect(w.persist.flushes).toBe(before + 1);
});

test('the last player leaving flushes immediately (no waiting for the timer)', () => {
  const w = makeWorld();
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [600.5, 120, 600.5]);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.Glass, slot: 0 });
  expect(w.persist.queued.size).toBe(1);
  w.core.leave(a.conn.id);
  expect(w.persist.queued.size).toBe(0);
  expect(w.persist.subs.size).toBe(1);
});

test('a restarted world restores deltas, player position and inventory', () => {
  const sql = sqlShim();
  const mk = () => { const p = new SqlPersist(sql as any); p.migrate(); return new WorldCore({ worldId: 'w', seed: 42, ownerKey: 'o', persist: p, now: () => 5_000, mode: 'creative' }); };
  const c1 = mk();
  const conn = new FakeConn('x'); c1.join(conn, { key: 'k', nickname: 'n' });
  c1.teleport('x', [600.5, 120, 600.5]);
  c1.players.get('x')!.inventory = [{ item: 3, count: 9 }];
  c1.setBlock(601, 121, 602, Block.Glass);
  c1.leave('x');
  const c2 = mk();
  expect(c2.blockAt(601, 121, 602)).toBe(Block.Glass);
  const conn2 = new FakeConn('y'); c2.join(conn2, { key: 'k', nickname: 'n' });
  expect(c2.players.get('y')!.pos).toEqual([600.5, 120, 600.5]);
  expect(c2.players.get('y')!.inventory).toEqual([{ item: 3, count: 9 }]);
});

test('an empty world does not ask for a timer (lets the object sleep)', () => {
  const w = makeWorld();
  expect(w.core.wantsTimer).toBe(false);
  const a = join(w.core, 'a');
  expect(w.core.wantsTimer).toBe(true);
  w.core.leave(a.conn.id);
  expect(w.core.wantsTimer).toBe(false);
});

test('a deploy restart without leave() keeps inventories saved by the 30 s flush', () => {
  const sql = sqlShim();
  let now = 5_000;
  const mk = () => { const p = new SqlPersist(sql as any); p.migrate(); return new WorldCore({ worldId: 'w', seed: 42, ownerKey: 'o', persist: p, now: () => now, mode: 'creative' }); };
  const c1 = mk();
  c1.join(new FakeConn('x'), { key: 'k', nickname: 'n' });
  c1.players.get('x')!.inventory = [{ item: 3, count: 9 }];
  c1.setBlock(601, 121, 602, Block.Glass);
  now += 31_000; c1.tick();
  // The object is restarted: webSocketClose never runs.
  const c2 = mk();
  expect(c2.blockAt(601, 121, 602)).toBe(Block.Glass);
  const conn = new FakeConn('y'); c2.join(conn, { key: 'k', nickname: 'n' });
  expect(c2.players.get('y')!.inventory[0]).toEqual({ item: 3, count: 9 });
});

test('a backup restores the same blocks, players and meta, replacing what was there', () => {
  const sql = sqlShim(); const p = new SqlPersist(sql as any); p.migrate();
  p.setMeta('id', 'abcdabcdabcdabcd'); p.setMeta('seed', '42'); p.setMeta('goal', '{"block":20,"need":3,"have":1}');
  p.queue(1, 4, 1, new Map([[10, Block.Glass], [11, Block.Wool]])); p.flush();
  p.savePlayer({ key: 'k', name: '토끼', pos: [1, 70, 3], inventory: [{ item: 3, count: 5 }], stats: { hp: 8, stamina: 9 }, lastSeen: 5, journal: ['first_break'], placed: 4 });
  const backup = JSON.parse(JSON.stringify(p.exportBackup()));
  // the world changes after the backup
  p.queue(1, 4, 1, new Map([[10, Block.Air]])); p.queue(2, 4, 2, new Map([[1, Block.Dirt]])); p.flush();
  p.savePlayer({ key: 'k', name: '토끼', pos: [9, 9, 9], inventory: [], stats: { hp: 1, stamina: 1 }, lastSeen: 6 });
  p.savePlayer({ key: 'new', name: '새친구', pos: [0, 0, 0], inventory: [], stats: { hp: 10, stamina: 10 }, lastSeen: 7 });
  p.setMeta('chatLog', '[{"at":1,"from":"a","text":"x"}]');
  expect(p.importBackup(backup)).toBe(true);
  expect(p.loadSub(1, 4, 1)).toEqual(new Map([[10, Block.Glass], [11, Block.Wool]]));
  expect(p.loadSub(2, 4, 2).size).toBe(0);
  expect(p.loadPlayer('k')).toMatchObject({ pos: [1, 70, 3], inventory: [{ item: 3, count: 5 }], journal: ['first_break'], placed: 4 });
  expect(p.loadPlayer('new')).toBeNull();
  expect(p.meta('goal')).toBe('{"block":20,"need":3,"have":1}');
  expect(p.meta('chatLog')).toBeNull();
});

test('a malformed backup is refused and changes nothing', () => {
  const sql = sqlShim(); const p = new SqlPersist(sql as any); p.migrate();
  p.setMeta('id', 'w'); p.queue(0, 0, 0, new Map([[1, Block.Glass]])); p.flush();
  expect(p.importBackup({ meta: { id: 'w' }, deltas: [{ k: '0,0,0', d: [[99999, 1]] }], players: [] } as any)).toBe(false);
  expect(p.importBackup({ meta: { id: 'w' }, deltas: [{ k: 'x', d: [] }], players: [] } as any)).toBe(false);
  expect(p.loadSub(0, 0, 0)).toEqual(new Map([[1, Block.Glass]]));
});
