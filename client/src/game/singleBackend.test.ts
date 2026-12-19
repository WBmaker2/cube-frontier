import { SingleBackend } from './singleBackend';

// An IndexedDB that was cleared or closed while the game runs: every call rejects.
const brokenDb: any = {
  loadSub: async () => { throw new Error('InvalidStateError'); },
  saveSub: async () => { throw new Error('InvalidStateError'); },
  loadMeta: async () => { throw new Error('InvalidStateError'); },
  saveMeta: async () => { throw new Error('InvalidStateError'); },
};
const game: any = { world: { store: { getSub: () => new Uint8Array(4096) } }, player: { body: { pos: [1, 2, 3] } } };

test('a storage failure mid-game falls back to generated terrain and warns once', async () => {
  let warned = 0;
  const b = new SingleBackend('w', brokenDb, () => warned++);
  b.game = game;
  const gen = new Uint8Array(4096).fill(3);
  expect(await b.transform(0, 0, 0, gen)).toBe(gen);
  expect(await b.transform(1, 0, 0, gen)).toBe(gen);
  expect(warned).toBe(1);
});

test('a failing save does not reject and stops further save attempts', async () => {
  let warned = 0, calls = 0;
  const db = { ...brokenDb, saveSub: async () => { calls++; throw new Error('QuotaExceededError'); } };
  const b = new SingleBackend('w', db, () => warned++);
  b.game = game;
  (b as any).dirtySubs.add('0,0,0');
  await expect(b.flush()).resolves.toBeUndefined();
  (b as any).dirtySubs.add('0,0,0');
  await b.flush();
  expect(calls).toBe(1);
  expect(warned).toBe(1);
});
