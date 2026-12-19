import { LobbyCore } from '../src/lobby/LobbyCore';
import { Reports, REPORT_LINES_KEEP_MS } from '../src/lobby/reports';
import { sqlShim } from './sqlShim';

function lobby() { let now = 1_000_000; const core = new LobbyCore(sqlShim() as any, () => now); core.migrate(); return { core, advance: (ms: number) => { now += ms; }, get now() { return now; } }; }

test('a report stores the last 50 chat lines with status open', () => {
  const l = lobby();
  const r = new Reports(l.core.sql as any, () => l.now); r.migrate();
  const lines = Array.from({ length: 70 }, (_, i) => ({ at: i, from: 'x', text: `줄 ${i}` }));
  const id = r.create({ worldId: 'w', reporter: 'p1', target: 'p2', reason: '욕설', lines });
  const got = r.get(id)!;
  expect(got.status).toBe('open');
  expect(got.lines.length).toBe(50);
  expect(got.lines[0].text).toBe('줄 20');
  expect(r.list('open').map((x) => x.id)).toEqual([id]);
  r.setStatus(id, 'done');
  expect(r.list('open')).toEqual([]);
});

test('attached chat lines are deleted after 7 days, the report itself stays', () => {
  const l = lobby();
  const r = new Reports(l.core.sql as any, () => l.now); r.migrate();
  const id = r.create({ worldId: 'w', reporter: 'p1', target: 'p2', reason: '', lines: [{ at: 0, from: 'x', text: 'hi' }] });
  l.advance(REPORT_LINES_KEEP_MS + 1);
  expect(r.purge()).toBe(1);
  expect(r.get(id)!.lines).toEqual([]);
});

test('a banned player is refused in every world; a world ban only blocks that world', async () => {
  const l = lobby();
  const o = await l.core.createPlayer('주인장') as any, k = await l.core.createPlayer('친구') as any;
  const po = (await l.core.auth(o.token))!, pk = (await l.core.auth(k.token))!;
  const w1 = await l.core.createWorld(po, '하나', 'survival') as any, w2 = await l.core.createWorld(po, '둘', 'survival') as any;
  l.core.joinByInvite(pk, w1.inviteCode); l.core.joinByInvite(pk, w2.inviteCode);
  l.core.banFromWorld(w1.worldId, pk.id);
  expect(l.core.authorizeJoin(pk, w1.worldId)).toEqual({ ok: false, code: 'BANNED' });
  expect(l.core.authorizeJoin(pk, w2.worldId).ok).toBe(true);
  expect(l.core.joinByInvite(pk, w1.inviteCode)).toEqual({ error: 'BANNED' });
  l.core.setBanned(pk.id, true);
  const again = (await l.core.auth(k.token))!;
  expect(l.core.authorizeJoin(again, w2.worldId)).toEqual({ ok: false, code: 'BANNED' });
});

test('each attached line is deleted exactly 7 days after it was said', () => {
  const l = lobby();
  const r = new Reports(l.core.sql as any, () => l.now); r.migrate();
  const t0 = l.now;
  const id = r.create({ worldId: 'w', reporter: 'p1', target: 'p2', reason: '', lines: [{ at: t0 - 3 * 24 * 3600_000, from: 'x', text: 'old' }, { at: t0, from: 'x', text: 'new' }] });
  l.advance(4 * 24 * 3600_000 + 60_000); // the old line is now 7 days + 1 minute old
  expect(r.nextExpiry()).toBe(t0 - 3 * 24 * 3600_000 + REPORT_LINES_KEEP_MS); // the lobby alarm wakes then
  r.purge();
  expect(r.get(id)!.lines.map((x) => x.text)).toEqual(['new']);
  expect(r.nextExpiry()).toBe(t0 + REPORT_LINES_KEEP_MS);
});
