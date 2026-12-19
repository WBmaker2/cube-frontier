import type { SubDelta } from '../../../shared/src/delta';
import type { Stack } from '../../../shared/src/protocol';

export type PlayerRecord = { key: string; name: string; pos: [number, number, number]; inventory: (Stack | null)[]; stats: { hp: number; stamina: number }; lastSeen: number; journal?: string[]; placed?: number };

export interface WorldPersist {
  migrate(): void;
  loadSub(cx: number, cy: number, cz: number): SubDelta;
  queue(cx: number, cy: number, cz: number, d: SubDelta): void;
  flush(): number;
  savePlayer(p: PlayerRecord): void;
  loadPlayer(key: string): PlayerRecord | null;
  meta(key: string): string | null;
  setMeta(key: string, value: string): void;
  allSubKeys(): string[];
}

import { encodeDelta, decodeDelta, mergeDelta } from '../../../shared/src/delta';

type Sql = { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };
const toBuf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);

/** Durable Object SQLite persistence (design §7.1). Writes are batched: queue() in memory, flush() as one row per sub-chunk. */
export class SqlPersist implements WorldPersist {
  private queued = new Map<string, SubDelta>();
  constructor(private sql: Sql) {}
  migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chunk_delta (cx INTEGER, cy INTEGER, cz INTEGER, data BLOB, updated_at INTEGER, PRIMARY KEY (cx, cy, cz));
      CREATE TABLE IF NOT EXISTS player (id TEXT PRIMARY KEY, name TEXT, pos TEXT, inventory TEXT, stats TEXT, last_seen INTEGER);
      CREATE TABLE IF NOT EXISTS world_meta (key TEXT PRIMARY KEY, value TEXT);`);
  }
  private stored(cx: number, cy: number, cz: number): SubDelta {
    const rows = this.sql.exec('SELECT data FROM chunk_delta WHERE cx = ? AND cy = ? AND cz = ?', cx, cy, cz).toArray();
    if (!rows.length) return new Map();
    return decodeDelta(new Uint8Array(rows[0].data as ArrayBuffer)) ?? new Map();
  }
  loadSub(cx: number, cy: number, cz: number): SubDelta {
    const q = this.queued.get(`${cx},${cy},${cz}`);
    const s = this.stored(cx, cy, cz);
    return q ? mergeDelta(s, q) : s;
  }
  queue(cx: number, cy: number, cz: number, d: SubDelta) {
    const k = `${cx},${cy},${cz}`;
    this.queued.set(k, mergeDelta(this.queued.get(k) ?? new Map(), d));
  }
  flush(): number {
    let n = 0;
    for (const [k, d] of this.queued) {
      const [cx, cy, cz] = k.split(',').map(Number);
      const merged = mergeDelta(this.stored(cx, cy, cz), d);
      this.sql.exec('INSERT OR REPLACE INTO chunk_delta (cx, cy, cz, data, updated_at) VALUES (?, ?, ?, ?, ?)', cx, cy, cz, toBuf(encodeDelta(merged)), Date.now());
      n++;
    }
    this.queued.clear();
    return n;
  }
  savePlayer(p: PlayerRecord) {
    this.sql.exec('INSERT OR REPLACE INTO player (id, name, pos, inventory, stats, last_seen) VALUES (?, ?, ?, ?, ?, ?)',
      p.key, p.name, JSON.stringify(p.pos), JSON.stringify(p.inventory), JSON.stringify({ ...p.stats, journal: p.journal ?? [], placed: p.placed ?? 0 }), p.lastSeen);
  }
  loadPlayer(key: string): PlayerRecord | null {
    const r = this.sql.exec('SELECT * FROM player WHERE id = ?', key).toArray()[0];
    if (!r) return null;
    // Journal and placed count ride in the stats JSON, so older rows (and the table) need no migration.
    const { journal = [], placed = 0, ...stats } = JSON.parse(String(r.stats));
    return { key, name: String(r.name), pos: JSON.parse(String(r.pos)), inventory: JSON.parse(String(r.inventory)), stats, lastSeen: Number(r.last_seen), journal, placed };
  }
  meta(key: string) { const r = this.sql.exec('SELECT value FROM world_meta WHERE key = ?', key).toArray()[0]; return r ? String(r.value) : null; }
  setMeta(key: string, value: string) { this.sql.exec('INSERT OR REPLACE INTO world_meta (key, value) VALUES (?, ?)', key, value); }
  allSubKeys() { return this.sql.exec('SELECT cx, cy, cz FROM chunk_delta').toArray().map((r) => `${r.cx},${r.cy},${r.cz}`); }
  allPlayers(): PlayerRecord[] { return this.sql.exec('SELECT id FROM player').toArray().map((r) => this.loadPlayer(String(r.id))!); }

  /** Whole world as JSON-friendly data (admin backup). The chat log is left out. */
  exportBackup(): WorldBackup {
    this.flush();
    const meta: Record<string, string | null> = {};
    for (const k of BACKUP_META) meta[k] = this.meta(k);
    const deltas = this.allSubKeys().map((k) => { const [cx, cy, cz] = k.split(',').map(Number); return { k, d: [...this.loadSub(cx, cy, cz)] as [number, number][] }; });
    return { meta, deltas, players: this.allPlayers() };
  }

  /** Replaces everything with a backup. Checks the whole file first; returns false (changing nothing) if any part is malformed. */
  importBackup(b: WorldBackup): boolean {
    if (!validBackup(b)) return false;
    this.queued.clear();
    this.sql.exec('DELETE FROM chunk_delta');
    this.sql.exec('DELETE FROM player');
    this.sql.exec('DELETE FROM world_meta');
    for (const [k, v] of Object.entries(b.meta)) if (v != null && BACKUP_META.includes(k)) this.setMeta(k, String(v));
    for (const { k, d } of b.deltas) {
      if (!d.length) continue;
      const [cx, cy, cz] = k.split(',').map(Number);
      this.sql.exec('INSERT OR REPLACE INTO chunk_delta (cx, cy, cz, data, updated_at) VALUES (?, ?, ?, ?, ?)', cx, cy, cz, toBuf(encodeDelta(new Map(d))), Date.now());
    }
    for (const p of b.players) this.savePlayer(p);
    return true;
  }
}

export type WorldBackup = { meta: Record<string, string | null>; deltas: { k: string; d: [number, number][] }[]; players: PlayerRecord[] };
export const BACKUP_META = ['id', 'name', 'seed', 'owner', 'mode', 'pvp', 'createdAt', 'lastActiveAt', 'spawn', 'epoch', 'goal', 'chatOff'];
const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

function validBackup(b: WorldBackup): boolean {
  if (!b || typeof b !== 'object' || !b.meta || typeof b.meta !== 'object' || !Array.isArray(b.deltas) || !Array.isArray(b.players)) return false;
  if (!b.meta.seed && b.meta.seed !== '0') return false;
  for (const e of b.deltas) {
    if (!e || typeof e.k !== 'string' || !Array.isArray(e.d)) return false;
    const c = e.k.split(',').map(Number);
    if (c.length !== 3 || !c.every((n) => int(n, 0, 255))) return false;
    for (const pair of e.d) if (!Array.isArray(pair) || !int(pair[0], 0, 4095) || !int(pair[1], 0, 255)) return false;
  }
  for (const p of b.players) {
    if (!p || typeof p.key !== 'string' || typeof p.name !== 'string' || !Array.isArray(p.pos) || p.pos.length !== 3 || !p.pos.every(Number.isFinite)) return false;
    if (!Array.isArray(p.inventory) || !p.stats || typeof p.stats !== 'object') return false;
  }
  return true;
}
