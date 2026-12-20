import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';
import { installMobs } from '../src/world/mobSystem';
import { installClassroom } from '../src/world/classroomSystem';

function setup() {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core); installSurvival(w.core);
  const mobs = installMobs(w.core);
  const room = installClassroom(w.core, { bannedWords: () => ['바보'] });
  return { ...w, mobs, room };
}
const byKey = (core: any, key: string) => [...core.players.values()].find((p: any) => p.key === key);
const sys = (c: { all: (t: S) => any[] }) => c.all(S.Chat).filter((m: any) => m.system).map((m: any) => m.text).join(' ');

test('/멈춤 freezes students (moves corrected, blocks refused, no damage) but not the owner; /재개 undoes it', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a');
  const pa = byKey(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(501, 80, 500, Block.Dirt);
  a.send({ t: C.Owner, cmd: 'pause', arg: '' });
  expect(w.core.paused).toBe(false);
  o.send({ t: C.Owner, cmd: 'pause', arg: '' });
  expect(w.core.paused).toBe(true);
  expect(a.conn.last(S.Mode)).toEqual({ t: S.Mode, spectator: false, paused: true });
  expect(o.conn.last(S.Mode)?.paused).toBe(false);
  expect(sys(a.conn)).toContain('선생님이 잠시 멈췄어요');
  w.advance(100); a.send({ t: C.Move, x: 501.5, y: 80, z: 500.5, yaw: 0, pitch: 0, flags: 2 });
  expect(pa.pos[0]).toBe(500.5);
  expect(a.conn.last(S.Correct)).toMatchObject({ x: 500.5 });
  a.send({ t: C.BlockReq, op: 0, x: 501, y: 80, z: 500, block: 0, slot: 0 });
  expect(w.core.blockAt(501, 80, 500)).toBe(Block.Dirt);
  w.core.damage(pa, 3, 'test');
  expect(pa.stats.hp).toBe(10);
  const op = byKey(w.core, 'owner');
  w.core.teleport(o.conn.id, [520.5, 80, 520.5]);
  w.advance(100); o.send({ t: C.Move, x: 520.8, y: 80, z: 520.5, yaw: 0, pitch: 0, flags: 2 });
  expect(op.pos[0]).toBeCloseTo(520.8);
  o.send({ t: C.Owner, cmd: 'resume', arg: '' });
  expect(w.core.paused).toBe(false);
  expect(a.conn.last(S.Mode)?.paused).toBe(false);
  w.advance(100); a.send({ t: C.BlockReq, op: 0, x: 501, y: 80, z: 500, block: 0, slot: 0 });
  expect(w.core.blockAt(501, 80, 500)).toBe(Block.Air);
});

test('a student who joins during a pause is told right away', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  o.send({ t: C.Owner, cmd: 'pause', arg: '' });
  const b = join(w.core, 'b');
  expect(b.conn.last(S.Mode)?.paused).toBe(true);
});

test('mobs do not move while paused', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  w.core.teleport(o.conn.id, [500.5, 80, 500.5]);
  w.mobs.add(1 as any, [505.5, 80, 500.5]);
  o.send({ t: C.Owner, cmd: 'pause', arg: '' });
  const snap = () => JSON.stringify([...(w.mobs as any).mobs.values()].map((m: any) => m.pos));
  const before = snap();
  for (let i = 0; i < 30; i++) { w.advance(200); w.core.tick(); }
  expect(snap()).toBe(before);
});

test('/공지 sends a filtered banner to everyone; links are refused', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a');
  o.send({ t: C.Owner, cmd: 'notice', arg: '바보 같은 실수 조심해요' });
  expect(a.conn.last(S.Notice)?.text).toBe('♡♡ 같은 실수 조심해요');
  o.send({ t: C.Owner, cmd: 'notice', arg: 'https://example.com 보세요' });
  expect(a.conn.all(S.Notice)).toHaveLength(1);
  expect(sys(o.conn)).toContain('보내지 못했어요');
  a.send({ t: C.Owner, cmd: 'notice', arg: '나도 공지' });
  expect(o.conn.all(S.Notice)).toHaveLength(1);
});

test('/위치 lists the other players and their block coordinates to the owner', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a', { nickname: '토끼' });
  w.core.teleport(a.conn.id, [12.7, 70, -0.2 + 30]);
  o.send({ t: C.Owner, cmd: 'where', arg: '' });
  expect(sys(o.conn)).toContain('토끼 (12, 70, 29)');
  expect(w.room.positions().map((q) => q.name)).toEqual(['owner', '토끼']);
});

test('/시작점 moves where newcomers start, and it is kept', () => {
  const w = setup();
  const a = join(w.core, 'owner');
  w.core.teleport(a.conn.id, [700.3, 66, 701.8]);
  a.send({ t: C.Owner, cmd: 'spawn', arg: '' });
  expect(w.core.spawn).toEqual([700.5, 66, 701.5]);
  expect(JSON.parse(w.persist.meta('spawn')!)).toEqual([700.5, 66, 701.5]);
  const b = join(w.core, 'newcomer');
  expect(b.conn.last(S.Welcome)!.spawn).toEqual([700.5, 66, 701.5]);
  const c = join(w.core, 'c');
  c.send({ t: C.Owner, cmd: 'spawn', arg: '' });
  expect(w.core.spawn).toEqual([700.5, 66, 701.5]); // only the owner
});
