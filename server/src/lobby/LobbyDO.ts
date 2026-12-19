import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { LobbyCore } from './LobbyCore';

const RECOVER_LIMIT = 5, RECOVER_WINDOW = 15 * 60_000;

/** Single lobby object: accounts, world list, invite codes, settings, usage, reports. */
export class LobbyDO extends DurableObject<Env> {
  core: LobbyCore;
  private recoverTries = new Map<string, { n: number; until: number }>();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new LobbyCore(ctx.storage.sql as any);
    this.core.migrate();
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
  // usage (Task 16)
  async usageGate(): Promise<'ok' | 'warn' | 'block'> { return 'ok'; }
  async record(_n: number) {}
}
