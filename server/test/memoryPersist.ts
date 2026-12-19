import type { WorldPersist, PlayerRecord } from '../src/world/persistence';
import type { SubDelta } from '../../shared/src/delta';
import { mergeDelta } from '../../shared/src/delta';

export class MemoryPersist implements WorldPersist {
  subs = new Map<string, SubDelta>(); queued = new Map<string, SubDelta>(); players = new Map<string, PlayerRecord>(); metaMap = new Map<string, string>(); flushes = 0;
  migrate() {}
  loadSub(cx: number, cy: number, cz: number) { return new Map(this.subs.get(`${cx},${cy},${cz}`) ?? []); }
  queue(cx: number, cy: number, cz: number, d: SubDelta) { const k = `${cx},${cy},${cz}`; this.queued.set(k, mergeDelta(this.queued.get(k) ?? new Map(), d)); }
  flush() { let n = 0; for (const [k, d] of this.queued) { this.subs.set(k, mergeDelta(this.subs.get(k) ?? new Map(), d)); n++; } this.queued.clear(); this.flushes++; return n; }
  savePlayer(p: PlayerRecord) { this.players.set(p.key, structuredClone(p)); }
  loadPlayer(key: string) { return structuredClone(this.players.get(key)) ?? null; }
  meta(k: string) { return this.metaMap.get(k) ?? null; }
  setMeta(k: string, v: string) { this.metaMap.set(k, v); }
  allSubKeys() { return [...this.subs.keys()]; }
}
