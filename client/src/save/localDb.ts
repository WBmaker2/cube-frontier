export interface LocalDb {
  saveSub(world: string, cx: number, cy: number, cz: number, data: Uint8Array): Promise<void>;
  loadSub(world: string, cx: number, cy: number, cz: number): Promise<Uint8Array | null>;
  saveMeta(world: string, meta: Record<string, unknown>): Promise<void>;
  loadMeta(world: string): Promise<Record<string, unknown> | null>;
  listWorlds(): Promise<{ id: string; meta: Record<string, unknown> }[]>;
  /** Keys of the old full-sub saves of one world ("cx,cy,cz"), for moving it to the new format. */
  listSubKeys(world: string): Promise<string[]>;
  /** Single-player worlds in the current format (one record each: details + a world backup). */
  saveWorld(rec: LocalWorldRecord): Promise<void>;
  loadWorld(id: string): Promise<LocalWorldRecord | null>;
  listLocalWorlds(): Promise<LocalWorldRecord[]>;
  deleteWorld(id: string): Promise<void>;
}

import type { WorldBackup } from '../../../server/src/world/backup';
export type LocalWorldRecord = {
  id: string; name: string; mode: 'survival' | 'creative'; template: 'natural' | 'flat';
  createdAt: number; lastPlayed: number; backup: WorldBackup;
};

const req2p = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Opens the single-player save DB. Returns null (never throws) when storage is unavailable (managed/guest Chromebooks). */
export async function openLocalDb(...args: [IDBFactory?]): Promise<LocalDb | null> {
  const factory = args.length ? args[0] : (globalThis as any).indexedDB;
  if (!factory) return null;
  let db: IDBDatabase;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = factory.open('cube-frontier', 2);
      r.onupgradeneeded = () => {
        const names = r.result.objectStoreNames;
        for (const n of ['subs', 'meta', 'worlds']) if (!names.contains(n)) r.result.createObjectStore(n);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('blocked'));
    });
  } catch { return null; }
  const store = (name: string, mode: IDBTransactionMode) => db.transaction(name, mode).objectStore(name);
  const k = (w: string, cx: number, cy: number, cz: number) => `${w}:${cx},${cy},${cz}`;
  return {
    async saveSub(w, cx, cy, cz, data) { await req2p(store('subs', 'readwrite').put(data, k(w, cx, cy, cz))); },
    async loadSub(w, cx, cy, cz) { const v = await req2p(store('subs', 'readonly').get(k(w, cx, cy, cz))); return v ? new Uint8Array(v as Uint8Array) : null; },
    async saveMeta(w, meta) { await req2p(store('meta', 'readwrite').put(meta, w)); },
    async loadMeta(w) { return ((await req2p(store('meta', 'readonly').get(w))) as Record<string, unknown>) ?? null; },
    async listWorlds() {
      const s = store('meta', 'readonly');
      const [keys, vals] = await Promise.all([req2p(s.getAllKeys()), req2p(s.getAll())]);
      return keys.map((id, i) => ({ id: String(id), meta: vals[i] as Record<string, unknown> }));
    },
    async listSubKeys(w) {
      const keys = await req2p(store('subs', 'readonly').getAllKeys(IDBKeyRange.bound(`${w}:`, `${w}:\uffff`)));
      return keys.map((key) => String(key).slice(w.length + 1));
    },
    async saveWorld(rec) { await req2p(store('worlds', 'readwrite').put(rec, rec.id)); },
    async loadWorld(id) { return ((await req2p(store('worlds', 'readonly').get(id))) as LocalWorldRecord) ?? null; },
    async listLocalWorlds() { return (await req2p(store('worlds', 'readonly').getAll())) as LocalWorldRecord[]; },
    async deleteWorld(id) { await req2p(store('worlds', 'readwrite').delete(id)); },
  };
}
