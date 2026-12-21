import { BANNED_DEFAULTS_REV, BANNED_WORDS_MAX, checkNickname, containsBanned, DEFAULT_BANNED } from '../../../shared/src/chatFilter';
import { WORDS } from './words';

type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };
export type Player = { id: string; nickname: string; banned: boolean; mutedUntil: number };
export type WorldRow = { worldId: string; name: string; online: number; mine: boolean; inviteCode?: string; lastActiveAt: number; archived: boolean; locked: boolean };

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULTS: Record<string, string> = { maxWorlds: '100', maxPerPlayer: '3', chatEnabled: '1', maintenance: '0', bannedWords: JSON.stringify(DEFAULT_BANNED) };

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Lobby state (design §5.5, §7.3): players, worlds, memberships, invite codes, settings. */
export class LobbyCore {
  constructor(readonly sql: Sql, readonly now: () => number = Date.now, private rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))) {}

  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE, recovery_hash TEXT UNIQUE, nickname TEXT, created_at INTEGER, last_seen INTEGER, banned INTEGER DEFAULT 0, muted_until INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, name TEXT, owner TEXT, invite TEXT UNIQUE, mode TEXT, created_at INTEGER, last_active INTEGER, online INTEGER DEFAULT 0, archived INTEGER DEFAULT 0, archived_at INTEGER, locked INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS members (player TEXT, world TEXT, PRIMARY KEY (player, world));
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS world_bans (world TEXT, player TEXT, PRIMARY KEY (world, player));`);
    this.mergeDefaultBanned();
  }

  /** A list the admin already saved does not see new default words by itself: once per BANNED_DEFAULTS_REV the
   *  defaults are added to it (words the admin added stay; a default the admin removes later stays removed). */
  private mergeDefaultBanned() {
    if (Number(this.setting('bannedDefaultsRev') || 0) >= BANNED_DEFAULTS_REV) return;
    const saved = this.sql.exec('SELECT value FROM settings WHERE key = ?', 'bannedWords').toArray()[0];
    if (saved) {
      let list: string[] = [];
      try { const v = JSON.parse(String(saved.value)); if (Array.isArray(v)) list = v.map(String); } catch { /* broken list: start from the defaults */ }
      for (const w of DEFAULT_BANNED) if (!list.includes(w)) list.push(w);
      this.setSetting('bannedWords', JSON.stringify(list.slice(0, BANNED_WORDS_MAX)));
    }
    this.setSetting('bannedDefaultsRev', String(BANNED_DEFAULTS_REV));
  }

  setting(k: string): string { const r = this.sql.exec('SELECT value FROM settings WHERE key = ?', k).toArray()[0]; return r ? String(r.value) : DEFAULTS[k] ?? ''; }
  setSetting(k: string, v: string) { this.sql.exec('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', k, v); }
  bannedWords(): string[] { try { return JSON.parse(this.setting('bannedWords')); } catch { return DEFAULT_BANNED; } }

  private words(): string[] { const r = this.rand(4); return [...r].map((b) => WORDS[b % WORDS.length]); }
  private newInvite(): string {
    for (;;) {
      const code = [...this.rand(6)].map((b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
      if (!this.sql.exec('SELECT 1 FROM worlds WHERE invite = ?', code).toArray().length) return code;
    }
  }

  async createPlayer(nickname: string): Promise<{ token: string; recoveryWords: string[]; nickname: string; warning?: string } | { error: string }> {
    const nick = nickname.trim();
    const c = checkNickname(nick, this.bannedWords());
    if (!c.ok) return { error: c.reason };
    const token = hex(this.rand(16)) + hex(this.rand(16));
    let words = this.words();
    for (let i = 0; i < 5 && this.sql.exec('SELECT 1 FROM players WHERE recovery_hash = ?', await sha256(words.join(' '))).toArray().length; i++) words = this.words();
    const id = hex(this.rand(12));
    this.sql.exec('INSERT INTO players (id, token_hash, recovery_hash, nickname, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)',
      id, await sha256(token), await sha256(words.join(' ')), nick, this.now(), this.now());
    return { token, recoveryWords: words, nickname: nick, ...(c.warning ? { warning: c.warning } : {}) };
  }

  async recover(words: string[]): Promise<{ token: string; nickname: string } | { error: string }> {
    const h = await sha256(words.map((w) => w.trim()).join(' '));
    const r = this.sql.exec('SELECT id, nickname FROM players WHERE recovery_hash = ?', h).toArray()[0];
    if (!r) return { error: 'NOT_FOUND' };
    const token = hex(this.rand(16)) + hex(this.rand(16));
    this.sql.exec('UPDATE players SET token_hash = ?, last_seen = ? WHERE id = ?', await sha256(token), this.now(), r.id);
    return { token, nickname: String(r.nickname) };
  }

  async auth(token: string | null | undefined): Promise<Player | null> {
    if (!token || token.length > 128) return null;
    const r = this.sql.exec('SELECT id, nickname, banned, muted_until FROM players WHERE token_hash = ?', await sha256(token)).toArray()[0];
    if (!r) return null;
    return { id: String(r.id), nickname: String(r.nickname), banned: !!r.banned, mutedUntil: Number(r.muted_until ?? 0) };
  }

  player(id: string): Player | null {
    const r = this.sql.exec('SELECT id, nickname, banned, muted_until FROM players WHERE id = ?', id).toArray()[0];
    return r ? { id: String(r.id), nickname: String(r.nickname), banned: !!r.banned, mutedUntil: Number(r.muted_until ?? 0) } : null;
  }

  async createWorld(p: Player, name: string, mode: 'survival' | 'creative'): Promise<{ worldId: string; inviteCode: string; seed: number } | { error: string }> {
    const nm = name.trim().slice(0, 24);
    if (!nm) return { error: 'NAME' };
    if (containsBanned(nm, this.bannedWords())) return { error: 'BANNED_WORD' };
    const mine = Number(this.sql.exec('SELECT COUNT(*) AS n FROM worlds WHERE owner = ?', p.id).toArray()[0].n);
    if (mine >= Number(this.setting('maxPerPlayer'))) return { error: 'LIMIT_PER_PLAYER' };
    const total = Number(this.sql.exec('SELECT COUNT(*) AS n FROM worlds').toArray()[0].n);
    if (total >= Number(this.setting('maxWorlds'))) return { error: 'LIMIT_TOTAL' };
    const id = hex(this.rand(8));
    const invite = this.newInvite();
    const seed = new DataView(this.rand(4).buffer).getUint32(0) & 0x7fffffff;
    this.sql.exec('INSERT INTO worlds (id, name, owner, invite, mode, created_at, last_active) VALUES (?, ?, ?, ?, ?, ?, ?)', id, nm, p.id, invite, mode, this.now(), this.now());
    this.sql.exec('INSERT OR IGNORE INTO members (player, world) VALUES (?, ?)', p.id, id);
    return { worldId: id, inviteCode: invite, seed };
  }

  listWorlds(p: Player): WorldRow[] {
    return this.sql.exec(`SELECT w.* FROM worlds w JOIN members m ON m.world = w.id WHERE m.player = ? ORDER BY w.last_active DESC`, p.id).toArray().map((r) => {
      const mine = r.owner === p.id;
      return { worldId: String(r.id), name: String(r.name), online: Number(r.online), mine, ...(mine ? { inviteCode: String(r.invite) } : {}), lastActiveAt: Number(r.last_active), archived: !!r.archived, locked: !!r.locked };
    });
  }

  joinByInvite(p: Player, code: string): { worldId: string } | { error: string } {
    const r = this.sql.exec('SELECT id FROM worlds WHERE invite = ?', code.trim().toUpperCase()).toArray()[0];
    if (!r) return { error: 'BAD_INVITE' };
    if (p.banned || this.worldBanned(String(r.id), p.id)) return { error: 'BANNED' };
    this.sql.exec('INSERT OR IGNORE INTO members (player, world) VALUES (?, ?)', p.id, r.id);
    return { worldId: String(r.id) };
  }

  authorizeJoin(p: Player, worldId: string): { ok: true; isOwner: boolean } | { ok: false; code: string } {
    if (p.banned) return { ok: false, code: 'BANNED' };
    if (this.setting('maintenance') === '1') return { ok: false, code: 'MAINTENANCE' };
    const w = this.sql.exec('SELECT owner, archived, locked FROM worlds WHERE id = ?', worldId).toArray()[0];
    if (!w) return { ok: false, code: 'BAD_INVITE' };
    if (w.archived) return { ok: false, code: 'ARCHIVED' };
    if (w.locked) return { ok: false, code: 'LOCKED' };
    if (this.worldBanned(worldId, p.id)) return { ok: false, code: 'BANNED' };
    const member = this.sql.exec('SELECT 1 FROM members WHERE player = ? AND world = ?', p.id, worldId).toArray().length > 0;
    if (!member) return { ok: false, code: 'BAD_INVITE' };
    this.sql.exec('UPDATE players SET last_seen = ? WHERE id = ?', this.now(), p.id);
    return { ok: true, isOwner: w.owner === p.id };
  }

  /** Removes a world row and its memberships (used when the world object could not be started). */
  removeWorld(worldId: string) {
    this.sql.exec('DELETE FROM members WHERE world = ?', worldId);
    this.sql.exec('DELETE FROM world_bans WHERE world = ?', worldId);
    this.sql.exec('DELETE FROM worlds WHERE id = ?', worldId);
  }

  resetInvite(worldId: string): string {
    const code = this.newInvite();
    this.sql.exec('UPDATE worlds SET invite = ? WHERE id = ?', code, worldId);
    return code;
  }
  worldOwner(worldId: string): string | null { const r = this.sql.exec('SELECT owner FROM worlds WHERE id = ?', worldId).toArray()[0]; return r ? String(r.owner) : null; }

  presence(worldId: string, online: number) {
    this.sql.exec('UPDATE worlds SET online = ?, last_active = ? WHERE id = ?', online, this.now(), worldId);
  }
  isMember(worldId: string, playerId: string) { return this.sql.exec('SELECT 1 FROM members WHERE player = ? AND world = ?', playerId, worldId).toArray().length > 0; }
  worldBanned(worldId: string, playerId: string) { return this.sql.exec('SELECT 1 FROM world_bans WHERE world = ? AND player = ?', worldId, playerId).toArray().length > 0; }
  /** Owner ban: removes membership and blocks rejoining by invite. */
  banFromWorld(worldId: string, playerId: string) {
    if (this.worldOwner(worldId) === playerId) return;
    this.sql.exec('INSERT OR IGNORE INTO world_bans (world, player) VALUES (?, ?)', worldId, playerId);
    this.sql.exec('DELETE FROM members WHERE world = ? AND player = ?', worldId, playerId);
  }
  setBanned(playerId: string, banned: boolean) { this.sql.exec('UPDATE players SET banned = ? WHERE id = ?', banned ? 1 : 0, playerId); }
  setMuted(playerId: string, until: number) { this.sql.exec('UPDATE players SET muted_until = ? WHERE id = ?', until, playerId); }
}

