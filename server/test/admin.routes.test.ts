import { handleRequest, addRoute } from '../src/index';
import { adminRoute, AdminService, CANDIDATE_DAYS, ARCHIVE_DAYS } from '../src/admin/routes';
import { AdminAuth, hashPassword } from '../src/admin/auth';
import { LobbyCore } from '../src/lobby/LobbyCore';
import { Reports } from '../src/lobby/reports';
import { Usage } from '../src/lobby/usage';
import { sqlShim } from './sqlShim';

addRoute(adminRoute);
const ORIGIN = 'https://me.github.io';
const DAY = 24 * 3600_000;

async function setup() {
  let now = Date.parse('2026-12-19T00:00:00Z');
  const sql = sqlShim() as any;
  const lobby = new LobbyCore(sql, () => now); lobby.migrate();
  const reports = new Reports(sql, () => now); reports.migrate();
  let usageRaw: string | null = null;
  const usage = new Usage({ load: () => usageRaw, save: (v) => { usageRaw = v; } });
  const auth = new AdminAuth(sql, () => now); auth.migrate();
  const worldCalls: string[] = [];
  const hash = await hashPassword('관리자비번', { iterations: 1000 });
  const svc = new AdminService({
    lobby, reports, usage, auth, now: () => now, passwordHash: () => hash,
    usageCfg: () => ({ plan: 'free', dailyFree: 100_000, monthlyPaid: 1_000_000, warnPct: 80, blockPct: 90 }),
    world: async (id, path, body) => { worldCalls.push(`${id}${path}${body ? ' ' + JSON.stringify(body) : ''}`); return new Response(path === '/backup' ? JSON.stringify({ meta: { id }, deltas: [], players: [] }) : path === '/players' ? JSON.stringify({ players: [{ name: '토끼', x: 1, y: 70, z: 2, spectator: false }] }) : '{"ok":true}'); },
  });
  svc.migrate();
  const e: any = {
    ALLOWED_ORIGIN: ORIGIN,
    LOBBY: { idFromName: () => 'lobby', get: () => ({ admin: (m: string, p: string, q: string, b: any, t: string, ip: string) => svc.handle(m, p, new URLSearchParams(q), b, t, ip) }) },
    WORLD: { idFromName: (n: string) => n, get: () => ({}) },
  };
  const owner = (await lobby.createPlayer('주인장')) as any;
  const po = (await lobby.auth(owner.token))!;
  const world = (await lobby.createWorld(po, '모험 섬', 'survival')) as any;
  const req = (method: string, path: string, body?: unknown, token?: string, ip = '9.9.9.9') => handleRequest(new Request('https://api' + path, { method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), e);
  const login = async () => ((await (await req('POST', '/admin/login', { password: '관리자비번' })).json()) as any).token as string;
  return { req, login, lobby, reports, svc, worldCalls, world, po, owner, advance: (ms: number) => { now += ms; } };
}

test('admin endpoints need a token', async () => {
  const s = await setup();
  expect((await s.req('GET', '/admin/dashboard')).status).toBe(401);
  expect((await s.req('GET', '/admin/dashboard', undefined, 'nope')).status).toBe(401);
});

test('5 wrong passwords from one IP → 429 for 15 minutes', async () => {
  const s = await setup();
  for (let i = 0; i < 5; i++) expect((await s.req('POST', '/admin/login', { password: 'x' }, undefined, '5.5.5.5')).status).toBe(401);
  expect((await s.req('POST', '/admin/login', { password: '관리자비번' }, undefined, '5.5.5.5')).status).toBe(429);
});

test('tokens older than 12 hours are refused', async () => {
  const s = await setup();
  const t = await s.login();
  expect((await s.req('GET', '/admin/dashboard', undefined, t)).status).toBe(200);
  s.advance(12 * 3600_000 + 1);
  expect((await s.req('GET', '/admin/dashboard', undefined, t)).status).toBe(401);
});

test('dashboard shows usage, worlds and cleanup candidates after 60 days', async () => {
  const s = await setup();
  s.advance((CANDIDATE_DAYS + 1) * DAY);
  const t = await s.login();
  const d = await (await s.req('GET', '/admin/dashboard', undefined, t)).json() as any;
  expect(d.totalWorlds).toBe(1);
  expect(d.cleanupCandidates.map((w: any) => w.id)).toEqual([s.world.worldId]);
  expect(d.usage.dailyLimit).toBe(100_000);
});

test('90 days idle → archived by the alarm, join gets ARCHIVED, and nothing is ever auto-deleted', async () => {
  const s = await setup();
  s.advance((ARCHIVE_DAYS + 1) * DAY);
  expect(s.svc.archiveStale()).toBe(1);
  expect(s.lobby.authorizeJoin(s.po, s.world.worldId)).toEqual({ ok: false, code: 'ARCHIVED' });
  s.advance(60 * DAY);
  s.svc.archiveStale();
  const t = await s.login();
  const list = await (await s.req('GET', '/admin/worlds', undefined, t)).json() as any;
  expect(list.worlds.length).toBe(1);
  expect(list.worlds[0].archived).toBe(true);
});

test('delete needs the exact world name', async () => {
  const s = await setup();
  const t = await s.login();
  expect((await s.req('DELETE', `/admin/worlds/${s.world.worldId}`, { confirmName: '모험' }, t)).status).toBe(400);
  expect((await s.req('DELETE', `/admin/worlds/${s.world.worldId}`, { confirmName: '모험 섬' }, t)).status).toBe(200);
  expect(s.worldCalls.some((c) => c.includes('/control') && c.includes('wipe'))).toBe(true);
  const list = await (await s.req('GET', '/admin/worlds', undefined, t)).json() as any;
  expect(list.worlds.length).toBe(0);
});

test('lock kicks players, is audited, and blocks joining', async () => {
  const s = await setup();
  const t = await s.login();
  expect((await s.req('POST', `/admin/worlds/${s.world.worldId}/lock`, {}, t)).status).toBe(200);
  expect(s.lobby.authorizeJoin(s.po, s.world.worldId)).toEqual({ ok: false, code: 'LOCKED' });
  expect(s.worldCalls.some((c) => c.includes('kickAll'))).toBe(true);
  const audit = await (await s.req('GET', '/admin/audit', undefined, t)).json() as any;
  expect(audit.entries.map((a: any) => a.action)).toContain('world.lock');
  expect(audit.entries[0].ip).toBe('9.9.9.9');
});

test('maintenance mode blocks new joins', async () => {
  const s = await setup();
  const t = await s.login();
  expect((await s.req('PUT', '/admin/settings', { maintenance: true }, t)).status).toBe(200);
  expect(s.lobby.authorizeJoin(s.po, s.world.worldId)).toEqual({ ok: false, code: 'MAINTENANCE' });
  const st = await (await s.req('GET', '/admin/settings', undefined, t)).json() as any;
  expect(st.maintenance).toBe(true);
});

test('backup returns {meta, deltas, players}', async () => {
  const s = await setup();
  const t = await s.login();
  const b = await (await s.req('GET', `/admin/worlds/${s.world.worldId}/backup`, undefined, t)).json() as any;
  expect(Object.keys(b).sort()).toEqual(['deltas', 'meta', 'players']);
});

test('report actions: mute sets a time limit, ban blocks the player everywhere', async () => {
  const s = await setup();
  const k = (await s.lobby.createPlayer('친구')) as any;
  const pk = (await s.lobby.auth(k.token))!;
  const r1 = s.reports.create({ worldId: s.world.worldId, reporter: s.po.id, target: pk.id, reason: '', lines: [] });
  const t = await s.login();
  const reps = await (await s.req('GET', '/admin/reports', undefined, t)).json() as any;
  expect(reps.reports[0].targetName).toBe('친구');
  expect((await s.req('POST', `/admin/reports/${r1}`, { action: 'mute', minutes: 30 }, t)).status).toBe(200);
  expect(s.lobby.player(pk.id)!.mutedUntil).toBeGreaterThan(Date.parse('2026-12-19T00:29:00Z'));
  const r2 = s.reports.create({ worldId: s.world.worldId, reporter: s.po.id, target: pk.id, reason: '', lines: [] });
  await s.req('POST', `/admin/reports/${r2}`, { action: 'ban' }, t);
  expect(s.lobby.player(pk.id)!.banned).toBe(true);
  expect(s.reports.get(r2)!.status).toBe('done');
});

test('settings show default usage limits, and saving them back unchanged works', async () => {
  const s = await setup();
  const t = await s.login();
  const st = await (await s.req('GET', '/admin/settings', undefined, t)).json() as any;
  expect(st).toMatchObject({ dailyFree: 100_000, monthlyPaid: 1_000_000, warnPct: 80, blockPct: 90, maxPerPlayer: 3, maxWorlds: 100, plan: 'free' });
  expect((await s.req('PUT', '/admin/settings', st, t)).status).toBe(200);
});

test('audit IP addresses are blanked after 30 days; the action stays', async () => {
  const s = await setup();
  const t = await s.login();
  await s.req('POST', `/admin/worlds/${s.world.worldId}/lock`, {}, t);
  s.advance(31 * DAY);
  s.svc.purgeOldIps();
  const rows = ((await (await s.req('GET', '/admin/audit', undefined, await s.login())).json()) as any).entries as any[];
  const old = rows.filter((r) => r.at < Date.parse('2026-12-20T00:00:00Z'));
  expect(old.map((r) => r.action)).toContain('world.lock');
  expect(old.every((r) => r.ip === '')).toBe(true);
  expect(rows.find((r) => r.at >= Date.parse('2026-12-20T00:00:00Z'))?.ip).toBe('9.9.9.9'); // today's login keeps its IP
});

const audits = async (s: Awaited<ReturnType<typeof setup>>) => (((await (await s.req('GET', '/admin/audit', undefined, await s.login())).json()) as any).entries as any[]).map((r) => r.action);

test('players lists the people in a world; announce sends a banner; both are audited', async () => {
  const s = await setup();
  const t = await s.login();
  const id = s.world.worldId;
  const r = await (await s.req('GET', `/admin/worlds/${id}/players`, undefined, t)).json() as any;
  expect(r.players).toEqual([{ name: '토끼', x: 1, y: 70, z: 2, spectator: false }]);
  expect((await s.req('POST', `/admin/worlds/${id}/announce`, { text: '  ' }, t)).status).toBe(400);
  expect((await s.req('POST', `/admin/worlds/${id}/announce`, { text: '곧 끝나요' }, t)).status).toBe(200);
  expect(s.worldCalls).toContain(`${id}/control {"action":"notice","arg":"곧 끝나요"}`);
  expect(await audits(s)).toEqual(expect.arrayContaining(['world.players', 'world.announce']));
});

test('restore accepts a backup of the same world (even over 32 KB) and refuses another world', async () => {
  const s = await setup();
  const t = await s.login();
  const id = s.world.worldId;
  const other = { meta: { id: 'ffffffffffffffff' }, deltas: [], players: [] };
  const r1 = await s.req('POST', `/admin/worlds/${id}/restore`, { backup: other }, t);
  expect(r1.status).toBe(400);
  expect(((await r1.json()) as any).error).toBe('WRONG_WORLD');
  expect((await s.req('POST', `/admin/worlds/${id}/restore`, { backup: { meta: { id } } }, t)).status).toBe(400); // not a backup file
  const big = { meta: { id, name: '모험 섬' }, deltas: [{ k: '0,4,0', d: Array.from({ length: 6000 }, (_, i) => [i, 3]) }], players: [] };
  const r2 = await s.req('POST', `/admin/worlds/${id}/restore`, { backup: big }, t);
  expect(r2.status).toBe(200);
  expect(s.worldCalls.some((c) => c.startsWith(`${id}/restore `))).toBe(true);
  expect(await audits(s)).toContain('world.restore');
});

test('other admin routes still refuse bodies over 32 KB', async () => {
  const s = await setup();
  const t = await s.login();
  expect((await s.req('POST', `/admin/worlds/${s.world.worldId}/announce`, { text: 'a'.repeat(40_000) }, t)).status).toBe(413);
});
