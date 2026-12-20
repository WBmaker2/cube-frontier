import { NetClient, BACKOFF_MS } from './netClient';
import { C, S, decodeClient, encodeServer } from '@shared/protocol';

class FakeWS {
  static all: FakeWS[] = [];
  sent: ArrayBuffer[] = []; readyState = 0; binaryType = 'arraybuffer';
  onopen: any; onclose: any; onmessage: any; onerror: any;
  constructor(public url: string) { FakeWS.all.push(this); }
  send(b: ArrayBuffer) { this.sent.push(b); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  recv(m: any) { this.onmessage?.({ data: encodeServer(m) }); }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
}

function setup() {
  FakeWS.all = [];
  let now = 0;
  const net = new NetClient({ url: 'ws://x/ws/w1?token=t', socket: (u) => new FakeWS(u) as any, now: () => now });
  return { net, advance: (ms: number) => { now += ms; }, ws: () => FakeWS.all[FakeWS.all.length - 1] };
}
const moves = (ws: FakeWS) => ws.sent.map((b) => decodeClient(b)).filter((m) => m?.t === C.Move).length;

test('identical moves are sent at most once', () => {
  const { net, advance, ws } = setup();
  net.connect(); ws().open();
  for (let i = 0; i < 60; i++) { net.sendMove({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, flags: 0 }); advance(16); }
  expect(moves(ws())).toBeLessThanOrEqual(1);
});

test('changing moves are throttled to 10 per second', () => {
  const { net, advance, ws } = setup();
  net.connect(); ws().open();
  for (let i = 0; i < 60; i++) { net.sendMove({ x: i * 0.05, y: 2, z: 3, yaw: 0, pitch: 0, flags: 0 }); advance(1000 / 60); }
  expect(moves(ws())).toBeLessThanOrEqual(10);
  expect(moves(ws())).toBeGreaterThanOrEqual(9);
});

test('WORLD_FULL error stops reconnecting and is reported', () => {
  vi.useFakeTimers();
  const { net, ws } = setup();
  const errors: string[] = [];
  net.on('error', (c) => errors.push(c));
  net.connect(); ws().open();
  ws().recv({ t: S.Error, code: 'WORLD_FULL' });
  ws().drop(4001);
  vi.advanceTimersByTime(60_000);
  expect(FakeWS.all.length).toBe(1);
  expect(errors).toEqual(['WORLD_FULL']);
  vi.useRealTimers();
});

test('dropped connections retry with backoff 1, 2, 4, 8, 15 s', () => {
  vi.useFakeTimers();
  const { net, ws } = setup();
  net.connect(); ws().open();
  expect(BACKOFF_MS).toEqual([1000, 2000, 4000, 8000, 15000]);
  const delays: number[] = [];
  for (let i = 0; i < 6; i++) {
    const before = FakeWS.all.length;
    ws().drop();
    let waited = 0;
    while (FakeWS.all.length === before && waited < 20_000) { vi.advanceTimersByTime(100); waited += 100; }
    delays.push(waited);
  }
  expect(delays).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
  vi.useRealTimers();
});

test('a successful open resets the backoff', () => {
  vi.useFakeTimers();
  const { net, ws } = setup();
  net.connect(); ws().open();
  ws().drop(); vi.advanceTimersByTime(1000); ws().drop(); vi.advanceTimersByTime(2000);
  ws().open(); ws().drop();
  const before = FakeWS.all.length; vi.advanceTimersByTime(1000);
  expect(FakeWS.all.length).toBe(before + 1);
  vi.useRealTimers();
});

test('messages are dispatched by type', () => {
  const { net, ws } = setup();
  const got: number[] = [];
  net.on(S.BlockSet, (m) => got.push(m.block));
  net.connect(); ws().open();
  ws().recv({ t: S.BlockSet, x: 1, y: 2, z: 3, block: 7 });
  expect(got).toEqual([7]);
});

test('being replaced by another tab (close 4000) stops reconnecting and reports REPLACED', () => {
  vi.useFakeTimers();
  const { net, ws } = setup();
  const errors: string[] = [];
  net.on('error', (c) => errors.push(c));
  net.connect(); ws().open();
  ws().drop(4000);
  vi.advanceTimersByTime(60_000);
  expect(FakeWS.all.length).toBe(1);
  expect(errors).toEqual(['REPLACED']);
  vi.useRealTimers();
});

test('OUTDATED (old build after a deploy) stops reconnecting', () => {
  vi.useFakeTimers();
  const { net, ws } = setup();
  const errors: string[] = [];
  net.on('error', (c) => errors.push(c));
  net.connect(); ws().open();
  ws().recv({ t: S.Error, code: 'OUTDATED' });
  ws().drop(4003);
  vi.advanceTimersByTime(60_000);
  expect(errors).toEqual(['OUTDATED']);
  expect(FakeWS.all).toHaveLength(1);
  vi.useRealTimers();
});
