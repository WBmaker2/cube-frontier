export const REPORT_LINES = 50;
export const REPORT_LINES_KEEP_MS = 7 * 24 * 3600_000;
export type ReportLine = { at: number; from: string; text: string };
export type ReportStatus = 'open' | 'done' | 'dismissed';
export interface Report { id: number; createdAt: number; worldId: string; reporter: string; target: string; reason: string; lines: ReportLine[]; status: ReportStatus }
type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };

/** Reports with the last 50 chat lines attached (design §7.2). Lines are deleted after 7 days; the report row stays. */
export class Reports {
  constructor(private sql: Sql, private now: () => number = Date.now) {}
  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER, world TEXT, reporter TEXT, target TEXT, reason TEXT, lines TEXT, status TEXT DEFAULT 'open')`);
  }
  create(r: { worldId: string; reporter: string; target: string; reason: string; lines: ReportLine[] }): number {
    const lines = r.lines.slice(-REPORT_LINES).map((l) => ({ at: l.at, from: String(l.from).slice(0, 24), text: String(l.text).slice(0, 200) }));
    this.sql.exec('INSERT INTO reports (created_at, world, reporter, target, reason, lines, status) VALUES (?, ?, ?, ?, ?, ?, ?)', this.now(), r.worldId, r.reporter, r.target, r.reason.slice(0, 200), JSON.stringify(lines), 'open');
    return Number(this.sql.exec('SELECT last_insert_rowid() AS id').toArray()[0].id);
  }
  private row(x: Record<string, unknown>): Report {
    return { id: Number(x.id), createdAt: Number(x.created_at), worldId: String(x.world), reporter: String(x.reporter), target: String(x.target), reason: String(x.reason ?? ''), lines: JSON.parse(String(x.lines || '[]')), status: String(x.status) as ReportStatus };
  }
  get(id: number): Report | null { const r = this.sql.exec('SELECT * FROM reports WHERE id = ?', id).toArray()[0]; return r ? this.row(r) : null; }
  list(status?: ReportStatus, limit = 100): Report[] {
    const rows = status ? this.sql.exec('SELECT * FROM reports WHERE status = ? ORDER BY id DESC LIMIT ?', status, limit) : this.sql.exec('SELECT * FROM reports ORDER BY id DESC LIMIT ?', limit);
    return rows.toArray().map((r) => this.row(r));
  }
  setStatus(id: number, status: ReportStatus) { this.sql.exec('UPDATE reports SET status = ? WHERE id = ?', status, id); }
  /** Deletes each attached line 7 days after it was said (design §7.2). Returns how many reports changed. */
  purge(): number {
    const cut = this.now() - REPORT_LINES_KEEP_MS;
    let n = 0;
    for (const r of this.sql.exec("SELECT id, lines FROM reports WHERE lines != '[]'").toArray()) {
      const lines = JSON.parse(String(r.lines || '[]')) as ReportLine[];
      const kept = lines.filter((l) => l.at > cut);
      if (kept.length !== lines.length) { this.sql.exec('UPDATE reports SET lines = ? WHERE id = ?', JSON.stringify(kept), r.id); n++; }
    }
    return n;
  }
  /** When the oldest attached line turns 7 days old, or null when there are none. */
  nextExpiry(): number | null {
    let min = Infinity;
    for (const r of this.sql.exec("SELECT lines FROM reports WHERE lines != '[]'").toArray()) for (const l of JSON.parse(String(r.lines)) as ReportLine[]) min = Math.min(min, l.at);
    return min === Infinity ? null : min + REPORT_LINES_KEEP_MS;
  }
}
