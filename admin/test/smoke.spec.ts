// Admin page smoke test (Playwright). Needs: wrangler dev on :8787 with ADMIN_PASSWORD_HASH in server/.dev.vars
// and ALLOWED_ORIGIN=http://localhost:4173, plus `vite preview` of the client build on :4173.
// Run: npx tsx admin/test/smoke.spec.ts <password> [chrome path]
import { chromium } from 'playwright-core';
import { decodeServer, S, wsQuery } from '../../shared/src/protocol';

const API = 'http://127.0.0.1:8787', PAGE = 'http://localhost:4173/admin.html', ORIGIN = 'http://localhost:4173';
const password = process.argv[2] ?? '';
const post = async (path: string, body: unknown, token?: string) => (await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json() as Promise<any>;
let failed = false;
const check = (ok: boolean, label: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); if (!ok) failed = true; };

// seed: a player, a world, and a report about a friend who is online
const a = await post('/api/players', { nickname: '관리테스트' + Math.floor(Math.random() * 900 + 100) });
const w = await post('/api/worlds', { name: '스모크 섬 ' + Date.now() % 1000, mode: 'survival' }, a.token);
const b = await post('/api/players', { nickname: '친구테스트' + Math.floor(Math.random() * 900 + 100) });
await post('/api/worlds/join', { inviteCode: w.inviteCode }, b.token);
const ws = new WebSocket(`${API.replace('http', 'ws')}/ws/${w.worldId}?${wsQuery(b.token)}`, { headers: { origin: ORIGIN } } as any);
await new Promise((r) => { ws.onopen = r; setTimeout(r, 3000); });
await new Promise((r) => setTimeout(r, 500));
const rep = await post('/api/reports', { worldId: w.worldId, targetPlayerId: 1, reason: '스모크 테스트' }, a.token);
check(!!rep.id, 'report created through the game API');

const browser = await chromium.launch({ executablePath: process.argv[3] ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on('dialog', (d) => d.dismiss());
await page.goto(PAGE);
await page.fill('input[type=password]', 'wrong-password');
await page.click('button:has-text("로그인")');
await page.waitForSelector('.err:has-text("비밀번호")');
check(true, 'wrong password shows an error');
await page.fill('input[type=password]', password);
await page.click('button:has-text("로그인")');
await page.waitForSelector('[data-stat="지금 접속"]');
const online = await page.textContent('[data-stat="지금 접속"]');
const worlds = await page.textContent('[data-stat="열린 월드"]');
check(/\d+명/.test(online ?? ''), `dashboard shows online count (${online})`);
check(/\d+개/.test(worlds ?? ''), `dashboard shows open worlds (${worlds})`);

await page.click('[data-page=worlds]');
const row = `tr[data-world="${w.worldId}"]`;
await page.waitForSelector(row);
await page.click(`${row} button:has-text("잠금")`);
await page.waitForSelector(`${row} td:has-text("잠김")`);
check(true, 'world locked from the worlds page');
await new Promise((r) => setTimeout(r, 1000));
check(ws.readyState >= 2, 'player inside the locked world was disconnected (server sent close)');
const refusal = await new Promise<string>((res) => {
  // Refusals arrive as S.Error over an accepted socket (browsers cannot read a failed upgrade's body).
  const rs = new WebSocket(`${API.replace('http', 'ws')}/ws/${w.worldId}?${wsQuery(b.token)}`, { headers: { Origin: ORIGIN } } as any);
  rs.binaryType = 'arraybuffer';
  rs.onmessage = (e) => { const m = decodeServer(e.data as ArrayBuffer); if (m && m.t === S.Error) res(m.code); };
  rs.onclose = () => res('CLOSED'); rs.onerror = () => res('ERR');
});
check(refusal === 'LOCKED', `new join to the locked world is refused (${refusal})`);

await page.click('[data-page=reports]');
const repSel = `[data-report="${rep.id}"]`;
await page.waitForSelector(repSel);
await page.click(`${repSel} button:has-text("채팅 금지")`);
await page.waitForSelector('.msg:has-text("처리했어요")');
await page.waitForFunction((sel) => !document.querySelector(sel), repSel);
check(true, 'report handled (mute) and left the open list');

await page.click('[data-page=settings]');
await page.waitForSelector('text=감사 기록');
const audit = await page.textContent('.lines');
check(!!audit?.includes('world.lock') && !!audit?.includes('report.mute'), 'audit log lists the lock and the report action');
await page.screenshot({ path: '/tmp/admin-smoke.jpg', type: 'jpeg', quality: 70 });
await browser.close();
process.exit(failed ? 1 : 0);
