import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { WorldCore } from '../src/world/WorldCore';
import { installInventory } from '../src/world/inventorySystem';
import { installJournal } from '../src/world/journalSystem';
import { installGoal } from '../src/world/goalSystem';

function install(core: WorldCore) {
  installInventory(core);
  const journal = installJournal(core);
  const goal = installGoal(core, { onDone: (p) => journal.unlock(p, 'together') });
  return { journal, goal };
}
function setup() { const w = makeWorld({ mode: 'creative' }); return { ...w, ...install(w.core) }; }
const byKey = (core: any, key: string) => [...core.players.values()].find((p: any) => p.key === key);
const sys = (c: { all: (t: S) => any[] }) => c.all(S.Chat).filter((m: any) => m.system).map((m: any) => m.text).join(' ');
const place = (w: { core: WorldCore; advance: (n: number) => void }, a: ReturnType<typeof join>, x: number) => {
  w.core.setBlock(x, 80, 500, Block.Air);
  w.advance(1100);
  a.send({ t: C.BlockReq, op: 1, x, y: 80, z: 500, block: Block.Glass, slot: 4 });
};

test('only the owner sets a goal; everyone sees it; unknown blocks and bad counts are refused', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a');
  a.send({ t: C.Owner, cmd: 'goal', arg: '유리 3' });
  expect(a.conn.last(S.Goal)).toBeUndefined();
  o.send({ t: C.Owner, cmd: 'goal', arg: '없는블록 3' });
  o.send({ t: C.Owner, cmd: 'goal', arg: '유리 0' });
  expect(a.conn.last(S.Goal)).toBeUndefined();
  expect(sys(o.conn)).toContain('/과제');
  o.send({ t: C.Owner, cmd: 'goal', arg: '유리 3' });
  expect(a.conn.last(S.Goal)).toEqual({ t: S.Goal, text: '유리 3개 놓기', have: 0, need: 3 });
  const b = join(w.core, 'b');
  expect(b.conn.last(S.Goal)?.need).toBe(3);
});

test('placing the goal block by anyone counts; the third finishes it with an announcement and the journal for all', () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a'), b = join(w.core, 'b');
  for (const c of [o, a, b]) w.core.teleport(c.conn.id, [500.5, 80, 502.5]);
  o.send({ t: C.Owner, cmd: 'goal', arg: '유리 3' });
  place(w, a, 499); place(w, b, 500);
  w.core.tick();
  expect(o.conn.last(S.Goal)?.have).toBe(2);
  w.core.setBlock(500, 80, 500, Block.Air); // breaking does not lower it
  w.core.tick();
  expect(o.conn.last(S.Goal)?.have).toBe(2);
  place(w, a, 501);
  expect(sys(b.conn)).toContain('학급 과제를 해냈어요');
  expect(b.conn.last(S.Goal)).toMatchObject({ have: 3, need: 3 });
  for (const k of ['owner', 'a', 'b']) expect(byKey(w.core, k).journal).toContain('together');
  expect(w.goal.current()).toBeNull();
});

test('/과제 끝 clears the goal; progress survives a restart', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  w.core.teleport(o.conn.id, [500.5, 80, 502.5]);
  o.send({ t: C.Owner, cmd: 'goal', arg: '유리 3' });
  place(w, o, 499); place(w, o, 500);
  w.core.leave(o.conn.id); // last player out → flush
  const core2 = new WorldCore({ worldId: 'w1', seed: 42, ownerKey: 'owner', persist: w.persist, now: () => w.now, mode: 'creative' });
  const g2 = install(core2);
  expect(g2.goal.current()).toMatchObject({ have: 2, need: 3 });
  const o2 = join(core2, 'owner');
  expect(o2.conn.last(S.Goal)).toMatchObject({ have: 2, need: 3 });
  o2.send({ t: C.Owner, cmd: 'goal', arg: '끝' });
  expect(o2.conn.last(S.Goal)).toMatchObject({ need: 0 });
  expect(g2.goal.current()).toBeNull();
});

test('goal updates are sent at most once per second', () => {
  const w = setup();
  const o = join(w.core, 'owner');
  w.core.teleport(o.conn.id, [500.5, 80, 502.5]);
  o.send({ t: C.Owner, cmd: 'goal', arg: '유리 10' });
  const n0 = o.conn.all(S.Goal).length;
  for (let x = 497; x <= 501; x++) { w.core.setBlock(x, 80, 500, Block.Air); w.advance(100); o.send({ t: C.BlockReq, op: 1, x, y: 80, z: 500, block: Block.Glass, slot: 4 }); w.core.tick(); }
  expect(o.conn.all(S.Goal).length - n0).toBeLessThanOrEqual(1);
  w.advance(1000); w.core.tick();
  expect(o.conn.last(S.Goal)?.have).toBe(5);
});

test('a dig goal counts blocks of that kind broken by anyone', () => {
  const w = setup();
  const a = join(w.core, 'owner'), b = join(w.core, 'b');
  a.send({ t: C.Owner, cmd: 'goal', arg: '캐기 유리 2' });
  expect(b.conn.last(S.Goal)).toMatchObject({ text: '유리 2개 캐기', have: 0, need: 2 });
  for (const x of [500, 501]) {
    w.core.setBlock(x, 80, 500, Block.Glass);
    w.core.teleport(b.conn.id, [x + 0.5, 81, 502.5]);
    w.advance(5000);
    b.send({ t: C.BlockReq, op: 0, x, y: 80, z: 500, block: 0, slot: 0 });
  }
  expect(sys(a.conn)).toContain('학급 과제를 해냈어요! 유리 2개 캐기 완료');
  expect(w.goal.current()).toBeNull();
});

test('a gather goal waits for everyone online (but the owner) to reach the owner\'s spot', () => {
  const w = setup();
  const a = join(w.core, 'owner'), b = join(w.core, 'b'), c = join(w.core, 'c');
  w.core.teleport(a.conn.id, [600.5, 70, 600.5]);
  a.send({ t: C.Owner, cmd: 'goal', arg: '모이기' });
  expect(w.goal.current()).toMatchObject({ kind: 'gather', need: 2, at: [600, 70, 600] });
  expect(c.conn.last(S.Goal)!.text).toBe('(600, 70, 600)에 모이기');
  const arrive = (who: string, pos: [number, number, number]) => { const p = byKey(w.core, who); p.pos = pos; w.core.hooks.onMoved!(p, pos[1]); };
  arrive('b', [602, 70, 601]);
  arrive('b', [601, 70, 600]); // counted once
  expect(w.goal.current()!.have).toBe(1);
  arrive('c', [650, 70, 600]); // too far
  expect(w.goal.current()!.have).toBe(1);
  arrive('c', [600, 71, 599]);
  expect(w.goal.current()).toBeNull();
  expect(sys(b.conn)).toContain('모이기 완료');
});

test('gathering needs someone else online; usage is explained', () => {
  const w = setup();
  const a = join(w.core, 'owner');
  a.send({ t: C.Owner, cmd: 'goal', arg: '모이기' });
  expect(sys(a.conn)).toContain('다른 접속자가 없어서');
  a.send({ t: C.Owner, cmd: 'goal', arg: '캐기 심층암 3' });
  expect(sys(a.conn)).toContain('부술 수 없는 블록');
});
