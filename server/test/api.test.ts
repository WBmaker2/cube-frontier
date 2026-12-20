import { handleRequest, addRoute } from '../src/index';
import { apiRoute } from '../src/api';
import { LobbyCore } from '../src/lobby/LobbyCore';
import { sqlShim } from './sqlShim';
import { refusals } from './wsRefusal';
import { PROTOCOL_VERSION } from '../../shared/src/protocol';
import { S } from '../../shared/src/protocol';

addRoute(apiRoute);
const ORIGIN = 'https://me.github.io';

function env() {
  const core = new LobbyCore(sqlShim() as any); core.migrate();
  const worldCalls: { name: string; url: string; headers: Headers }[] = [];
  const e: any = {
    ALLOWED_ORIGIN: ORIGIN,
    LOBBY: { idFromName: () => 'lobby', get: () => rpcLike(lobbyApi(core)) },
    WORLD: { idFromName: (n: string) => n, get: (n: string) => ({ fetch: async (req: Request) => { worldCalls.push({ name: n, url: req.url, headers: req.headers }); return new Response(req.url.endsWith('/ws') ? 'upgraded' : '{"ok":true}', { status: 200 }); } }) },
  };
  return { e, core, worldCalls };
}

/** Like a Workers RPC stub: a method's own properties (apply, call, bind…) are remote calls that do not exist. */
function rpcLike<T extends Record<string, (...a: any[]) => any>>(api: T): T {
  const out: any = {};
  for (const [k, f] of Object.entries(api)) out[k] = new Proxy(f, { get: (_t, prop) => () => { throw new TypeError(`The RPC receiver does not implement the method "${String(prop)}".`); } });
  return out;
}

const recorded: number[] = [];
// Same surface as LobbyDO's RPC methods.
function lobbyApi(core: LobbyCore) {
  return {
    createPlayer: (n: string) => core.createPlayer(n),
    recover: (w: string[]) => core.recover(w),
    me: async (t: string) => core.auth(t),
    createWorld: async (t: string, name: string, mode: any) => { const p = await core.auth(t); return p ? core.createWorld(p, name, mode) : { error: 'BAD_TOKEN' }; },
    listWorlds: async (t: string) => { const p = await core.auth(t); return p ? core.listWorlds(p) : { error: 'BAD_TOKEN' }; },
    joinByInvite: async (t: string, c: string) => { const p = await core.auth(t); return p ? core.joinByInvite(p, c) : { error: 'BAD_TOKEN' }; },
    authorizeWs: async (t: string, w: string) => { const p = await core.auth(t); if (!p) return { ok: false, code: 'BAD_TOKEN' }; const r = core.authorizeJoin(p, w); return r.ok ? { ...r, playerId: p.id, nickname: p.nickname } : r; },
    discardWorld: async (id: string) => core.removeWorld(id),
    usageGate: async () => 'ok',
    record: async (n: number) => { recorded.push(n); },
  };
}

