import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { LobbyCore } from './LobbyCore';
import { Usage, DEFAULT_USAGE_CFG, type UsageCfg } from './usage';
import { Reports } from './reports';
import { Attempts } from './attempts';
import { AdminAuth } from '../admin/auth';
import { AdminService } from '../admin/routes';

const REPORT_LIMIT = 5, REPORT_WINDOW = 3600_000, DAY_MS = 24 * 3600_000;

const RECOVER_LIMIT = 5, RECOVER_WINDOW = 15 * 60_000;
// A whole class signs up from one school IP, so the cap is per class-sized burst, not per person.
const SIGNUP_LIMIT = 60, SIGNUP_WINDOW = 3600_000;

/** Single lobby object: accounts, world list, invite codes, settings, usage, reports. */
export class LobbyDO extends DurableObject<Env> {
  core: LobbyCore;
  private recoverTries: Attempts;
  private signups: Attempts;
  usage: Usage;
  reports: Reports;
  adminSvc: AdminService;
  private reportTries = new Map<string, number[]>();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new LobbyCore(ctx.storage.sql as any);
    this.core.migrate();
    this.recoverTries = new Attempts(ctx.storage.sql as any, 'recover', RECOVER_LIMIT, RECOVER_WINDOW); this.recoverTries.migrate();
    this.signups = new Attempts(ctx.storage.sql as any, 'signup', SIGNUP_LIMIT, SIGNUP_WINDOW, Date.now, 'keep');
    this.reports = new Reports(ctx.storage.sql as any); this.reports.migrate();
    void ctx.storage.getAlarm().then((a) => { if (a == null) return ctx.storage.setAlarm(Date.now() + DAY_MS); });
    const auth = new AdminAuth(ctx.storage.sql as any); auth.migrate();
    this.usage = new Usage({ load: () => this.core.setting('usage') || null, save: (v) => this.core.setSetting('usage', v) });
    this.adminSvc = new AdminService({
      lobby: this.core, reports: this.reports, usage: this.usage, auth, usageCfg: () => this.usageCfg(), now: () => Date.now(),
      passwordHash: () => env.ADMIN_PASSWORD_HASH,
      world: (id, path, body) => env.WORLD.get(env.WORLD.idFromName(id)).fetch(new Request('https://world' + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})),
    });
    this.adminSvc.migrate();
  }

  /** At most 60 new accounts per IP per hour, so one script cannot fill the lobby or the usage quota. */
  createPlayer(nickname: string, ip = '') { return this.signups.guard(ip || 'unknown', async () => this.core.createPlayer(nickname), (r: any) => !('error' in r)); }
  /** Tries are counted in SQL before the hash await, so parallel guesses share one budget. */
  recover(words: string[], ip: string) { return this.recoverTries.guard(ip, () => this.core.recover(words), (r) => !('error' in r)); }
  async me(token: string) { const p = await this.core.auth(token); return p ? { id: p.id, nickname: p.nickname, banned: p.banned } : null; }
  async createWorld(token: string, name: string, mode: 'survival' | 'creative') { const p = await this.core.auth(token); return p ? this.core.createWorld(p, name, mode) : { error: 'BAD_TOKEN' }; }
  async listWorlds(token: string) { const p = await this.core.auth(token); return p ? this.core.listWorlds(p) : { error: 'BAD_TOKEN' }; }
  async joinByInvite(token: string, code: string) { const p = await this.core.auth(token); return p ? this.core.joinByInvite(p, code) : { error: 'BAD_TOKEN' }; }
  async authorizeWs(token: string, worldId: string) {
    const p = await this.core.auth(token);
    if (!p) return { ok: false as const, code: 'BAD_TOKEN' };
    const r = this.core.authorizeJoin(p, worldId);
    return r.ok ? { ...r, playerId: p.id, nickname: p.nickname, mutedUntil: p.mutedUntil } : r;
  }
  presence(worldId: string, online: number) { this.core.presence(worldId, online); }
  resetInvite(worldId: string) { return this.core.resetInvite(worldId); }
  discardWorld(worldId: string) { this.core.removeWorld(worldId); }
  banFromWorld(worldId: string, playerId: string) { this.core.banFromWorld(worldId, playerId); }
  async createReport(token: string, worldId: string, ctx: { targetKey: string; lines: { at: number; from: string; text: string }[] }, reason: string) {
    const p = await this.core.auth(token);
    if (!p) return { error: 'BAD_TOKEN' };
    if (!this.core.isMember(worldId, p.id)) return { error: 'NOT_MEMBER' };
    const now = Date.now(), recent = (this.reportTries.get(p.id) ?? []).filter((t) => now - t < REPORT_WINDOW);
    if (recent.length >= REPORT_LIMIT) return { error: 'RATE_LIMIT' };
    recent.push(now); this.reportTries.set(p.id, recent);
    const id = this.reports.create({ worldId, reporter: p.id, target: String(ctx.targetKey ?? ''), reason, lines: Array.isArray(ctx.lines) ? ctx.lines : [] });
    // Attached lines can be days old already: wake up when the oldest one must go.
    const due = this.reports.nextExpiry(), cur = await this.ctx.storage.getAlarm();
    if (due != null && (cur == null || due + 1000 < cur)) await this.ctx.storage.setAlarm(due + 1000);
    return { id };
  }
  /** Daily, and when a report line turns 7 days old: purge report lines, expired tries and old audit IPs; archive idle worlds. */
  async alarm() {
    this.reports.purge(); this.recoverTries.purge(); this.adminSvc.purgeOldIps(); this.adminSvc.archiveStale();
    const next = Math.min(Date.now() + DAY_MS, (this.reports.nextExpiry() ?? Infinity) + 1000);
    await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 60_000));
  }
  admin(method: string, path: string, query: string, body: unknown, token: string, ip: string) { return this.adminSvc.handle(method, path, new URLSearchParams(query), body, token, ip); }
  playerInfo(id: string) { return this.core.player(id); }
  bannedWords() { return this.core.bannedWords(); }
  chatEnabled() { return this.core.setting('chatEnabled') === '1'; }
  // usage (design §6.4)
  usageCfg(): UsageCfg {
    const num = (k: string, d: number) => { const v = Number(this.core.setting(k)); return Number.isFinite(v) && v > 0 ? v : d; };
    return { plan: this.core.setting('plan') === 'paid' ? 'paid' : 'free', dailyFree: num('dailyFree', DEFAULT_USAGE_CFG.dailyFree), monthlyPaid: num('monthlyPaid', DEFAULT_USAGE_CFG.monthlyPaid), warnPct: num('warnPct', 80), blockPct: num('blockPct', 90) };
  }
  async usageGate(): Promise<'ok' | 'warn' | 'block'> { return this.usage.status(this.usageCfg(), Date.now()); }
  async record(n: number) { this.usage.record(n, Date.now()); }
  async recordWs(messages: number, calls = 0) { this.usage.recordWorldReport(messages, calls, Date.now()); }
  usageSummary() { const now = Date.now(); return { today: this.usage.today(now), month: this.usage.month(now), status: this.usage.status(this.usageCfg(), now), cfg: this.usageCfg() }; }
}
