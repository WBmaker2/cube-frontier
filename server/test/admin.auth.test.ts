import { hashPassword, verifyPassword, AdminAuth, SESSION_MS, LOCK_MS } from '../src/admin/auth';
import { sqlShim } from './sqlShim';

test('PBKDF2 hash round-trips and rejects wrong passwords', async () => {
  const h = await hashPassword('학교관리자!', { iterations: 1000 });
  expect(h).toMatch(/^pbkdf2\$1000\$/);
  expect(await verifyPassword('학교관리자!', h)).toBe(true);
  expect(await verifyPassword('wrong', h)).toBe(false);
  expect(await verifyPassword('x', 'garbage')).toBe(false);
});

function auth() { let now = 1_000_000; const a = new AdminAuth(sqlShim() as any, () => now); a.migrate(); return { a, advance: (ms: number) => { now += ms; } }; }

test('login issues a 12 h token; expired tokens fail', async () => {
  const { a, advance } = auth();
  const stored = await hashPassword('pw', { iterations: 1000 });
  const r = await a.login('pw', '1.1.1.1', stored) as any;
  expect(r.token).toBeTruthy();
  expect(await a.check(r.token)).toBe(true);
  advance(SESSION_MS + 1);
  expect(await a.check(r.token)).toBe(false);
});

test('5 failures from one IP lock it for 15 minutes, even with the right password', async () => {
  const { a, advance } = auth();
  const stored = await hashPassword('pw', { iterations: 1000 });
  for (let i = 0; i < 5; i++) expect(await a.login('no', '2.2.2.2', stored)).toEqual({ error: 'BAD_PASSWORD' });
  expect(await a.login('pw', '2.2.2.2', stored)).toEqual({ error: 'LOCKED' });
  expect((await a.login('pw', '3.3.3.3', stored) as any).token).toBeTruthy(); // other IPs unaffected
  advance(LOCK_MS + 1);
  expect((await a.login('pw', '2.2.2.2', stored) as any).token).toBeTruthy();
});

test('no configured hash → login refused', async () => {
  const { a } = auth();
  expect(await a.login('pw', '1.1.1.1', undefined)).toEqual({ error: 'NOT_CONFIGURED' });
});

test('parallel wrong passwords cannot beat the 5-try lock (counter moves before the PBKDF2 await)', async () => {
  const { a } = auth();
  const stored = await hashPassword('pw', { iterations: 1000 });
  const rs = await Promise.all(Array.from({ length: 20 }, () => a.login('no', '4.4.4.4', stored)));
  expect(rs.filter((r) => (r as any).error === 'BAD_PASSWORD').length).toBe(5);
  expect(await a.login('pw', '4.4.4.4', stored)).toEqual({ error: 'LOCKED' });
});
