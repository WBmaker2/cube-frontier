import { PROTOCOL_VERSION } from '../../shared/src/protocol';
import type { Env } from './env';
import { json, originAllowed } from './http';

import { S, encodeServer } from '../../shared/src/protocol';

const MAX_BODY = 4096;

type RefuseSocket = { accept(): void; send(b: ArrayBuffer): void; close(code: number, reason: string): void };
/**
 * Browsers cannot read the body of a failed WebSocket upgrade, so a join refusal is sent as
 * S.Error over an accepted socket; the client then shows the message and stops reconnecting.
 */
export const wsDeps = {
  refuseWith(server: RefuseSocket, code: string, respond: () => Response): Response {
    server.accept();
    server.send(encodeServer({ t: S.Error, code }));
    server.close(4003, 'refused');
    return respond();
  },
  refuse(code: string): Response {
    const [client, server] = Object.values(new WebSocketPair());
    return wsDeps.refuseWith(server as unknown as RefuseSocket, code, () => new Response(null, { status: 101, webSocket: client }));
  },
};
export type LobbyApi = {
  createPlayer(nickname: string, ip?: string): Promise<unknown>;
  recover(words: string[], ip: string): Promise<unknown>;
  me(token: string): Promise<unknown>;
  createWorld(token: string, name: string, mode: 'survival' | 'creative'): Promise<any>;
  listWorlds(token: string): Promise<any>;
  joinByInvite(token: string, code: string): Promise<any>;
  authorizeWs(token: string, worldId: string): Promise<{ ok: true; isOwner: boolean; playerId: string; nickname: string; mutedUntil?: number } | { ok: false; code: string }>;
  createReport(token: string, worldId: string, ctx: { targetKey: string; targetName: string; lines: { at: number; from: string; text: string }[] }, reason: string): Promise<any>;
  discardWorld(worldId: string): Promise<void>;
  usageGate(): Promise<'ok' | 'warn' | 'block'>;
  record(requests: number): Promise<void>;
};

export const lobbyOf = (env: Env) => env.LOBBY.get(env.LOBBY.idFromName('lobby')) as unknown as LobbyApi;

/** Wraps a Durable Object stub so every RPC or fetch on it is counted (each one is a billed request). */
function counted<T extends object>(stub: T, c: { n: number }): T {
  return new Proxy(stub, { get(t, k) { const v = (t as any)[k]; return typeof v === 'function' ? (...a: unknown[]) => { c.n++; return Reflect.apply(v, t, a); } : v; } });
}
const bearer = (req: Request) => req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';

class ApiError extends Error { constructor(public status: number, public code: string) { super(code); } }

async function body(req: Request): Promise<any> {
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > MAX_BODY) throw new ApiError(413, 'TOO_LARGE');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new ApiError(413, 'TOO_LARGE');
  try { return JSON.parse(text || '{}'); } catch { throw new ApiError(400, 'BAD_JSON'); }
}

const errStatus = (e: string) => (e === 'CREATE_FAILED' ? 503 : e === 'BAD_TOKEN' ? 401 : e.startsWith('LIMIT') || e === 'BANNED' || e === 'NOT_MEMBER' ? 403 : e === 'NOT_FOUND' ? 404 : e === 'RATE_LIMIT' ? 429 : 400);

