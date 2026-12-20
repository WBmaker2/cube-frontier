import type { WorldPersist, PlayerRecord } from '../../../server/src/world/persistence';
import { BACKUP_META, validBackup, type WorldBackup } from '../../../server/src/world/backup';
import { mergeDelta, type SubDelta } from '@shared/delta';

/**
 * Single-player world storage: everything lives in memory (worlds made by one child stay small) and the whole
 * world is handed to `save` as a backup object after every flush. Same shape as the server's backup file.
 */
export class LocalPersist implements WorldPersist {
  subs = new Map<string, SubDelta>();
  private queued = new Map<string, SubDelta>();
  players = new Map<string, PlayerRecord>();
  metaMap = new Map<string, string>();
  constructor(private save: (b: WorldBackup) => void = () => {}) {}

  static fromBackup(b: WorldBackup, save?: (b: WorldBackup) => void): LocalPersist | null {
    if (!validBackup(b)) return null;
    const p = new LocalPersist(save);
    for (const [k, v] of Object.entries(b.meta)) if (v != null) p.metaMap.set(k, String(v));
    for (const { k, d } of b.deltas) if (d.length) p.subs.set(k, new Map(d));
    for (const r of b.players) p.players.set(r.key, structuredClone(r));
    return p;
  }

  toBackup(): WorldBackup {
    const meta: Record<string, string | null> = {};
    for (const [k, v] of this.metaMap) if (BACKUP_META.includes(k)) meta[k] = v;
    const all = new Map(this.subs);
    for (const [k, d] of this.queued) all.set(k, mergeDelta(all.get(k) ?? new Map(), d));
    return { meta, deltas: [...all].map(([k, d]) => ({ k, d: [...d] as [number, number][] })), players: [...this.players.values()].map((r) => structuredClone(r)) };
  }

  migrate() {}
  loadSub(cx: number, cy: number, cz: number): SubDelta {
    const k = `${cx},${cy},${cz}`;
    const s = new Map(this.subs.get(k) ?? []);
    const q = this.queued.get(k);
    return q ? mergeDelta(s, q) : s;
  }
  queue(cx: number, cy: number, cz: number, d: SubDelta) { const k = `${cx},${cy},${cz}`; this.queued.set(k, mergeDelta(this.queued.get(k) ?? new Map(), d)); }
  flush(): number {
    let n = 0;
    for (const [k, d] of this.queued) { this.subs.set(k, mergeDelta(this.subs.get(k) ?? new Map(), d)); n++; }
    this.queued.clear();
    this.save(this.toBackup());
    return n;
  }
  savePlayer(p: PlayerRecord) { this.players.set(p.key, structuredClone(p)); }
  loadPlayer(key: string) { const r = this.players.get(key); return r ? structuredClone(r) : null; }
  meta(k: string) { return this.metaMap.get(k) ?? null; }
  setMeta(k: string, v: string) { this.metaMap.set(k, v); }
  allSubKeys() { return [...new Set([...this.subs.keys(), ...this.queued.keys()])]; }
}
