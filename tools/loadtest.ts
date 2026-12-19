// Load test (design §4.2): N bots walk and edit blocks in one world; a 16th bot must get WORLD_FULL.
// Usage: npm run loadtest -- --url http://127.0.0.1:8787 --origin http://localhost:4173 --bots 15 --minutes 10
// (--world <id> --invite <code> joins an existing world; otherwise a new creative world is made by bot 0.)
import { C, S, encodeClient, decodeServer } from '../shared/src/protocol';
import { Block } from '../shared/src/blocks';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('url', 'http://127.0.0.1:8787').replace(/^ws/, 'http').replace(/\/+$/, '');
const ORIGIN = arg('origin', 'http://localhost:4173');
const BOTS = Number(arg('bots', '15'));
const MINUTES = Number(arg('minutes', '10'));

async function post(path: string, body: unknown, token?: string) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return r.json() as Promise<any>;
}

type Bot = { i: number; token: string; ws?: WebSocket; spawn?: [number, number, number]; sent: number; dropped: boolean; full: boolean; pending: Map<string, number>; lat: number[] };

function connect(bot: Bot, worldId: string): Promise<'ok' | 'full' | 'fail'> {
  return new Promise((res) => {
    const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/ws/${worldId}?token=${encodeURIComponent(bot.token)}`, { headers: { origin: ORIGIN } } as any);
    ws.binaryType = 'arraybuffer';
    bot.ws = ws;
    let settled = false;
    const done = (v: 'ok' | 'full' | 'fail') => { if (!settled) { settled = true; res(v); } };
    ws.onmessage = (e) => {
      const m = decodeServer(e.data as ArrayBuffer);
      if (!m) return;
      if (m.t === S.Welcome) { bot.spawn = m.spawn; done('ok'); }
      else if (m.t === S.Error && m.code === 'WORLD_FULL') { bot.full = true; done('full'); }
      else if (m.t === S.BlockSet) {
        const k = `${m.x},${m.y},${m.z}`, t = bot.pending.get(k);
        if (t != null) { bot.lat.push(performance.now() - t); bot.pending.delete(k); }
      }
    };
    ws.onclose = () => { if (settled && !bot.full && running) bot.dropped = true; done(bot.full ? 'full' : 'fail'); };
    ws.onerror = () => done('fail');
    setTimeout(() => done('fail'), 10_000);
  });
}

let running = true;

async function main() {
  const bots: Bot[] = [];
  for (let i = 0; i <= BOTS; i++) {
    const p = await post('/api/players', { nickname: `봇${String(i).padStart(2, '0')}${Math.floor(Math.random() * 90 + 10)}` });
    if (!p.token) throw new Error('signup failed: ' + JSON.stringify(p));
    bots.push({ i, token: p.token, sent: 0, dropped: false, full: false, pending: new Map(), lat: [] });
  }
  let worldId = arg('world', ''), invite = arg('invite', '');
  if (!worldId) { const w = await post('/api/worlds', { name: '부하 테스트', mode: 'creative' }, bots[0].token); worldId = w.worldId; invite = w.inviteCode; }
  for (const b of bots.slice(1)) await post('/api/worlds/join', { inviteCode: invite }, b.token);

  const results: ('ok' | 'full' | 'fail')[] = [];
  for (const b of bots.slice(0, BOTS)) results.push(await connect(b, worldId));
  const extra = await connect(bots[BOTS], worldId);
  const active = bots.slice(0, BOTS).filter((_, k) => results[k] === 'ok');
  console.log(`connected ${active.length}/${BOTS}; extra bot → ${extra === 'full' ? 'WORLD_FULL' : extra}`);

  const t0 = performance.now(), end = t0 + MINUTES * 60_000;
  const timers: ReturnType<typeof setInterval>[] = [];
  for (const b of active) {
    const [sx, sy, sz] = b.spawn!;
    const cx = sx + (b.i % 5) * 3 - 6, cz = sz + Math.floor(b.i / 5) * 3 - 3, y = sy + 6;
    let a = b.i;
    // 10 Hz movement, as the real client sends while walking
    timers.push(setInterval(() => {
      a += 0.07;
      b.ws!.send(encodeClient({ t: C.Move, x: cx + Math.cos(a) * 1.5, y, z: cz + Math.sin(a) * 1.5, yaw: a, pitch: 0, flags: 4 }));
      b.sent++;
    }, 100));
    // a block edit every 2 s; latency = time until the server's BlockSet comes back
    let on = false;
    timers.push(setInterval(() => {
      const x = Math.floor(cx), z = Math.floor(cz), by = Math.floor(y) - 2;
      b.pending.set(`${x},${by},${z}`, performance.now());
      b.ws!.send(encodeClient({ t: C.BlockReq, op: on ? 0 : 1, x, y: by, z, block: on ? 0 : Block.Wool, slot: 0 }));
      on = !on; b.sent++;
    }, 2000 + b.i * 13));
  }
  while (performance.now() < end) {
    await new Promise((r) => setTimeout(r, 30_000));
    const secs = (performance.now() - t0) / 1000;
    console.log(`${Math.round(secs)} s: ${(active.reduce((n, b) => n + b.sent, 0) / secs / 20).toFixed(2)} req/s, dropped ${active.filter((b) => b.dropped).length}`);
  }
  running = false;
  timers.forEach(clearInterval);
  const secs = (performance.now() - t0) / 1000;
  const lat = active.flatMap((b) => b.lat).sort((x, y) => x - y);
  const out = {
    bots: active.length, minutes: MINUTES, wsMessagesPerSec: +(active.reduce((n, b) => n + b.sent, 0) / secs).toFixed(1),
    requestsPerSec: +(active.reduce((n, b) => n + b.sent, 0) / secs / 20).toFixed(2),
    p95LatencyMs: lat.length ? +lat[Math.floor(lat.length * 0.95)].toFixed(1) : null, latencySamples: lat.length,
    droppedConns: active.filter((b) => b.dropped).length, extraBot: extra === 'full' ? 'WORLD_FULL' : extra,
  };
  console.log(JSON.stringify(out));
  for (const b of bots) try { b.ws?.close(); } catch { /* ignore */ }
  process.exit(out.droppedConns === 0 && out.extraBot === 'WORLD_FULL' ? 0 : 1);
}

void main();
