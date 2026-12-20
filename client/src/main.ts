import './style.css';
import { h, clear } from './ui/dom';
import { runDiagnostics, DIAG_HELP, type DiagResult } from './ui/diagnostics';
import { ENV, serverWsUrl } from './config';
import { loadAtlas } from './render/atlas';
import { openLocalDb } from './save/localDb';
import { spawnPoint } from '@shared/worldgen';
import { Game } from './game/game';
import { SingleBackend } from './game/singleBackend';
import { Hud } from './ui/hud';

const ui = document.getElementById('ui')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const BASE = import.meta.env.BASE_URL;
let diag: DiagResult | null = null;
const coarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function diagList(d: DiagResult | null) {
  if (!d) return h('ul', { class: 'diag' }, h('li', {}, '연결 상태 확인 중…'));
  const row = (k: keyof DiagResult, ok: boolean, label: string) =>
    h('li', {}, h('span', { class: ok ? 'ok' : 'bad' }, ok ? '✓ ' : '✗ '), label, ok ? null : h('div', { class: 'note' }, DIAG_HELP[k]));
  return h('ul', { class: 'diag' },
    row('webgl2', d.webgl2, '3D 그래픽'),
    row('websocket', d.websocket === 'ok', '게임 서버 연결'),
    row('indexedDb', d.indexedDb, '기기 저장공간'),
    coarsePointer() ? null : row('pointerLock', d.pointerLock, '마우스 잠금'));
}

export function showMenu() {
  clear(ui);
  const diagBox = h('div', {}, diagList(diag));
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' },
    h('h1', { class: 'title' }, '큐브 프런티어'),
    h('p', { class: 'sub' }, '블록으로 짓고, 캐고, 함께 살아남는 세계'),
    h('button', { class: 'btn', onclick: () => startSingle() }, '혼자 하기'),
    h('button', { class: 'btn', onclick: () => import('./ui/menu').then((m) => m.showMultiMenu(ui, { atlasBase: BASE, back: showMenu })) }, '친구와 함께 하기'),
    h('button', { class: 'btn alt', onclick: () => import('./ui/settings').then((m) => m.showSettings(ui, showMenu)) }, '설정'),
    diagBox,
  )));
  if (!diag) runDiagnostics({ serverUrl: serverWsUrl(ENV) }).then((d) => { diag = d; clear(diagBox); diagBox.append(diagList(d)); });
}

async function startSingle() {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, h('p', {}, '월드를 불러오는 중…'))));
  const db = await openLocalDb();
  const worldId = 'local-1';
  let meta = (await db?.loadMeta(worldId)) as { seed?: number; pos?: [number, number, number] } | null;
  if (!meta?.seed) { meta = { seed: (Math.random() * 2 ** 31) | 0 }; await db?.saveMeta(worldId, meta); }
  const { loadSettings, touchWanted } = await import('./ui/settings');
  const s = loadSettings();
  const atlas = await loadAtlas(BASE);
  let hud: Hud | null = null;
  const backend = new SingleBackend(worldId, db, () => hud?.toast('저장 공간을 더 이상 쓸 수 없어서 지금부터는 저장되지 않아요. ' + DIAG_HELP.indexedDb, 8000));
  const game = new Game(canvas, backend, {
    seed: meta.seed!, spawn: meta.pos ?? spawnPoint(meta.seed!), viewDist: s.viewDist, renderScale: s.renderScale,
    inputMode: s.inputMode, sensitivity: s.sensitivity, atlas,
  });
  backend.game = game;
  game.world.transform = (cx, cy, cz, d) => backend.transform(cx, cy, cz, d);
  clear(ui);
  hud = new Hud(ui, atlas);
  if (!db) hud.toast(DIAG_HELP.indexedDb, 6000);
  else if (!touchWanted(s)) hud.toast('클릭해서 시작 · WASD 이동 · 클릭 길게 부수기 · 오른쪽 클릭 놓기 · F 비행', 6000);
  let lastSel = -1;
  game.onFrame = () => {
    if (backend.selected !== lastSel) { lastSel = backend.selected; hud.setHotbar(backend.hotbar(), backend.selected); }
    hud.setInfo([`${Math.round(game.fps)} fps · 시야 ${game.world.manager.viewDist}`, game.player.body.pos.map(Math.floor).join(', ')]);
  };
  const { installIngameUi } = await import('./ui/ingame');
  installIngameUi(ui, game, { leave: () => { game.stop(); (window as any).__game = null; showMenu(); }, hud });
  (window as any).__game = game;
  game.start();
}

// iOS Safari ignores user-scalable=no: stop pinch-zoom so two thumbs on the controls never zoom the page
document.addEventListener('gesturestart', (e) => e.preventDefault());
showMenu();
