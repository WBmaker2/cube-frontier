import { admit, type SeatState } from '../src/world/session';
import { makeWorld, join } from './helpers';
import { S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';

const seats = (): SeatState => ({ online: new Set(), reserved: new Map(), ownerKey: 'owner' });

test('14 regular players fit; the 15th regular is refused while the owner is away', () => {
  const s = seats();
  for (let i = 0; i < 14; i++) { expect(admit(s, { key: `p${i}`, isOwner: false }, 0)).toBe('ok'); s.online.add(`p${i}`); }
  expect(admit(s, { key: 'p14', isOwner: false }, 0)).toBe('WORLD_FULL');
  expect(admit(s, { key: 'owner', isOwner: true }, 0)).toBe('ok'); s.online.add('owner');
  expect(admit(s, { key: 'p15', isOwner: false }, 0)).toBe('WORLD_FULL');
  expect(admit(s, { key: 'owner2', isOwner: true }, 0)).toBe('WORLD_FULL');
});

test('owner present: up to 15 in total', () => {
  const s = seats(); s.online.add('owner');
  for (let i = 0; i < 14; i++) { expect(admit(s, { key: `p${i}`, isOwner: false }, 0)).toBe('ok'); s.online.add(`p${i}`); }
  expect(admit(s, { key: 'x', isOwner: false }, 0)).toBe('WORLD_FULL');
});

test('a dropped seat is reserved for 30 s for the same player only', () => {
  const { core, advance } = makeWorld();
  const conns = Array.from({ length: 14 }, (_, i) => join(core, `p${i}`));
  expect(conns.every((c) => c.r === 'ok')).toBe(true);
  core.leave(conns[0].conn.id);
  advance(29_000);
  expect(join(core, 'stranger').r).toBe('WORLD_FULL');
  expect(join(core, 'p0').r).toBe('ok');
  core.leave(conns[1].conn.id);
  advance(31_000);
  expect(join(core, 'stranger').r).toBe('ok');
});

test('two simultaneous joins for the last seat: exactly one gets in', () => {
  const { core } = makeWorld();
  for (let i = 0; i < 13; i++) join(core, `p${i}`);
  const a = join(core, 'a'), b = join(core, 'b');
  expect([a.r, b.r].filter((r) => r === 'ok').length).toBe(1);
  expect(core.onlineCount).toBe(14);
});

test('welcome carries seed, spawn, pvp=false by default, owner flag', () => {
  const { core } = makeWorld();
  const o = join(core, 'owner');
  const w = o.conn.last(S.Welcome)!;
  expect(w.seed).toBe(42); expect(w.isOwner).toBe(true); expect(w.pvp).toBe(false);
  expect(w.spawn[1]).toBeGreaterThan(0);
});

test('refused joins close the socket with the error code', () => {
  const { core } = makeWorld();
  for (let i = 0; i < 14; i++) join(core, `p${i}`);
  const x = join(core, 'x');
  expect(x.conn.last(S.Error)?.code).toBe('WORLD_FULL');
  expect(x.conn.closed).not.toBeNull();
});

test('same player joining twice replaces the old connection', () => {
  const { core } = makeWorld();
  const a = join(core, 'p'); const b = join(core, 'p');
  expect(b.r).toBe('ok'); expect(a.conn.closed).not.toBeNull(); expect(core.onlineCount).toBe(1);
});

test('others get PlayerInfo on join and leave', () => {
  const { core } = makeWorld();
  const a = join(core, 'a', { nickname: '바위' });
  const b = join(core, 'b', { nickname: '토끼' });
  expect(a.conn.all(S.PlayerInfo).some((m) => m.name === '토끼' && !m.left)).toBe(true);
  expect(b.conn.all(S.PlayerInfo).some((m) => m.name === '바위')).toBe(true);
  core.leave(b.conn.id);
  expect(a.conn.all(S.PlayerInfo).some((m) => m.name === '토끼' && m.left)).toBe(true);
});

test('a flat (lesson) world: flat ground, spawn on top, and the client is told by the mode bits', async () => {
  const { generateSub, spawnPoint, FLAT_Y } = await import('../../shared/src/worldgen');
  const sub = generateSub(42, 32, FLAT_Y >> 4, 32, 'flat');
  const at = (y: number) => sub[((y & 15) << 8) | (5 << 4) | 5];
  expect(at(FLAT_Y)).toBe(Block.MossDirt);
  expect(at(FLAT_Y - 1)).toBe(Block.Dirt);
  expect(generateSub(42, 32, (FLAT_Y + 16) >> 4, 32, 'flat').every((b) => b === 0)).toBe(true);
  expect(spawnPoint(42, 'flat')).toEqual([512.5, FLAT_Y + 1, 512.5]);
  const { core } = makeWorld({ mode: 'creative', template: 'flat' });
  const a = join(core, 'owner');
  expect(a.conn.last(S.Welcome)!.mode).toBe(1 | 2);
  expect(core.blockAt(100, FLAT_Y, 100)).toBe(Block.MossDirt);
});