const post = (path: string, body: unknown, token?: string) => new Request('https://api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path: string, token?: string, extra: Record<string, string> = {}) => new Request('https://api' + path, { headers: { Origin: ORIGIN, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra } });

test('create player → create world → list → websocket forwarded with identity headers', async () => {
  const { e, worldCalls } = env();
  const p = await (await handleRequest(post('/api/players', { nickname: '바위토끼' }), e)).json() as any;
  expect(p.token).toBeTruthy();
  const w = await (await handleRequest(post('/api/worlds', { name: '마을', mode: 'survival' }, p.token), e)).json() as any;
  expect(w.inviteCode).toHaveLength(6);
  expect(worldCalls.some((c) => c.url.endsWith('/init'))).toBe(true);
  const list = await (await handleRequest(get('/api/worlds', p.token), e)).json() as any;
  expect(list.worlds[0].name).toBe('마을');
  const ws = await handleRequest(get(`/ws/${w.worldId}?token=${p.token}&v=${PROTOCOL_VERSION}`, undefined, { Upgrade: 'websocket' }), e);
  expect(await ws.text()).toBe('upgraded');
  const fwd = worldCalls.find((c) => c.url.endsWith('/ws'))!;
  expect(fwd.headers.get('X-Nickname')).toBe(encodeURIComponent('바위토끼'));
  expect(fwd.headers.get('X-Player-Key')).toBeTruthy();
});

test('websocket from a foreign origin is refused with 403', async () => {
  const { e } = env();
  const r = await handleRequest(new Request('https://api/ws/abc?token=x', { headers: { Upgrade: 'websocket', Origin: 'https://evil.example' } }), e);
  expect(r.status).toBe(403);
});

test('websocket for a non-member is refused before reaching the world', async () => {
  const { e, worldCalls } = env();
  const o = await (await handleRequest(post('/api/players', { nickname: '주인' }), e)).json() as any;
  const w = await (await handleRequest(post('/api/worlds', { name: 'x', mode: 'survival' }, o.token), e)).json() as any;
  const g = await (await handleRequest(post('/api/players', { nickname: '손님' }), e)).json() as any;
  refusals.length = 0;
  const r = await handleRequest(get(`/ws/${w.worldId}?token=${g.token}&v=${PROTOCOL_VERSION}`, undefined, { Upgrade: 'websocket' }), e);
  expect(await r.text()).toBe('refused-socket');
  expect(refusals[0].sent).toEqual([{ t: S.Error, code: 'BAD_INVITE' }]);
  expect(refusals[0].closed?.code).toBe(4003);
  expect(worldCalls.filter((c) => c.url.endsWith('/ws')).length).toBe(0);
});

test('websocket refused for quota tells the player QUOTA over the socket', async () => {
  const { e } = env();
  const base = e.LOBBY.get();
  e.LOBBY.get = () => ({ ...base, usageGate: async () => 'block' });
  refusals.length = 0;
  await handleRequest(get(`/ws/0123456789abcdef?token=x&v=${PROTOCOL_VERSION}`, undefined, { Upgrade: 'websocket' }), e);
  expect(refusals[0].sent).toEqual([{ t: S.Error, code: 'QUOTA' }]);
});

test('a tab with an old or missing protocol version is told OUTDATED and not let in', async () => {
  const { e } = env();
  for (const q of ['token=x', `token=x&v=${PROTOCOL_VERSION - 1}`]) {
    refusals.length = 0;
    await handleRequest(get(`/ws/0123456789abcdef?${q}`, undefined, { Upgrade: 'websocket' }), e);
    expect(refusals[0].sent).toEqual([{ t: S.Error, code: 'OUTDATED' }]);
  }
});

test('API without a token is 401', async () => {
  const { e } = env();
  expect((await handleRequest(get('/api/worlds'), e)).status).toBe(401);
});

test('bodies over 4 KB are rejected', async () => {
  const { e } = env();
  const r = await handleRequest(post('/api/players', { nickname: 'x'.repeat(5000) }), e);
  expect(r.status).toBe(413);
  expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN); // the browser can read the error
  expect(await r.json()).toEqual({ error: 'TOO_LARGE' });
});

test('POST /api/reports attaches the world chat context and stores an open report', async () => {
  const { e, core } = env();
  const reports: any[] = [];
  const base = e.LOBBY.get();
  e.LOBBY.get = () => ({ ...base, createReport: async (t: string, w: string, ctx: any, reason: string) => { const p = await core.auth(t); if (!p) return { error: 'BAD_TOKEN' }; reports.push({ reporter: p.id, w, ctx, reason }); return { id: reports.length }; } });
  e.WORLD.get = () => ({ fetch: async (req: Request) => new Response(JSON.stringify(req.url.includes('/report-context') ? { targetKey: 'p2', targetName: '구름', lines: [{ at: 1, from: '구름', text: '나쁜 말' }] } : { ok: true })) });
  const p = await (await handleRequest(post('/api/players', { nickname: '바위토끼' }), e)).json() as any;
  const r = await handleRequest(post('/api/reports', { worldId: '0123456789abcdef', targetPlayerId: 3, reason: '욕설' }, p.token), e);
  expect(r.status).toBe(200);
  expect(reports[0].ctx.targetKey).toBe('p2');
  expect(reports[0].ctx.lines.length).toBe(1);
  expect(reports[0].reason).toBe('욕설');
});

test('usage counts every Durable Object call an API request makes, plus the record call', async () => {
  const { e } = env();
  const p = await (await handleRequest(post('/api/players', { nickname: '바위토끼' }), e)).json() as any;
  recorded.length = 0;
  await handleRequest(post('/api/worlds', { name: '마을', mode: 'survival' }, p.token), e);
  // lobby.createWorld + lobby.me + world /init + lobby.record
  expect(recorded).toEqual([4]);
  recorded.length = 0;
  const w = (await (await handleRequest(get('/api/worlds', p.token), e)).json() as any).worlds[0];
  recorded.length = 0;
  await handleRequest(get(`/ws/${w.worldId}?token=${p.token}&v=${PROTOCOL_VERSION}`, undefined, { Upgrade: 'websocket' }), e);
  // usageGate + authorizeWs + world /ws + record
  expect(recorded).toEqual([4]);
});

test('if the world object fails to start, the new world is removed from the list', async () => {
  const { e } = env();
  e.WORLD.get = () => ({ fetch: async () => new Response('boom', { status: 500 }) });
  const p = await (await handleRequest(post('/api/players', { nickname: '바위토끼' }), e)).json() as any;
  const r = await handleRequest(post('/api/worlds', { name: '마을', mode: 'survival' }, p.token), e);
  expect(((await r.json()) as any).error).toBe('CREATE_FAILED');
  const list = await (await handleRequest(get('/api/worlds', p.token), e)).json() as any;
  expect(list.worlds).toEqual([]);
});
