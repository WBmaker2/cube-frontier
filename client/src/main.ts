import './style.css';
import { h, clear } from './ui/dom';
import { runDiagnostics, DIAG_HELP, type DiagResult } from './ui/diagnostics';
import { ENV, serverWsUrl } from './config';
import { navEnter, navHome } from './ui/nav';

// The menu stays small: three.js and the game load only when a world starts (see game/startSingle, game/startMulti).
const ui = document.getElementById('ui')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const BASE = import.meta.env.BASE_URL;
let diag: DiagResult | null = null;
let showAllDiag = false;

const DIAG_ROWS: [keyof DiagResult, string][] = [['webgl2', '3D 그래픽'], ['websocket', '게임 서버 연결'], ['indexedDb', '기기 저장공간'], ['pointerLock', '마우스 잠금']];
const passed = (d: DiagResult, k: keyof DiagResult) => (k === 'websocket' ? d.websocket === 'ok' : !!d[k]);

/** All good → one quiet line; otherwise only the failing checks, each with what to do. */
function diagView(d: DiagResult | null, redraw: () => void) {
  if (!d) return h('p', { class: 'diag-ok', 'aria-live': 'polite' }, '연결 상태 확인 중…');
  const bad = DIAG_ROWS.filter(([k]) => !passed(d, k));
  const rows = showAllDiag ? DIAG_ROWS : bad;
  const list = h('ul', { class: 'diag' }, ...rows.map(([k, label]) => {
    const ok = passed(d, k);
    return h('li', {}, h('span', { class: ok ? 'ok' : 'bad', 'aria-label': ok ? '정상' : '문제' }, ok ? '✓ ' : '✗ '), label, ok ? null : h('div', { class: 'note' }, DIAG_HELP[k]));
  }));
  return h('div', { 'aria-live': 'polite' },
    bad.length ? null : h('p', { class: 'diag-ok' }, '✓ 모든 준비가 끝났어요'),
    rows.length ? list : null,
    h('button', { class: 'diag-more', onclick: () => { showAllDiag = !showAllDiag; redraw(); } }, showAllDiag ? '간단히 보기' : '자세히 보기'));
}

export function showMenu() {
  clear(ui);
  navHome();
  const diagBox = h('div', {});
  const serverNote = h('p', { class: 'note warn', hidden: true }, '지금은 게임 서버에 연결할 수 없어서 친구와 함께 하기가 안 될 수 있어요.');
  const drawDiag = () => {
    clear(diagBox); diagBox.append(diagView(diag, drawDiag));
    serverNote.hidden = !diag || diag.websocket === 'ok';
  };
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card', role: 'dialog', 'aria-label': '큐브 프런티어' },
    h('h1', { class: 'title' }, '큐브 프런티어'),
    h('p', { class: 'sub' }, '블록으로 짓고, 캐고, 함께 살아남는 세계'),
    h('button', { class: 'btn', onclick: () => single() }, '혼자 하기'),
    h('button', { class: 'btn', onclick: () => import('./ui/menu').then((m) => m.showMultiMenu(ui, { atlasBase: BASE, back: showMenu })) }, '친구와 함께 하기'),
    serverNote,
    h('button', { class: 'btn alt', onclick: () => import('./ui/settings').then((m) => { navEnter(showMenu); m.showSettings(ui, showMenu); }) }, '설정'),
    diagBox,
  )));
  drawDiag();
  if (!diag) runDiagnostics({ serverUrl: serverWsUrl(ENV) }).then((d) => { diag = d; drawDiag(); });
}

function single() {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, h('p', {}, '게임을 불러오는 중…'))));
  void import('./game/startSingle').then((m) => m.startSingle(ui, canvas, BASE, showMenu));
}

// iOS Safari ignores user-scalable=no: stop pinch-zoom so two thumbs on the controls never zoom the page
document.addEventListener('gesturestart', (e) => e.preventDefault());
// app install + offline single player (sw.js is written at build time; never in the dev server)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => { /* school policy may block it: the game still works online */ }); });
}
showMenu();
