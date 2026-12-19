type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };

/**
 * Per-key try counter kept in SQL. A try is counted synchronously *before* the guarded work awaits,
 * so parallel requests interleaving at that await cannot all pass the check (design §13.1).
 */
export class Attempts {
  constructor(private sql: Sql, private scope: string, private limit: number, private windowMs: number, private now: () => number = Date.now, private onSuccess: 'refund' | 'clear' | 'keep' = 'refund') {}

  migrate() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (scope TEXT, key TEXT, n INTEGER, until INTEGER, PRIMARY KEY (scope, key))');
  }

  /** Counts one try. Returns false (and counts nothing) when the key is locked. */
  reserve(key: string): boolean {
    const now = this.now();
    const r = this.sql.exec('SELECT n, until FROM attempts WHERE scope = ? AND key = ?', this.scope, key).toArray()[0];
    const active = !!r && Number(r.until) > now;
    if (active && Number(r.n) >= this.limit) return false;
    const n = active ? Number(r.n) + 1 : 1;
    const until = n >= this.limit || !active ? now + this.windowMs : Number(r.until);
    this.sql.exec('INSERT OR REPLACE INTO attempts (scope, key, n, until) VALUES (?, ?, ?, ?)', this.scope, key, n, until);
    return true;
  }

  succeeded(key: string) {
    if (this.onSuccess === 'keep') return;
    if (this.onSuccess === 'clear') { this.sql.exec('DELETE FROM attempts WHERE scope = ? AND key = ?', this.scope, key); return; }
    this.sql.exec('UPDATE attempts SET n = MAX(n - 1, 0) WHERE scope = ? AND key = ?', this.scope, key);
  }

  async guard<T>(key: string, run: () => Promise<T>, ok: (r: T) => boolean): Promise<T | { error: 'RATE_LIMIT' }> {
    if (!this.reserve(key)) return { error: 'RATE_LIMIT' };
    const r = await run();
    if (ok(r)) this.succeeded(key);
    return r;
  }

  /** Drops expired rows (they hold IP addresses). */
  purge() { this.sql.exec('DELETE FROM attempts WHERE until < ?', this.now()); }
}
