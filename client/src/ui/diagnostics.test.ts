import { runDiagnostics, type DiagProbes } from './diagnostics';

const okProbes = (): DiagProbes => ({
  getWebGL2: () => ({}) as any,
  openSocket: (_url) => {
    const ws: any = { close() {} };
    setTimeout(() => ws.onopen?.(), 1);
    return ws;
  },
  openIdb: () => Promise.resolve(true),
  pointerLockSupported: () => true,
});

test('all ok', async () => {
  const r = await runDiagnostics({ serverUrl: 'ws://x' }, okProbes());
  expect(r).toEqual({ webgl2: true, websocket: 'ok', indexedDb: true, pointerLock: true });
});

test('webgl2 null → false', async () => {
  const p = okProbes(); p.getWebGL2 = () => null;
  expect((await runDiagnostics({ serverUrl: 'ws://x' }, p)).webgl2).toBe(false);
});

test('socket that never opens → timeout after 5s', async () => {
  vi.useFakeTimers();
  const p = okProbes(); p.openSocket = () => ({ close() {} }) as any;
  const pr = runDiagnostics({ serverUrl: 'ws://x' }, p);
  await vi.advanceTimersByTimeAsync(5001);
  expect((await pr).websocket).toBe('timeout');
  vi.useRealTimers();
});

test('socket error → blocked', async () => {
  const p = okProbes();
  p.openSocket = () => { const ws: any = { close() {} }; setTimeout(() => ws.onerror?.(), 1); return ws; };
  expect((await runDiagnostics({ serverUrl: 'ws://x' }, p)).websocket).toBe('blocked');
});

test('indexedDB throwing → false', async () => {
  const p = okProbes(); p.openIdb = () => { throw new Error('denied'); };
  expect((await runDiagnostics({ serverUrl: 'ws://x' }, p)).indexedDb).toBe(false);
});
