import { Attempts } from '../src/lobby/attempts';
import { sqlShim } from './sqlShim';

const slowFail = async () => { await new Promise((r) => setTimeout(r, 5)); return { error: 'NOT_FOUND' }; };

test('parallel recover guesses are capped at the limit, not one per batch', async () => {
  const sql = sqlShim() as any;
  const a = new Attempts(sql, 'recover', 5, 15 * 60_000, () => 1000); a.migrate();
  let ran = 0;
  const rs = await Promise.all(Array.from({ length: 30 }, () => a.guard('1.2.3.4', async () => { ran++; return slowFail(); }, (r) => !('error' in r))));
  expect(ran).toBe(5);
  expect(rs.filter((r) => r.error === 'RATE_LIMIT').length).toBe(25);
});

test('the counter survives an evicted object (stored in SQL)', async () => {
  const sql = sqlShim() as any;
  const mk = () => { const a = new Attempts(sql, 'recover', 5, 15 * 60_000, () => 1000); a.migrate(); return a; };
  const a1 = mk();
  for (let i = 0; i < 5; i++) await a1.guard('ip', slowFail, () => false);
  expect(await mk().guard('ip', slowFail, () => false)).toEqual({ error: 'RATE_LIMIT' });
});

test('a success refunds its own try but does not wipe earlier failures', async () => {
  const sql = sqlShim() as any;
  const a = new Attempts(sql, 'recover', 2, 60_000, () => 1000); a.migrate();
  await a.guard('ip', slowFail, () => false);
  await a.guard('ip', async () => ({ ok: 1 }), () => true);
  await a.guard('ip', slowFail, () => false);
  expect(await a.guard('ip', slowFail, () => false)).toEqual({ error: 'RATE_LIMIT' });
});

test('the window expires', async () => {
  let now = 1000;
  const a = new Attempts(sqlShim() as any, 'recover', 1, 60_000, () => now); a.migrate();
  await a.guard('ip', slowFail, () => false);
  expect(await a.guard('ip', slowFail, () => false)).toEqual({ error: 'RATE_LIMIT' });
  now += 60_001;
  expect(await a.guard('ip', slowFail, () => false)).toEqual({ error: 'NOT_FOUND' });
});

test("'keep' mode counts successes too (account creation: 5 per IP per hour)", async () => {
  const a = new Attempts(sqlShim() as any, 'signup', 5, 3600_000, () => 1000, 'keep'); a.migrate();
  const ok = async () => ({ token: 't' });
  for (let i = 0; i < 5; i++) expect(await a.guard('ip', ok, () => true)).toEqual({ token: 't' });
  expect(await a.guard('ip', ok, () => true)).toEqual({ error: 'RATE_LIMIT' });
  expect(await a.guard('other-ip', ok, () => true)).toEqual({ token: 't' });
});
