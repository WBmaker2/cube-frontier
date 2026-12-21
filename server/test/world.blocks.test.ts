import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { generateSub } from '../../shared/src/worldgen';

function standNear(core: any, conn: { id: string }, x: number, y: number, z: number) { core.teleport(conn.id, [x + 0.5, y + 1, z + 2.5]); }

test('breaking a block broadcasts BlockSet to everyone in the world', () => {
  const { core } = makeWorld();
  const a = join(core, 'a'), b = join(core, 'b');
  standNear(core, a.conn, 512, 40, 512);
  a.send({ t: C.BlockReq, op: 0, x: 512, y: 40, z: 512, block: 0, slot: 0 });
  expect(b.conn.last(S.BlockSet)).toEqual({ t: S.BlockSet, x: 512, y: 40, z: 512, block: Block.Air });
  expect(core.blockAt(512, 40, 512)).toBe(Block.Air);
});

test('out-of-world requests are refused and the connection stays open', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  standNear(core, a.conn, 1022, 120, 5);
  for (const [x, y, z] of [[1024, 120, 5], [1022, 128, 5], [-1, 50, 5], [5, -1, 5]]) {
    a.send({ t: C.BlockReq, op: 0, x, y, z, block: 0, slot: 0 });
    expect(core.lastRejection).toBe('OUT_OF_WORLD');
  }
  expect(a.conn.closed).toBeNull();
  expect(a.conn.all(S.BlockSet).length).toBe(0);
});

test('requests further than 6 blocks are refused', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  core.teleport(a.conn.id, [500.5, 60, 500.5]);
  a.send({ t: C.BlockReq, op: 0, x: 507, y: 61, z: 500, block: 0, slot: 0 });
  expect(core.lastRejection).toBe('TOO_FAR');
});

test('unbreakable floor is protected', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  core.teleport(a.conn.id, [10.5, 1, 10.5]);
  a.send({ t: C.BlockReq, op: 0, x: 10, y: 0, z: 10, block: 0, slot: 0 });
  expect(core.lastRejection).toBe('PROTECTED');
});

test('placing a block into air works; placing into a solid block is refused', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  core.teleport(a.conn.id, [600.5, 120, 600.5]);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.Glass, slot: 0 });
  expect(core.blockAt(601, 121, 602)).toBe(Block.Glass);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.Dirt, slot: 0 });
  expect(core.lastRejection).toBe('OCCUPIED');
});

test('more than 10 undecodable messages closes the connection with 1008', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  for (let i = 0; i < 10; i++) core.onMessage(a.conn.id, new Uint8Array([255]).buffer);
  expect(a.conn.closed).toBeNull();
  core.onMessage(a.conn.id, new Uint8Array([255]).buffer);
  expect(a.conn.closed?.code).toBe(1008);
});

test('joining sends deltas of nearby changed sub-chunks only', () => {
  const { core, persist } = makeWorld();
  persist.subs.set('32,2,32', new Map([[0, Block.Glass]]));
  persist.subs.set('5,2,5', new Map([[0, Block.Glass]]));
  const a = join(core, 'a');
  core.teleport(a.conn.id, [520, 40, 520]);
  core.tick();
  const ds = a.conn.all(S.SubDelta).map((d) => `${d.cx},${d.cy},${d.cz}`);
  expect(ds).toContain('32,2,32');
  expect(ds).not.toContain('5,2,5');
});

test('moving too fast is corrected back', () => {
  const { core, advance } = makeWorld({ mode: 'survival' });
  const a = join(core, 'a');
  core.teleport(a.conn.id, [500.5, 60, 500.5]);
  advance(100);
  a.send({ t: C.Move, x: 530.5, y: 60, z: 500.5, yaw: 0, pitch: 0, flags: 0 });
  expect(a.conn.last(S.Correct)).toBeDefined();
  expect(core.positionOf(a.conn.id)![0]).toBeCloseTo(500.5);
});

test('normal movement is accepted and relayed in Players at the next tick', () => {
  const { core, advance } = makeWorld();
  const a = join(core, 'a'), b = join(core, 'b');
  core.teleport(a.conn.id, [500.5, 60, 500.5]);
  advance(100);
  a.send({ t: C.Move, x: 500.9, y: 60, z: 500.5, yaw: 1, pitch: 0, flags: 0 });
  advance(100); core.tick();
  const p = b.conn.last(S.Players)!.list.find((q) => q.id === core.slotOf(a.conn.id));
  expect(p?.x).toBeCloseTo(500.9);
});

test('generated terrain matches the shared generator', () => {
  const { core } = makeWorld();
  const g = generateSub(42, 32, 2, 32);
  expect(core.blockAt(512, 32, 512)).toBe(g[0]);
});

test('placing on a grass tuft replaces it', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  core.teleport(a.conn.id, [600.5, 120, 600.5]);
  core.setBlock(601, 120, 602, Block.Dirt);
  core.setBlock(601, 121, 602, Block.GrassTuft);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.Glass, slot: 0 });
  expect(core.blockAt(601, 121, 602)).toBe(Block.Glass);
});

test('a bare berry bush only goes on soil', () => {
  const { core } = makeWorld();
  const a = join(core, 'a');
  core.teleport(a.conn.id, [600.5, 120, 600.5]);
  core.setBlock(601, 120, 602, Block.Sand);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.BerryBushBare, slot: 0 });
  expect(core.lastRejection).toBe('BAD_BLOCK');
  core.setBlock(601, 120, 602, Block.MossDirt);
  a.send({ t: C.BlockReq, op: 1, x: 601, y: 121, z: 602, block: Block.BerryBushBare, slot: 0 });
  expect(core.blockAt(601, 121, 602)).toBe(Block.BerryBushBare);
});
