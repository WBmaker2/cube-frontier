import { Usage, DEFAULT_USAGE_CFG, type UsageStore } from '../src/lobby/usage';
import { handleRequest, addRoute } from '../src/index';
import { apiRoute } from '../src/api';
import { refusals } from './wsRefusal';
import { S, PROTOCOL_VERSION } from '../../shared/src/protocol';

const day = (d: string) => Date.parse(d + 'Z');
function store(): UsageStore { let v: string | null = null; return { load: () => v, save: (s) => { v = s; } }; }

test('free plan: 80,000 today → warn, 90,000 → block', () => {
  const u = new Usage(store());
  const now = day('2026-12-19T10:00:00');
  u.record(79_999, now); expect(u.status(DEFAULT_USAGE_CFG, now)).toBe('ok');
  u.record(1, now); expect(u.status(DEFAULT_USAGE_CFG, now)).toBe('warn');
  u.record(10_000, now); expect(u.status(DEFAULT_USAGE_CFG, now)).toBe('block');
  expect(u.today(now)).toBe(90_000);
});

test('daily count resets at UTC midnight, monthly keeps adding', () => {
  const s = store();
  const u = new Usage(s);
  u.record(95_000, day('2026-12-19T23:59:00'));
  const next = day('2026-12-20T00:00:01');
  expect(u.today(next)).toBe(0);
  expect(u.status(DEFAULT_USAGE_CFG, next)).toBe('ok');
  u.record(5, next);
  expect(new Usage(s).month(next)).toBe(95_005); // persisted
});

test('paid plan blocks at 900,000 this month and resets on the 1st', () => {
  const cfg = { ...DEFAULT_USAGE_CFG, plan: 'paid' as const };
  const u = new Usage(store());
  u.record(899_999, day('2026-12-30T12:00:00'));
  expect(u.status(cfg, day('2026-12-30T12:00:00'))).toBe('warn');
  u.record(1, day('2026-12-31T12:00:00'));
  expect(u.status(cfg, day('2026-12-31T12:00:00'))).toBe('block');
  expect(u.month(day('2027-01-01T00:00:01'))).toBe(0);
  expect(u.status(cfg, day('2027-01-01T00:00:01'))).toBe('ok');
});

test('websocket messages count as 1/20 of a request', () => {
  const u = new Usage(store());
  const now = day('2026-12-19T10:00:00');
  u.recordWsMessages(400, now);
  expect(u.today(now)).toBe(20);
});

test('when blocked, new websocket joins get QUOTA (players already inside are untouched by the gate)', async () => {
  addRoute(apiRoute);
  const e: any = {
    ALLOWED_ORIGIN: 'https://me.github.io',
    LOBBY: { idFromName: () => 'lobby', get: () => ({ usageGate: async () => 'block', record: async () => {} }) },
    WORLD: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response('upgraded') }) },
  };
  refusals.length = 0;
  await handleRequest(new Request(`https://api/ws/0123456789abcdef?token=x&v=${PROTOCOL_VERSION}`, { headers: { Upgrade: 'websocket', Origin: 'https://me.github.io' } }), e);
  expect(refusals[0].sent).toEqual([{ t: S.Error, code: 'QUOTA' }]);
});

test('a world report adds its messages ÷ 20, the lobby calls it made, and itself', () => {
  const u = new Usage(store());
  const now = day('2026-12-19T10:00:00');
  u.recordWorldReport(400, 3, now);
  expect(u.today(now)).toBe(20 + 3 + 1);
});
