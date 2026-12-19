import { ChunkManager } from './chunkManager';
import { ChunkStore } from './chunkStore';

function setup(view = 4, maxInFlight = 4) {
  const store = new ChunkStore();
  const requests: [number, number, number][] = [];
  const pending: (() => void)[] = [];
  const gen = (cx: number, cy: number, cz: number) => {
    requests.push([cx, cy, cz]);
    return new Promise<Uint8Array>((res) => pending.push(() => res(new Uint8Array(4096))));
  };
  const m = new ChunkManager(store, { viewDist: view, gen, maxInFlight });
  const flush = async () => { while (pending.length) { pending.shift()!(); await Promise.resolve(); await Promise.resolve(); } };
  return { store, m, requests, pending, flush };
}

test('requests are nearest-first and limited to maxInFlight', () => {
  const { m, requests } = setup(4, 4);
  m.update([520, 60, 520]);
  expect(requests.length).toBe(4);
  const d = (r: number[]) => Math.hypot(r[0] - 32.5, r[2] - 32.5);
  expect(d(requests[0])).toBeLessThanOrEqual(d(requests[3]) + 1e-9);
  expect(requests[0][0]).toBe(32); expect(requests[0][2]).toBe(32);
});

test('loads everything in view eventually; moving away drops far subs', async () => {
  const { m, store, flush } = setup(2, 64);
  m.update([520, 60, 520]);
  for (let k = 0; k < 20; k++) { await flush(); m.update([520, 60, 520]); }
  expect(store.getSub(32, 3, 32)).toBeDefined();
  expect(store.getSub(34, 3, 32)).toBeDefined();
  m.update([520 + 16 * 10, 60, 520]);
  expect(store.getSub(32, 3, 32)).toBeUndefined();
});

test('view distance clamps to 2..8', () => {
  const { m } = setup();
  m.setViewDistance(20); expect(m.viewDist).toBe(8);
  m.setViewDistance(0); expect(m.viewDist).toBe(2);
});

test('does not request sub-chunks outside the world', () => {
  const { m, requests } = setup(4, 999);
  m.update([2, 60, 2]);
  expect(requests.every(([x, y, z]) => x >= 0 && z >= 0 && y >= 0 && y < 8)).toBe(true);
});
