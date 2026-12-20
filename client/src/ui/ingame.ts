import { h } from './dom';
import type { Game } from '../game/game';
import { applySettings, loadSettings, showSettings, touchWanted, keyLabel, TOUCH_HINT } from './settings';
import { navStay } from './nav';
import { saveScreenshot } from '../game/game';
import { TouchControls, type TouchButton } from '../player/touch';
import type { Hud } from './hud';
import { helpCard, helpSections } from './helpPanel';
import { foodGuide, recipeGuide } from './recipeGuide';

/**
 * Shared in-game UI for single and multiplayer: applies settings, adds touch controls on touch screens,
 * and shows a pause card when the mouse is released (Esc) so the player can open settings or leave.
 */
export function installIngameUi(ui: HTMLElement, game: Game, opts: { leave: () => void; hud?: Hud; touchButtons?: TouchButton[]; canFly?: () => boolean; creative?: boolean }) {
  const s = loadSettings();
  applySettings(game, s);
  // tapping a hotbar slot selects it (the hotbar only takes taps while touch controls are on)
  if (opts.hud) opts.hud.onSelect = (i) => game.backend.onHotbar?.(i);
  let touch: TouchControls | null = null;
  const setTouch = (on: boolean) => {
    document.body.classList.toggle('is-touch', on);
    if (on && !touch) touch = new TouchControls(ui, game.input, {
      breakStart: () => { if (!game.input.enabled) return; if (!game.backend.tryAttack?.(game)) game.player.breaking = true; },
      breakEnd: () => { game.player.breaking = false; },
      place: () => { if (game.input.enabled) game.player.place(); },
      action: (a) => game.backend.onAction?.(game, a),
      menu: () => openPause(),
      screenshot: () => { if (game.input.enabled) void saveScreenshot(game); },
      canFly: () => opts.canFly?.() ?? true,
      flying: () => game.player.fly,
      toggleFly: () => { if (game.input.enabled) game.backend.onAction?.(game, 'fly'); },
    }, opts.touchButtons ?? []);
    if (!on && touch) { touch.destroy(); touch = null; }
  };
  game.onScreenshot = () => opts.hud?.toast('스크린샷을 기기에 저장했어요 (다운로드 폴더).', 3000);
  setTouch(touchWanted(s));
  if (touch) opts.hud?.toast(TOUCH_HINT, 7000);
  else if (game.input.mode === 'drag') opts.hud?.toast('화면을 끌어 둘러보기 · 클릭을 여러 번 해서 부수기 · 길게 클릭 놓기 · Esc 메뉴', 7000);

  // Mouse modes need a click before the mouse is captured: say so in the middle of the screen until it is.
  let start: HTMLElement | null = null;
  const hideStart = () => { start?.remove(); start = null; };
  const showStart = () => {
    if (start || touch || game.input.mode === 'drag' || document.pointerLockElement) return;
    const k = game.input.keys;
    const help: [string, string][] = [
      [[k.forward, k.left, k.back, k.right].map(keyLabel).join(' '), '이동'], [keyLabel(k.jump), '점프'],
      ['왼쪽 클릭 (꾹 또는 여러 번)', '부수기'], ['오른쪽 클릭', '놓기'], ['1~8 · 휠', '물건 고르기'],
      ...(opts.touchButtons?.includes('inventory') ? [[keyLabel(k.inventory), '가방·제작'], [keyLabel(k.chat), '채팅'], [keyLabel(k.journal), '탐험 기록']] as [string, string][] : []),
      ...(opts.creative || opts.canFly?.() ? [[keyLabel(k.fly), '비행']] as [string, string][] : []),
      ...(opts.touchButtons?.includes('inventory') ? [[keyLabel(k.map), '미니맵 크게 · 끄기']] as [string, string][] : []),
      [keyLabel(k.screenshot), '스크린샷'], [keyLabel(k.help), '도움말'], [keyLabel(k.menu), '메뉴'],
    ];
    start = h('div', { class: 'screen start-card', role: 'button', tabindex: '0', 'aria-label': '클릭해서 시작',
      onclick: () => { hideStart(); game.input.requestLock(); },
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hideStart(); game.input.requestLock(); } } },
      h('div', { class: 'card' }, h('h2', { class: 'title' }, '클릭해서 시작'),
        h('div', { class: 'keys-help' }, ...help.flatMap(([key, what]) => [h('kbd', {}, key), h('span', {}, what)]))));
    ui.append(start);
    start.focus();
  };
  showStart();

  let pause: HTMLElement | null = null;
  const closePause = () => { pause?.remove(); pause = null; game.input.enabled = true; };
  const openPause = () => {
    if (pause) return;
    game.input.enabled = false;
    hideStart();
    pause = h('div', { class: 'screen pause' }, h('div', { class: 'card', role: 'dialog', 'aria-label': '잠깐 멈춤' },
      h('h2', { class: 'title' }, '잠깐 멈춤'),
      h('button', { class: 'btn', onclick: () => { closePause(); if (!touch) game.input.requestLock(); } }, '계속하기'),
      h('button', { class: 'btn alt', onclick: () => {
        const holder = h('div', { class: 'pause-settings' });
        ui.append(holder);
        showSettings(holder, () => { holder.remove(); const ns = loadSettings(); applySettings(game, ns); setTouch(touchWanted(ns)); }, game);
      } }, '설정'),
      h('button', { class: 'btn alt', onclick: () => { dispose(); opts.leave(); } }, '나가기')));
    ui.append(pause);
  };
  const onLock = () => {
    if (document.pointerLockElement) hideStart();
    // lost the lock while playing (Esc) and no panel/chat has taken over → pause
    if (!document.pointerLockElement && game.input.mode !== 'drag' && game.input.enabled && game.running) openPause();
  };
  document.addEventListener('pointerlockchange', onLock);
  // Esc also works without pointer lock ('drag' mode, touch keyboards): open the pause card, or close it again
  // Help: a corner button (and the help key) opens the guide over the game
  let help: HTMLElement | null = null;
  const closeHelp = () => {
    if (!help) return;
    help.remove(); help = null; game.input.enabled = true;
    if (!touch && game.input.mode !== 'drag') game.input.requestLock();
  };
  const openHelp = () => {
    if (help || pause) return;
    hideStart();
    game.input.enabled = false; document.exitPointerLock?.();
    const drag = game.input.mode === 'drag';
    const eat = touch ? '짧게 톡 해서' : drag ? '길게 클릭해서' : '오른쪽 클릭해서';
    help = helpCard([
      { name: '기본', sections: helpSections({ keys: game.input.keys, touch: !!touch, drag, creative: !!opts.creative }) },
      { name: '만들기', sections: recipeGuide() },
      { name: '음식', sections: foodGuide(eat) },
    ], closeHelp);
    ui.append(help);
  };
  const helpBtn = h('button', { class: 'helpbtn', 'aria-label': '도움말', title: `도움말 (${keyLabel(game.input.keys.help)})`, onclick: (e: MouseEvent) => { e.stopPropagation(); openHelp(); } }, '? 도움말');
  ui.prepend(helpBtn); // under panels and cards
  game.onHelp = (free) => { if (help) closeHelp(); else if (free) openHelp(); };
  game.onMenu = (free) => {
    if (help) { closeHelp(); return; }
    // with pointer lock the same Esc also fires pointerlockchange; only lock-free modes close the card with Esc
    const lockFree = !!touch || game.input.mode === 'drag';
    if (pause) { if (lockFree && !ui.querySelector('.pause-settings')) closePause(); }
    else if (free && game.running) openPause();
  };
  // browser Back opens the pause card instead of leaving the page
  navStay(() => { if (game.running && !pause) openPause(); });
  const dispose = () => {
    hideStart();
    document.removeEventListener('pointerlockchange', onLock);
    game.onMenu = null; game.onHelp = null;
    help?.remove(); help = null; helpBtn.remove();
    closePause(); setTouch(false);
  };
  return { openPause, closePause, setTouch, dispose, get paused() { return !!pause; } };
}
