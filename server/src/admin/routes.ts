import type { Env } from '../env';
import { json } from '../http';
import type { LobbyCore } from '../lobby/LobbyCore';
import type { Reports } from '../lobby/reports';
import type { Usage, UsageCfg } from '../lobby/usage';
import { BANNED_WORDS_MAX, checkNickname } from '../../../shared/src/chatFilter';
import type { AdminAuth } from './auth';

export const CANDIDATE_DAYS = 60;
export const ARCHIVE_DAYS = 90;
const DAY = 24 * 3600_000;
export const IP_KEEP_DAYS = 30;
const MAX_ADMIN_BODY = 32 * 1024;
/** A world backup can be large; only the restore route accepts this much. */
export const MAX_RESTORE_BODY = 16 * 1024 * 1024;
const NOTICE_MAX = 100;
type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };
type Out = { status: number; body: unknown };

export interface AdminDeps {
  lobby: LobbyCore; reports: Reports; usage: Usage; auth: AdminAuth;
  usageCfg: () => UsageCfg;
  now: () => number;
  passwordHash: () => string | undefined;
  /** Sends a request to a world Durable Object. */
  world: (worldId: string, path: string, body?: unknown) => Promise<Response>;
}

const ok = (body: unknown = { ok: true }): Out => ({ status: 200, body });
const err = (status: number, error: string): Out => ({ status, body: { error } });
const SETTING_KEYS = ['maxPerPlayer', 'maxWorlds', 'chatEnabled', 'maintenance', 'plan', 'dailyFree', 'monthlyPaid', 'warnPct', 'blockPct', 'bannedWords', 'candidateDays', 'archiveDays'] as const;
const BOOL_KEYS = new Set(['chatEnabled', 'maintenance']);

/** Admin API (design §13). Runs inside the lobby Durable Object; every change is written to the audit table. */
export class AdminService {
  private sql: Sql;
  constructor(private d: AdminDeps) { this.sql = d.lobby.sql as Sql; }
  migrate() { this.sql.exec('CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, action TEXT, target TEXT, ip TEXT)'); }
  audit(action: string, target: string, ip: string) { this.sql.exec('INSERT INTO audit (at, action, target, ip) VALUES (?, ?, ?, ?)', this.d.now(), action, target.slice(0, 120), ip.slice(0, 64)); }

  /** Audit rows keep their action but lose the IP address after 30 days (minimal personal data). */
  purgeOldIps() { this.sql.exec("UPDATE audit SET ip = '' WHERE at < ? AND ip != ''", this.d.now() - IP_KEEP_DAYS * DAY); }

  private days(key: 'candidateDays' | 'archiveDays', d: number) { const v = Number(this.d.lobby.setting(key)); return v > 0 ? v : d; }

  /** Alarm job: worlds idle for 90 days (setting) become archived. Never deletes anything. */
  archiveStale(): number {
    const cut = this.d.now() - this.days('archiveDays', ARCHIVE_DAYS) * DAY;
    const rows = this.sql.exec('SELECT id FROM worlds WHERE archived = 0 AND online = 0 AND last_active < ?', cut).toArray();
    for (const r of rows) { this.sql.exec('UPDATE worlds SET archived = 1, archived_at = ? WHERE id = ?', this.d.now(), r.id); this.audit('world.auto-archive', String(r.id), 'alarm'); }
    return rows.length;
  }

  private worldRows(q = '', sort = 'lastActive') {
    const order = sort === 'name' ? 'w.name ASC' : sort === 'online' ? 'w.online DESC' : sort === 'created' ? 'w.created_at DESC' : 'w.last_active DESC';
    const cand = this.d.now() - this.days('candidateDays', CANDIDATE_DAYS) * DAY;
    const like = `%${q.replace(/[%_]/g, '')}%`;
    return this.sql.exec(`SELECT w.*, p.nickname AS owner_name, (SELECT COUNT(*) FROM members m WHERE m.world = w.id) AS members
      FROM worlds w LEFT JOIN players p ON p.id = w.owner WHERE w.name LIKE ? OR p.nickname LIKE ? OR w.id = ? ORDER BY ${order} LIMIT 500`, like, like, q).toArray()
      .map((r) => ({ id: String(r.id), name: String(r.name), owner: String(r.owner_name ?? ''), online: Number(r.online), members: Number(r.members), mode: String(r.mode),
        createdAt: Number(r.created_at), lastActiveAt: Number(r.last_active), archived: !!r.archived, archivedAt: Number(r.archived_at ?? 0) || null, locked: !!r.locked,
        inviteCode: String(r.invite), candidate: !r.archived && Number(r.last_active) < cand }));
  }

