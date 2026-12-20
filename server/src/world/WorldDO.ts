import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { WorldCore, type GameMode } from './WorldCore';
import { SqlPersist, type WorldBackup } from './persistence';
import type { Conn } from './session';
import { installGameplay, type WorldServices } from './gameplay';
import { goalText } from './goalSystem';
import { S } from '../../../shared/src/protocol';
import { purgeChatLog, CHAT_KEEP_MS } from './chatSystem';

const USAGE_REPORT_MS = 60_000;
const TICK_MS = 100;

/** One Durable Object per world (design §5.5). Thin wrapper around WorldCore. */
export class WorldDO extends DurableObject<Env> {
  private persist: SqlPersist;
  private core: WorldCore | null = null;
  private systems: ReturnType<typeof installGameplay> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private wsMsgs = 0;
  /** Calls this object makes to the lobby, reported with the message count (each is a billed request). */
  private lobbyCalls = 0;
  private lastUsageReport = Date.now();
  private conns = new Map<WebSocket, string>();
  private nextId = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.persist = new SqlPersist(ctx.storage.sql as any);
    this.persist.migrate();
    // Sockets surviving an eviction have no in-memory session: ask clients to reconnect.
    for (const ws of ctx.getWebSockets()) { try { ws.close(1012, 'restart'); } catch { /* ignore */ } }
    // A fresh object has nobody inside: correct a count the lobby may still hold from before a deploy.
    const id = this.persist.meta('id');
    if (id) {
      this.lobbyCalls++;
      const lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby')) as any;
      ctx.waitUntil(Promise.resolve(lobby.presence(id, 0)).catch(() => {}));
    }
  }

  private getCore(): WorldCore | null {
    if (this.core) return this.core;
    const seed = this.persist.meta('seed');
    if (!seed) return null;
    this.core = new WorldCore({
      worldId: this.persist.meta('id') ?? '', seed: Number(seed), ownerKey: this.persist.meta('owner') ?? '',
      persist: this.persist, template: this.persist.meta('template') === 'flat' ? 'flat' : 'natural', now: () => Date.now(), mode: (this.persist.meta('mode') as GameMode) ?? 'survival', pvp: this.persist.meta('pvp') === '1',
    });
    // each services() call is one stub; the settings refresh makes two calls on it (banned words + chat flag)
    this.systems = installGameplay(this.core, { worldId: this.persist.meta('id') ?? '', services: () => {
      this.lobbyCalls++;
      const stub = this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby')) as unknown as WorldServices;
      return {
        bannedWords: () => { this.lobbyCalls++; return stub.bannedWords(); }, chatEnabled: () => stub.chatEnabled(),
        resetInvite: (w) => stub.resetInvite(w), banFromWorld: (w, k) => stub.banFromWorld(w, k),
      };
    } });
    return this.core;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      const b = (await req.json()) as { id: string; seed: number; owner: string; name: string; mode: GameMode; template?: string };
      if (this.persist.meta('seed')) return Response.json({ ok: true, existed: true });
      this.persist.setMeta('id', b.id); this.persist.setMeta('seed', String(b.seed)); this.persist.setMeta('owner', b.owner);
      this.persist.setMeta('name', b.name); this.persist.setMeta('mode', b.mode); this.persist.setMeta('template', b.template === 'flat' ? 'flat' : 'natural'); this.persist.setMeta('pvp', '0');
      this.persist.setMeta('createdAt', String(Date.now())); this.persist.setMeta('lastActiveAt', String(Date.now()));
      return Response.json({ ok: true });
    }
    if (url.pathname === '/ws') return this.upgrade(req);
    if (url.pathname === '/status') {
      const core = this.getCore();
      return Response.json({ online: core?.onlineCount ?? 0, name: this.persist.meta('name'), lastActiveAt: Number(this.persist.meta('lastActiveAt') ?? 0), subs: this.persist.allSubKeys().length });
    }
    if (url.pathname === '/report-context') {
      this.getCore();
      const ctx = this.systems?.chat.reportContext(Number(url.searchParams.get('slot')));
      return ctx ? Response.json(ctx) : Response.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    if (url.pathname === '/control' && req.method === 'POST') return this.control((await req.json()) as { action: string; arg?: string });
    if (url.pathname === '/backup') {
      // Players online right now are saved first so the file has their latest inventory.
      if (this.core) for (const p of this.core.players.values()) this.core.savePlayer(p);
      return Response.json(this.persist.exportBackup());
    }
    if (url.pathname === '/players') {
      this.getCore();
      const g = this.systems?.goal.current();
      return Response.json({ players: this.systems?.room.positions() ?? [], goal: g ? { text: goalText(g), have: g.have, need: g.need } : null });
    }
    if (url.pathname === '/restore' && req.method === 'POST') {
      const b = (await req.json()) as WorldBackup;
      if (b?.meta?.id !== this.persist.meta('id')) return Response.json({ error: 'WRONG_WORLD' }, { status: 400 });
      const core = this.core;
      if (core) for (const id of [...core.players.keys()]) core.kick(id, 'RESTORED');
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      this.core = null; this.systems = null; // dropped without a flush: the backup replaces everything
      if (!this.persist.importBackup(b)) return Response.json({ error: 'BAD_BACKUP' }, { status: 400 });
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }

  private async control(b: { action: string; arg?: string }): Promise<Response> {
    const core = this.getCore();
    switch (b.action) {
      case 'kickAll': if (core) for (const id of [...core.players.keys()]) core.kick(id, b.arg ?? 'LOCKED'); break;
      case 'kickPlayer': if (core) for (const [id, p] of core.players) if (p.key === b.arg) core.kick(id, 'KICKED'); break;
      case 'wipe':
        if (core) for (const id of [...core.players.keys()]) core.kick(id, 'ARCHIVED');
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        await this.ctx.storage.deleteAll();
        this.core = null; this.systems = null;
        this.persist.migrate(); // tables exist again for any later request
        break;
      case 'notice': if (core && b.arg) this.systems?.room.notice(b.arg); break;
      case 'chatOff': this.persist.setMeta('chatOff', b.arg === '1' ? '1' : '0'); break;
      case 'mute': if (core) { const m = JSON.parse(b.arg ?? '{}') as { key: string; until: number }; for (const p of core.players.values()) if (p.key === m.key) { p.mutedUntil = m.until; core.send(p, { t: S.Chat, from: '', text: '관리자가 잠시 채팅을 막았어요.', system: true }); } } break;
      case 'warn': if (core) for (const p of core.players.values()) if (p.key === b.arg) core.send(p, { t: S.Chat, from: '', text: '관리자 경고: 친구들에게 친절하게 말해 주세요. 계속되면 채팅이 막힐 수 있어요.', system: true }); break;
    }
    return Response.json({ ok: true });
  }

  private upgrade(req: Request): Response {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const core = this.getCore();
    if (!core) return new Response('no such world', { status: 404 });
    const key = req.headers.get('X-Player-Key'), nickname = req.headers.get('X-Nickname');
    if (!key || !nickname) return new Response('unauthenticated', { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const id = `c${++this.nextId}`;
    this.conns.set(server, id);
    const conn: Conn = { id, send: (b) => server.send(b), close: (c, r) => { try { server.close(c, r); } catch { /* ignore */ } } };
    const r = core.join(conn, { key, nickname: decodeURIComponent(nickname), mutedUntil: Number(req.headers.get('X-Muted-Until') ?? 0) || 0 });
    if (r === 'ok') {
      this.persist.setMeta('lastActiveAt', String(Date.now()));
      this.ensureTimer();
      this.reportPresence();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private ensureTimer() {
    if (this.timer || !this.core) return;
    this.timer = setInterval(() => {
      const core = this.core!;
      core.tick();
      if (Date.now() - this.lastUsageReport >= USAGE_REPORT_MS || !core.wantsTimer) this.reportUsage();
      if (!core.wantsTimer) { clearInterval(this.timer!); this.timer = null; }
    }, TICK_MS);
  }

  async webSocketMessage(ws: WebSocket, msg: ArrayBuffer | string) {
    this.wsMsgs++;
    const id = this.conns.get(ws);
    if (id && this.core) this.core.onMessage(id, msg);
  }
  async webSocketClose(ws: WebSocket) { this.drop(ws); }
  async webSocketError(ws: WebSocket) { this.drop(ws); }
  private drop(ws: WebSocket) {
    const id = this.conns.get(ws);
    this.conns.delete(ws);
    if (id && this.core) { this.core.leave(id); this.persist.setMeta('lastActiveAt', String(Date.now())); this.reportPresence(); void this.scheduleChatPurge(); }
  }

  /** Every minute: incoming WebSocket messages go to the lobby's usage counter (÷ 20 there). */
  private reportUsage() {
    this.lastUsageReport = Date.now();
    const n = this.wsMsgs, calls = this.lobbyCalls; this.wsMsgs = 0; this.lobbyCalls = 0;
    if (!n && !calls) return;
    const lobby = this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby')) as any;
    this.ctx.waitUntil(Promise.resolve(lobby.recordWs(n, calls)).catch(() => {}));
  }

  /** Chat lines are deleted 7 days after they were written, by alarm (design §7.2). */
  private async scheduleChatPurge() {
    const oldest = purgeChatLog(this.persist, Date.now());
    if (oldest != null && (await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(oldest + CHAT_KEEP_MS + 1000);
  }
  async alarm() {
    const oldest = purgeChatLog(this.persist, Date.now());
    if (this.core) this.systems?.chat.purge();
    if (oldest != null) await this.ctx.storage.setAlarm(oldest + CHAT_KEEP_MS + 1000);
  }

  private reportPresence() {
    const id = this.persist.meta('id');
    if (!id || !this.core) return;
    const lobby = this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby')) as any;
    this.lobbyCalls++;
    this.ctx.waitUntil(Promise.resolve(lobby.presence(id, this.core.onlineCount)).catch(() => {}));
  }
}
