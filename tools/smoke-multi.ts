// Two-client smoke test against a running server (wrangler dev). Usage: npx tsx tools/smoke-multi.ts [http://127.0.0.1:8787]
import { C, S, encodeClient, decodeServer, wsQuery, type ServerMsg } from '../shared/src/protocol';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const origin = process.env.ORIGIN ?? 'http://localhost:5173';
async function post(path: string, body: unknown, token?: string) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return r.json() as Promise<any>;
}
function connect(worldId: string, token: string) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${worldId}?${wsQuery(token)}`, { headers: { origin } } as any);
  ws.binaryType = 'arraybuffer';
  const got: ServerMsg[] = [];
  ws.onmessage = (e) => { const m = decodeServer(e.data as ArrayBuffer); if (m) got.push(m); };
  const open = new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(e); });
  return { ws, got, open };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function check(ok: boolean, label: string) { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); if (!ok) process.exitCode = 1; }

const a = await post('/api/players', { nickname: '바위토끼' + Math.floor(Math.random() * 99) });
const b = await post('/api/players', { nickname: '구름여우' + Math.floor(Math.random() * 99) });
check(!!a.token && !!b.token, 'two players created');
const w = await post('/api/worlds', { name: '연기 테스트', mode: 0 }, a.token);
check(!!w.worldId && !!w.inviteCode, `world created ${w.worldId}`);
const j = await post('/api/worlds/join', { inviteCode: w.inviteCode }, b.token);
check(j.worldId === w.worldId, 'friend joined by invite');

const A = connect(w.worldId, a.token); await A.open;
await wait(800);
const welcome = A.got.find((m) => m.t === S.Welcome) as any;
check(!!welcome, 'A got Welcome');
const B = connect(w.worldId, b.token); await B.open;
await wait(800);
check(B.got.some((m) => m.t === S.Welcome), 'B got Welcome');
check(A.got.some((m) => m.t === S.PlayerInfo && !(m as any).left), 'A sees B join');
const [sx, sy, sz] = welcome.spawn;
A.ws.send(encodeClient({ t: C.Move, x: sx, y: sy, z: sz, yaw: 0, pitch: 0, flags: 0 }));
await wait(300);
// break block under A's feet
const by = Math.floor(sy) - 1;
A.ws.send(encodeClient({ t: C.BlockReq, op: 0, x: Math.floor(sx), y: by, z: Math.floor(sz), block: 0, slot: 0 }));
await wait(800);
check(B.got.some((m) => m.t === S.BlockSet && (m as any).y === by), 'B received BlockSet from A');
check(B.got.some((m) => m.t === S.Players), 'B receives Players poses');
A.ws.close(); B.ws.close();
console.log('messages A:', A.got.length, 'B:', B.got.length);
