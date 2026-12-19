import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { LobbyCore } from './LobbyCore';
import { Usage, DEFAULT_USAGE_CFG, type UsageCfg } from './usage';

const RECOVER_LIMIT = 5, RECOVER_WINDOW = 15 * 60_000;

/** Single lobby object: accounts, world list, invite codes, settings, usage, reports. */
export class LobbyDO extends DurableObject<Env> {
  core: LobbyCore;
  private recoverTries = new Map<string, { n: number; until: number }>();
  usage: Usage;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new LobbyCore(ctx.storage.sql as any);
    this.core.migrate();
    this.usage = new Usage({ load: () => this.core.setting('usage') || null, save: (v) => this.core.setSetting('usage', v) });
  }

  createPlayer(nickname: string) { return this.core.createPlayer(nickname); }
  async recover(words: string[], ip: string) {
    const now = Date.now(), t = this.recoverTries.get(ip);
    if (t && t.until > now && t.n >= RECOVER_LIMIT) return { error: 'RATE_LIMIT' };
    const r = await this.core.recover(words);
    if ('error' in r) this.recoverTries.set(ip, { n: (t && t.until > now ? t.n : 0) + 1, until: t && t.until > now ? t.until : now + RECOVER_WINDOW });
    return r;
  }
  async me(token: string) { const p = await this.core.auth(token); return p ? { id: p.id, nickname: p.nickname, banned: p.banned } : null; }
  async createWorld(token: string, name: string, mode: 'survival' | 'creative') { const p = await this.core.auth(token); return p ? this.core.createWorld(p, name, mode) : { error: 'BAD_TOKEN' }; }
  async listWorlds(token: string) { const p = await this.core.auth(token); return p ? this.core.listWorlds(p) : { error: 'BAD_TOKEN' }; }
  async joinByInvite(token: string, code: string) { const p = await this.core.auth(token); return p ? this.core.joinByInvite(p, code) : { error: 'BAD_TOKEN' }; }
  async authorizeWs(token: string, worldId: string) {
    const p = await this.core.auth(token);
    if (!p) return { ok: false as const, code: 'BAD_TOKEN' };
    const r = this.core.authorizeJoin(p, worldId);
    return r.ok ? { ...r, playerId: p.id, nickname: p.nickname } : r;
  }
  presence(worldId: string, online: number) { this.core.presence(worldId, online); }
  resetInvite(worldId: string) { return this.core.resetInvite(worldId); }
  playerInfo(id: string) { return this.core.player(id); }
  bannedWords() { return this.core.bannedWords(); }
  chatEnabled() { return this.core.setting('chatEnabled') === '1'; }
  // usage (design §6.4)
  usageCfg(): UsageCfg {
    const num = (k: string, d: number) => { const v = Number(this.core.setting(k)); return Number.isFinite(v) && v > 0 ? v : d; };
    return { plan: this.core.setting('plan') === 'paid' ? 'paid' : 'free', dailyFree: num('dailyFree', DEFAULT_USAGE_CFG.dailyFree), monthlyPaid: num('monthlyPaid', DEFAULT_USAGE_CFG.monthlyPaid), warnPct: num('warnPct', 80), blockPct: num('blockPct', 90) };
  }
  async usageGate(): Promise<'ok' | 'warn' | 'block'> { this.usage.record(1, Date.now()); return this.usage.status(this.usageCfg(), Date.now()); }
  async record(n: number) { this.usage.record(n, Date.now()); }
  async recordWs(messages: number) { this.usage.recordWsMessages(messages, Date.now()); }
  usageSummary() { const now = Date.now(); return { today: this.usage.today(now), month: this.usage.month(now), status: this.usage.status(this.usageCfg(), now), cfg: this.usageCfg() }; }
}
