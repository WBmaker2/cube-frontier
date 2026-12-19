import { DatabaseSync } from 'node:sqlite';
/** Minimal stand-in for Cloudflare's SqlStorage (ctx.storage.sql) backed by node:sqlite. */
export function sqlShim(db = new DatabaseSync(':memory:')) {
  return {
    db,
    exec(query: string, ...bindings: unknown[]) {
      const trimmed = query.trim();
      if (!bindings.length && /;\s*\S/.test(trimmed)) { db.exec(trimmed); return cursor([]); }
      const st = db.prepare(trimmed);
      const conv = bindings.map((b) => (b instanceof ArrayBuffer ? new Uint8Array(b) : b)) as any[];
      const isRead = /^\s*(select|with|pragma)/i.test(trimmed) || /returning/i.test(trimmed);
      if (isRead) return cursor(st.all(...conv).map((r: any) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v]))));
      const info = st.run(...conv);
      const c = cursor([]); (c as any).rowsWritten = Number(info.changes); return c;
    },
  };
}
function cursor(rows: Record<string, unknown>[]) {
  return { toArray: () => rows, one: () => { if (rows.length !== 1) throw new Error('expected one row'); return rows[0]; }, [Symbol.iterator]: () => rows[Symbol.iterator](), rowsWritten: 0 };
}