export async function apiRoute(req: Request, env: Env, url: URL, cors: Headers): Promise<Response | null> {
  const p = url.pathname;
  if (!p.startsWith('/api/') && !p.startsWith('/ws/')) return null;
  const calls = { n: 0 };
  const raw = lobbyOf(env);
  const lobby = counted(raw, calls);
  const world = (id: string) => counted(env.WORLD.get(env.WORLD.idFromName(id)), calls);
  try {
    return await route();
  } finally {
    // Every lobby/world call this request made, plus this record call (design §4.2 counts DO requests).
    if (calls.n > 0) await Promise.resolve(raw.record(calls.n + 1)).catch(() => {});
  }
  async function route(): Promise<Response | null> {
  try {
    if (p.startsWith('/ws/')) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      if (!originAllowed(req, env)) return new Response('forbidden', { status: 403 });
      // an open tab from before a deploy speaks the old protocol: tell it to reload instead of misreading messages
      if (url.searchParams.get('v') !== String(PROTOCOL_VERSION)) return wsDeps.refuse('OUTDATED');
      const worldId = p.slice(4);
      if (!/^[a-f0-9]{16}$/.test(worldId)) return wsDeps.refuse('BAD_INVITE');
      const gate = await lobby.usageGate();
      if (gate === 'block') return wsDeps.refuse('QUOTA');
      const a = await lobby.authorizeWs(url.searchParams.get('token') ?? '', worldId);
      if (!a.ok) return wsDeps.refuse(a.code);
      const h = new Headers(req.headers);
      h.set('X-Player-Key', a.playerId); h.set('X-Nickname', encodeURIComponent(a.nickname)); h.set('X-Muted-Until', String(a.mutedUntil ?? 0));
      const stub = world(worldId);
      return stub.fetch(new Request('https://world/ws', { headers: h }));
    }
    const tok = bearer(req);
    let out: any;
    if (p === '/api/players' && req.method === 'POST') out = await lobby.createPlayer(String((await body(req)).nickname ?? ''), req.headers.get('CF-Connecting-IP') ?? '');
    else if (p === '/api/recover' && req.method === 'POST') { const b = await body(req); out = await lobby.recover(Array.isArray(b.words) ? b.words.slice(0, 4).map(String) : [], req.headers.get('CF-Connecting-IP') ?? ''); }
    else {
      if (!tok) return json({ error: 'BAD_TOKEN' }, 401, cors);
      if (p === '/api/me') out = (await lobby.me(tok)) ?? { error: 'BAD_TOKEN' };
      else if (p === '/api/worlds' && req.method === 'GET') { const r = await lobby.listWorlds(tok); out = Array.isArray(r) ? { worlds: r } : r; }
      else if (p === '/api/worlds' && req.method === 'POST') {
        const b = await body(req);
        out = await lobby.createWorld(tok, String(b.name ?? ''), b.mode === 'creative' ? 'creative' : 'survival');
        if (out.worldId) {
          const me: any = await lobby.me(tok);
          const init = await world(out.worldId).fetch(new Request('https://world/init', { method: 'POST', body: JSON.stringify({ id: out.worldId, seed: out.seed, owner: me.id, name: String(b.name ?? '').trim().slice(0, 24), mode: b.mode === 'creative' ? 'creative' : 'survival', template: b.template === 'flat' ? 'flat' : 'natural' }) }));
          delete out.seed;
          // A lobby row without a started world could never be joined: undo it.
          if (!init.ok) { await lobby.discardWorld(out.worldId); out = { error: 'CREATE_FAILED' }; }
        }
      } else if (p === '/api/worlds/join' && req.method === 'POST') out = await lobby.joinByInvite(tok, String((await body(req)).inviteCode ?? ''));
      else if (p === '/api/reports' && req.method === 'POST') {
        const b = await body(req);
        const worldId = String(b.worldId ?? '');
        if (!/^[a-f0-9]{16}$/.test(worldId)) return json({ error: 'NOT_FOUND' }, 404, cors);
        const r = await world(worldId).fetch(new Request(`https://world/report-context?slot=${Number(b.targetPlayerId) | 0}`));
        if (!r.ok) return json({ error: 'TARGET_GONE' }, 404, cors);
        out = await lobby.createReport(tok, worldId, (await r.json()) as any, String(b.reason ?? '').slice(0, 200));
      }
      else return null;
    }
    if (out && typeof out === 'object' && 'error' in out) return json(out, errStatus(out.error), cors);
    return json(out, 200, cors);
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.code }, e.status, cors); // with CORS, so the page can show the reason
    throw e;
  }
  }
}
