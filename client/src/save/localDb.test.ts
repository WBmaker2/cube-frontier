import 'fake-indexeddb/auto';
import { openLocalDb } from './localDb';

test('saves and loads sub data and meta', async () => {
  const db = (await openLocalDb())!;
  expect(db).not.toBeNull();
  await db.saveSub('w1', 1, 2, 3, new Uint8Array([1, 2, 3]));
  expect([...(await db.loadSub('w1', 1, 2, 3))!]).toEqual([1, 2, 3]);
  expect(await db.loadSub('w1', 9, 9, 9)).toBeNull();
  await db.saveMeta('w1', { name: '내 월드', seed: 5 });
  expect(await db.loadMeta('w1')).toEqual({ name: '내 월드', seed: 5 });
  expect((await db.listWorlds()).map((w) => w.id)).toContain('w1');
});

test('returns null instead of throwing when IndexedDB.open throws', async () => {
  const bad = { open: () => { throw new Error('SecurityError'); } } as unknown as IDBFactory;
  expect(await openLocalDb(bad)).toBeNull();
});

test('returns null when open fails with onerror', async () => {
  const bad = { open: () => { const r: any = {}; setTimeout(() => r.onerror?.(new Event('error'))); return r; } } as unknown as IDBFactory;
  expect(await openLocalDb(bad)).toBeNull();
});

test('returns null when IndexedDB is missing entirely', async () => {
  expect(await openLocalDb(undefined as unknown as IDBFactory)).toBeNull();
});
