export interface LocalDb {
  saveSub(world: string, cx: number, cy: number, cz: number, data: Uint8Array): Promise<void>;
  loadSub(world: string, cx: number, cy: number, cz: number): Promise<Uint8Array | null>;
  saveMeta(world: string, meta: Record<string, unknown>): Promise<void>;
  loadMeta(world: string): Promise<Record<string, unknown> | null>;
  listWorlds(): Promise<{ id: string; meta: Record<string, unknown> }[]>;
}

const req2p = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Opens the single-player save DB. Returns null (never throws) when storage is unavailable (managed/guest Chromebooks). */
export async function openLocalDb(...args: [IDBFactory?]): Promise<LocalDb | null> {
  const factory = args.length ? args[0] : (globalThis as any).indexedDB;
  if (!factory) return null;
  let db: IDBDatabase;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = factory.open('cube-frontier', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('subs'); r.result.createObjectStore('meta'); };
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
  };
}