  private settings() {
    const out: Record<string, unknown> = {};
    for (const k of SETTING_KEYS) {
      const v = this.d.lobby.setting(k);
      out[k] = BOOL_KEYS.has(k) ? v === '1' : k === 'bannedWords' ? this.d.lobby.bannedWords() : k === 'plan' ? (v || 'free') : v === '' ? null : Number(v);
    }
    const cfg = this.d.usageCfg();
    out.candidateDays ??= CANDIDATE_DAYS; out.archiveDays ??= ARCHIVE_DAYS;
    out.dailyFree ??= cfg.dailyFree; out.monthlyPaid ??= cfg.monthlyPaid; out.warnPct ??= cfg.warnPct; out.blockPct ??= cfg.blockPct;
    return out;
  }

  async handle(method: string, path: string, query: URLSearchParams, body: any, token: string, ip: string): Promise<Out> {
    const { lobby, reports, usage } = this.d;
    if (path === '/admin/login' && method === 'POST') {
      const r = await this.d.auth.login(String(body?.password ?? ''), ip, this.d.passwordHash());
      if ('error' in r) { if (r.error === 'BAD_PASSWORD') this.audit('login.fail', '', ip); return err(r.error === 'LOCKED' ? 429 : r.error === 'NOT_CONFIGURED' ? 503 : 401, r.error); }
      this.audit('login', '', ip);
      return ok(r);
    }
    if (!(await this.d.auth.check(token))) return err(401, 'BAD_TOKEN');
    if (path === '/admin/logout' && method === 'POST') { await this.d.auth.logout(token); return ok(); }

    if (path === '/admin/dashboard' && method === 'GET') {
      const now = this.d.now(), cfg = this.d.usageCfg();
      const worlds = this.worldRows();
      return ok({
        online: worlds.reduce((n, w) => n + w.online, 0), openWorlds: worlds.filter((w) => w.online > 0).length, totalWorlds: worlds.length,
        players: Number(this.sql.exec('SELECT COUNT(*) AS n FROM players').toArray()[0].n), archived: worlds.filter((w) => w.archived).length,
        openReports: reports.list('open').length,
        cleanupCandidates: worlds.filter((w) => w.candidate).map((w) => ({ id: w.id, name: w.name, lastActiveAt: w.lastActiveAt })),
        usage: { today: usage.today(now), month: usage.month(now), status: usage.status(cfg, now), plan: cfg.plan, dailyLimit: cfg.dailyFree, monthlyLimit: cfg.monthlyPaid,
          todayPct: Math.round((usage.today(now) / cfg.dailyFree) * 100), monthPct: Math.round((usage.month(now) / cfg.monthlyPaid) * 100) },
        maintenance: lobby.setting('maintenance') === '1', chatEnabled: lobby.setting('chatEnabled') === '1',
      });
    }
    if (path === '/admin/worlds' && method === 'GET') return ok({ worlds: this.worldRows(query.get('q') ?? '', query.get('sort') ?? 'lastActive') });
    if (path === '/admin/worlds/archive-old' && method === 'POST') { const n = this.archiveStale(); this.audit('world.archive-old', String(n), ip); return ok({ archived: n }); }

    const wm = path.match(/^\/admin\/worlds\/([a-f0-9]{16})(?:\/([a-z-]+))?$/);
    if (wm) {
      const [, id, op] = wm;
      const w = this.sql.exec('SELECT name FROM worlds WHERE id = ?', id).toArray()[0];
      if (!w) return err(404, 'NOT_FOUND');
      if (method === 'DELETE' && !op) {
        if (String(body?.confirmName ?? '') !== String(w.name)) return err(400, 'CONFIRM_NAME');
        await this.d.world(id, '/control', { action: 'wipe' });
        this.sql.exec('DELETE FROM members WHERE world = ?', id);
        this.sql.exec('DELETE FROM world_bans WHERE world = ?', id);
        this.sql.exec('DELETE FROM worlds WHERE id = ?', id);
        this.audit('world.delete', `${id} ${w.name}`, ip);
        return ok();
      }
      if (method === 'GET' && op === 'backup') { this.audit('world.backup', id, ip); return ok(await (await this.d.world(id, '/backup')).json()); }
      if (method === 'GET' && op === 'players') { this.audit('world.players', id, ip); return ok(await (await this.d.world(id, '/players')).json()); }
      if (method === 'POST' && op === 'announce') {
        const text = [...String(body?.text ?? '').trim()].slice(0, NOTICE_MAX).join('');
        if (!text) return err(400, 'EMPTY');
        await this.d.world(id, '/control', { action: 'notice', arg: text });
        this.audit('world.announce', `${id} ${text}`, ip);
        return ok();
      }
      if (method === 'POST' && op === 'restore') {
        const b = body?.backup;
        if (!b || typeof b !== 'object' || !b.meta || !Array.isArray(b.deltas) || !Array.isArray(b.players)) return err(400, 'BAD_BACKUP');
        if (b.meta.id !== id) return err(400, 'WRONG_WORLD');
        const r = await this.d.world(id, '/restore', b);
        if (!r.ok) return err(400, 'BAD_BACKUP');
        this.audit('world.restore', id, ip);
        return ok();
      }
      if (method === 'POST') {
        switch (op) {
          case 'lock': this.sql.exec('UPDATE worlds SET locked = 1 WHERE id = ?', id); await this.d.world(id, '/control', { action: 'kickAll', arg: 'LOCKED' }); break;
          case 'unlock': this.sql.exec('UPDATE worlds SET locked = 0 WHERE id = ?', id); break;
          case 'archive': this.sql.exec('UPDATE worlds SET archived = 1, archived_at = ? WHERE id = ?', this.d.now(), id); await this.d.world(id, '/control', { action: 'kickAll', arg: 'ARCHIVED' }); break;
          case 'unarchive': this.sql.exec('UPDATE worlds SET archived = 0, archived_at = NULL, last_active = ? WHERE id = ?', this.d.now(), id); break;
          case 'reset-invite': { const code = lobby.resetInvite(id); this.audit('world.reset-invite', id, ip); return ok({ inviteCode: code }); }
          default: return err(404, 'NOT_FOUND');
        }
        this.audit(`world.${op}`, id, ip);
        return ok();
      }
    }

    if (path === '/admin/reports' && method === 'GET') {
      const st = query.get('status');
      const list = reports.list(st === 'open' || st === 'done' || st === 'dismissed' ? st : undefined);
      const name = (id: string) => lobby.player(id)?.nickname ?? '(알 수 없음)';
      const wname = (id: string) => String(this.sql.exec('SELECT name FROM worlds WHERE id = ?', id).toArray()[0]?.name ?? '(삭제됨)');
      return ok({ reports: list.map((r) => ({ ...r, reporterName: name(r.reporter), targetName: name(r.target), worldName: wname(r.worldId) })) });
    }
    const rm = path.match(/^\/admin\/reports\/(\d+)$/);
    if (rm && method === 'POST') {
      const r = reports.get(Number(rm[1]));
      if (!r) return err(404, 'NOT_FOUND');
      const action = String(body?.action ?? '');
      if (action === 'mute') {
        const minutes = Math.min(7 * 24 * 60, Math.max(1, Number(body?.minutes) || 30));
        const until = this.d.now() + minutes * 60_000;
        lobby.setMuted(r.target, until);
        await this.d.world(r.worldId, '/control', { action: 'mute', arg: JSON.stringify({ key: r.target, until }) }).catch(() => null);
      } else if (action === 'ban') {
        lobby.setBanned(r.target, true);
        await this.kickEverywhere(r.target);
      } else if (action === 'warn') {
        await this.d.world(r.worldId, '/control', { action: 'warn', arg: r.target }).catch(() => null);
      } else if (action !== 'dismiss') return err(400, 'BAD_ACTION');
      reports.setStatus(r.id, action === 'dismiss' ? 'dismissed' : 'done');
      this.audit(`report.${action}`, `${r.id} ${r.target}`, ip);
      return ok();
    }

    if (path === '/admin/players' && method === 'GET') {
      const q = (query.get('q') ?? '').trim();
      const like = `%${q.replace(/[%_]/g, '')}%`;
      const rows = this.sql.exec('SELECT id, nickname, banned, muted_until, created_at, last_seen FROM players WHERE nickname LIKE ? OR id = ? ORDER BY last_seen DESC LIMIT 200', like, q).toArray();
      return ok({ players: rows.map((r) => ({ id: String(r.id), nickname: String(r.nickname), banned: !!r.banned, mutedUntil: Number(r.muted_until ?? 0), createdAt: Number(r.created_at), lastSeen: Number(r.last_seen ?? 0) })) });
    }
    if (path === '/admin/players' && method === 'POST') {
      const id = String(body?.id ?? ''), action = String(body?.action ?? '');
      if (!lobby.player(id)) return err(404, 'NOT_FOUND');
      if (action === 'ban' || action === 'unban') { lobby.setBanned(id, action === 'ban'); if (action === 'ban') await this.kickEverywhere(id); }
      else if (action === 'unmute') lobby.setMuted(id, 0);
      else if (action === 'kick') await this.kickEverywhere(id);
      else if (action === 'rename') {
        const nick = String(body?.nickname ?? '').trim();
        const c = checkNickname(nick, lobby.bannedWords());
        if (!c.ok) return err(400, c.reason);
        this.sql.exec('UPDATE players SET nickname = ? WHERE id = ?', nick, id);
      } else return err(400, 'BAD_ACTION');
      this.audit(`player.${action}`, id, ip);
      return ok();
    }

    if (path === '/admin/settings' && method === 'GET') return ok(this.settings());
    if (path === '/admin/settings' && method === 'PUT') {
      for (const k of SETTING_KEYS) {
        if (!(k in (body ?? {}))) continue;
        const v = body[k];
        if (BOOL_KEYS.has(k)) lobby.setSetting(k, v ? '1' : '0');
        else if (k === 'plan') lobby.setSetting(k, v === 'paid' ? 'paid' : 'free');
        else if (k === 'bannedWords') {
          if (!Array.isArray(v)) return err(400, 'BAD_SETTING');
          lobby.setSetting(k, JSON.stringify(v.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, BANNED_WORDS_MAX)));
        } else {
          const n = Number(v);
          if (!Number.isFinite(n) || n <= 0) return err(400, 'BAD_SETTING');
          lobby.setSetting(k, String(Math.round(n)));
        }
      }
      this.audit('settings', Object.keys(body ?? {}).join(','), ip);
      return ok(this.settings());
    }
    if (path === '/admin/audit' && method === 'GET') {
      return ok({ entries: this.sql.exec('SELECT at, action, target, ip FROM audit ORDER BY id DESC LIMIT 300').toArray() });
    }
    return err(404, 'NOT_FOUND');
  }

  private async kickEverywhere(playerId: string) {
    const live = this.sql.exec('SELECT id FROM worlds WHERE online > 0').toArray();
    await Promise.all(live.map((w) => this.d.world(String(w.id), '/control', { action: 'kickPlayer', arg: playerId }).catch(() => null)));
  }
}

/** Worker route: /admin/* → lobby Durable Object's admin() method. */
export async function adminRoute(req: Request, env: Env, url: URL, cors: Headers): Promise<Response | null> {
  if (!url.pathname.startsWith('/admin/')) return null;
  if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json({ error: 'FORBIDDEN' }, 403, cors);
  let body: unknown = null;
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
    const text = await req.text();
    const limit = /^\/admin\/worlds\/[a-f0-9]{16}\/restore$/.test(url.pathname) ? MAX_RESTORE_BODY : MAX_ADMIN_BODY;
    if (text.length > limit) return json({ error: 'TOO_LARGE' }, 413, cors);
    try { body = text ? JSON.parse(text) : {}; } catch { return json({ error: 'BAD_JSON' }, 400, cors); }
  }
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const ip = req.headers.get('CF-Connecting-IP') ?? '';
  const lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby')) as unknown as { admin(m: string, p: string, q: string, b: unknown, t: string, ip: string): Promise<Out> };
  const r = await lobby.admin(req.method, url.pathname, url.search, body, token, ip);
  const h = new Headers(cors); h.set('Cache-Control', 'no-store');
  return json(r.body, r.status, h);
}
