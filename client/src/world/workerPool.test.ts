import { WorkerPool } from './workerPool';

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  terminated = false; posted: any[] = [];
  constructor() { FakeWorker.all.push(this); }
  postMessage(m: any) { this.posted.push(m); }
  terminate() { this.terminated = true; }
}

test('terminate stops every worker and later requests never reach one', async () => {
  FakeWorker.all = [];
  const pool = new WorkerPool<{ n: number }, { id: number }>(() => new FakeWorker() as unknown as Worker, 3);
  expect(pool.size).toBe(3);
  const first = pool.run({ n: 1 });
  FakeWorker.all[0].onmessage!({ data: { id: 1 } } as MessageEvent);
  await expect(first).resolves.toEqual({ id: 1 });
  pool.terminate();
  expect(FakeWorker.all.every((w) => w.terminated)).toBe(true);
  expect(pool.size).toBe(0);
  void pool.run({ n: 2 });
  expect(FakeWorker.all.flatMap((w) => w.posted)).toHaveLength(1);
});
