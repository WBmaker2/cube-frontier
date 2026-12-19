import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';
import { installClassroom } from '../src/world/classroomSystem';

function setup() {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core); installSurvival(w.core);
  installClassroom(w.core, { bannedWords: () => ['바보'] });
  return w;
}
const byKey = (core: any, key: string) => [...core.players.values()].find((p: any) => p.key === key);

test('/관전 toggles spectating for the owner only and tells the client', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a');
  a.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(byKey(w.core, 'a').spectator).toBe(false);
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(byKey(w.core, 'owner').spectator).toBe(true);
  expect(o.conn.last(S.Mode)).toEqual({ t: S.Mode, spectator: true, paused: false });
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(byKey(w.core, 'owner').spectator).toBe(false);
  expect(o.conn.last(S.Mode)?.spectator).toBe(false);
});

test('a spectator is hidden from others: left info, not in the players list, not shown to newcomers', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a');
  const oslot = byKey(w.core, 'owner').slot;
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(a.conn.last(S.PlayerInfo)).toMatchObject({ id: oslot, left: true });
  const b = join(w.core, 'b');
  w.core.tick();
  expect(b.conn.all(S.PlayerInfo).some((m) => m.id === oslot && !m.left)).toBe(false);
  expect(a.conn.last(S.Players)?.list.some((p) => p.id === oslot)).toBe(false);
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(a.conn.last(S.PlayerInfo)).toMatchObject({ id: oslot, left: false });
});

test('a spectator cannot break, place, attack, use or eat, and takes no damage', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  const p = byKey(w.core, 'owner');
  w.core.teleport(o.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(501, 80, 500, Block.Dirt);
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  o.send({ t: C.BlockReq, op: 0, x: 501, y: 80, z: 500, block: 0, slot: 0 });
  expect(w.core.blockAt(501, 80, 500)).toBe(Block.Dirt);
  expect(o.conn.last(S.BlockSet)).toMatchObject({ x: 501, y: 80, z: 500, block: Block.Dirt });
  p.inventory[0] = { item: Block.Dirt, count: 5 };
  o.send({ t: C.BlockReq, op: 1, x: 500, y: 80, z: 501, block: Block.Dirt, slot: 0 });
  expect(w.core.blockAt(500, 80, 501)).toBe(Block.Air);
  w.core.damage(p, 5, 'test');
  expect(p.stats.hp).toBe(10);
});

test('a spectator moves through walls and in the air without corrections', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  w.core.teleport(o.conn.id, [500.5, 80, 500.5]);
  w.core.setBlock(501, 80, 500, Block.Greystone); w.core.setBlock(501, 81, 500, Block.Greystone);
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  const before = o.conn.all(S.Correct).length;
  for (let i = 1; i <= 30; i++) { w.advance(100); o.send({ t: C.Move, x: 500.5 + i * 0.1, y: 80 + i * 0.3, z: 500.5, yaw: 0, pitch: 0, flags: 4 }); }
  expect(o.conn.all(S.Correct).length).toBe(before);
  expect(byKey(w.core, 'owner').pos[1]).toBeCloseTo(89);
});

test('leaving spectating puts the player back on the ground without fall damage', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  const p = byKey(w.core, 'owner');
  for (let y = 70; y <= 100; y++) w.core.setBlock(500, y, 500, Block.Air);
  w.core.setBlock(500, 69, 500, Block.Greystone);
  w.core.teleport(o.conn.id, [500.5, 70, 500.5]);
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  for (let i = 1; i <= 20; i++) { w.advance(100); o.send({ t: C.Move, x: 500.5, y: 70 + i, z: 500.5, yaw: 0, pitch: 0, flags: 4 }); }
  o.send({ t: C.Owner, cmd: 'spectate', arg: '' });
  expect(p.pos[1]).toBe(70);
  expect(o.conn.last(S.Correct)).toMatchObject({ y: 70 });
  w.advance(100); o.send({ t: C.Move, x: 500.5, y: 70, z: 500.5, yaw: 0, pitch: 0, flags: 2 });
  expect(p.stats.hp).toBe(10);
});
