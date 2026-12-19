import { sha256 } from '../lobby/LobbyCore';

export const SESSION_MS = 12 * 3600_000;
export const FAIL_LIMIT = 5;
export const LOCK_MS = 15 * 60_000;
const DEFAULT_ITER = 100_000; // Workers' PBKDF2 maximum
type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}

/** "pbkdf2$<iterations>$<salt b64>$<hash b64>" — store it with `wrangler secret put ADMIN_PASSWORD_HASH`. */
export async function hashPassword(password: string, opts: { iterations?: number; salt?: Uint8Array } = {}): Promise<string> {
  const iterations = opts.iterations ?? DEFAULT_ITER;
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(await derive(password, salt, iterations))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [kind, it, salt, hash] = stored.split('$');
    const iterations = Number(it);
    if (kind !== 'pbkdf2' || !(iterations > 0) || iterations > DEFAULT_ITER) return false;
    const want = unb64(hash), got = await derive(password, unb64(salt), iterations);
    if (want.length !== got.length) return false;
    let diff = 0;
    for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
    return diff === 0;
  } catch {
    return false;
  }
}

/** Admin sessions (12 h) and per-IP lockout after 5 failures (design §13.1). */
export class AdminAuth {
  constructor(private sql: Sql, private now: () => number = Date.now) {}
  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires INTEGER);
      CREATE TABLE IF NOT EXISTS admin_fails (ip TEXT PRIMARY KEY, n INTEGER, until INTEGER);`);
  }
  async login(password: string, ip: string, stored: string | undefined): Promise<{ token: string; expiresAt: number } | { error: 'NOT_CONFIGURED' | 'BAD_PASSWORD' | 'LOCKED' }> {
    if (!stored) return { error: 'NOT_CONFIGURED' };
    const now = this.now();
    const f = this.sql.exec('SELECT n, until FROM admin_fails WHERE ip = ?', ip).toArray()[0];
    const active = !!f && Number(f.until) > now;
    if (active && Number(f.n) >= FAIL_LIMIT) return { error: 'LOCKED' };
    if (!(await verifyPassword(String(password).slice(0, 200), stored))) {
      const n = active ? Number(f.n) + 1 : 1;
      const until = n >= FAIL_LIMIT ? now + LOCK_MS : active ? Number(f.until) : now + LOCK_MS;
      this.sql.exec('INSERT OR REPLACE INTO admin_fails (ip, n, until) VALUES (?, ?, ?)', ip, n, until);
      return { error: 'BAD_PASSWORD' };
    }
    this.sql.exec('DELETE FROM admin_fails WHERE ip = ?', ip);
    this.sql.exec('DELETE FROM admin_sessions WHERE expires < ?', now);
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const expiresAt = now + SESSION_MS;
    this.sql.exec('INSERT INTO admin_sessions (token_hash, expires) VALUES (?, ?)', await sha256(token), expiresAt);
    return { token, expiresAt };
  }
  async check(token: string): Promise<boolean> {
    if (!token || token.length > 128) return false;
    const r = this.sql.exec('SELECT expires FROM admin_sessions WHERE token_hash = ?', await sha256(token)).toArray()[0];
    return !!r && Number(r.expires) > this.now();
  }
  async logout(token: string) {
    this.sql.exec('DELETE FROM admin_sessions WHERE token_hash = ?', await sha256(token));
  }
}
