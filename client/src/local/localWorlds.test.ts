import 'fake-indexeddb/auto';
import { openLocalDb } from '../save/localDb';
import { createWorld, listWorlds, exportWorld, importWorld, deleteWorld, LEGACY_ID } from './localWorlds';
import { generateSub } from '@shared/worldgen';
import { Block } from '@shared/blocks';

let n = 0;
async function db() {
  // a fresh database per test
  const { IDBFactory } = await import('fake-indexeddb');
  const d = await openLocalDb(new IDBFactory());
  if (!d) throw new Error('no db');
  n++;
  return d;
}

test('create, list (newest first) and delete worlds', async () => {
  const d = await db();
  const a = await createWorld(d, { name: '  첫째  ', mode: 'survival' });
  await new Promise((r) => setTimeout(r, 5));
  const b = await createWorld(d, { name: '', mode: 'creative', template: 'flat' });
  const list = await listWorlds(d);
  expect(list.map((w) => w.id)).toEqual([b.id, a.id]);
  expect(list[1].name).toBe('첫째');
  expect(list[0].name).toBe('새 월드');
  expect(list[0].backup.meta.template).toBe('flat');
  expect(list[0].backup.meta.monsters).toBe('1');
  await deleteWorld(d, a.id);
  expect((await listWorlds(d)).map((w) => w.id)).toEqual([b.id]);
  expect((await createWorld(d, { name: 'x', mode: 'survival', monsters: false })).backup.meta.monsters).toBe('0');
});

test('the old single world moves into the list once, keeping only changed blocks and the position', async () => {
  const d = await db();
  const seed = 1234;
  await d.saveMeta(LEGACY_ID, { seed, pos: [10, 70, 12] });
  const sub = generateSub(seed, 32, 4, 32);
  sub[5] = Block.Glass; sub[6] = Block.Wool;
  await d.saveSub(LEGACY_ID, 32, 4, 32, sub);
  await d.saveSub(LEGACY_ID, 33, 4, 32, generateSub(seed, 33, 4, 32)); // unchanged
  const list = await listWorlds(d);
  expect(list).toHaveLength(1);
  expect(list[0].name).toBe('내 첫 월드');
  expect(list[0].mode).toBe('creative');
  expect(list[0].backup.deltas).toEqual([{ k: '32,4,32', d: [[5, Block.Glass], [6, Block.Wool]] }]);
  expect(list[0].backup.players[0].pos).toEqual([10, 70, 12]);
  expect(await listWorlds(d)).toHaveLength(1); // not again
  expect(await d.loadSub(LEGACY_ID, 32, 4, 32)).not.toBeNull(); // old data kept
});

test('export then import gives a new world with the same blocks; junk files are refused', async () => {
  const d = await db();
  const a = await createWorld(d, { name: '집', mode: 'survival' });
  a.backup.deltas = [{ k: '1,2,3', d: [[0, Block.Glass]] }];
  a.backup.players = [{ key: 'me', name: '나', pos: [1, 2, 3], inventory: [{ item: 1, count: 5 }], stats: { hp: 7, stamina: 9 }, lastSeen: 1 }];
  const copy = await importWorld(d, exportWorld(a));
  expect(copy).not.toBeNull();
  expect(copy!.id).not.toBe(a.id);
  expect(copy!.name).toBe('집');
  expect(copy!.backup.deltas).toEqual(a.backup.deltas);
  expect(copy!.backup.players[0].inventory).toEqual([{ item: 1, count: 5 }]);
  expect(await importWorld(d, '{"hello":1}')).toBeNull();
  expect(await importWorld(d, 'not json')).toBeNull();
});
