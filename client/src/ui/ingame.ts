import { h } from './dom';
import type { Game } from '../game/game';
import { applySettings, loadSettings, showSettings, touchWanted, TOUCH_HINT } from './settings';
import { TouchControls, type TouchButton } from '../player/touch';
import type { Hud } from './hud';

/**
 * Shared in-game UI for single and multiplayer: applies settings, adds touch controls on touch screens,
 * and shows a pause card when the mouse is released (Esc) so the player can open settings or leave.
 */
export function installIngameUi(ui: HTMLElement, game: Game, opts: { leave: () => void; hud?: Hud; touchButtons?: TouchButton[]; canFly?: () => boolean }) {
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
      canFly: () => opts.canFly?.() ?? true,
      flying: () => game.player.fly,
      toggleFly: () => { if (game.input.enabled) game.backend.onAction?.(game, 'fly'); },
    }, opts.touchButtons ?? []);
    if (!on && touch) { touch.destroy(); touch = null; }
  };
  setTouch(touchWanted(s));
  if (touch) opts.hud?.toast(TOUCH_HINT, 7000);

  let pause: HTMLElement | null = null;
  const closePause = () => { pause?.remove(); pause = null; game.input.enabled = true; };
  const openPause = () => {
    if (pause) return;
    game.input.enabled = false;
    pause = h('div', { class: 'screen pause' }, h('div', { class: 'card' },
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
    // lost the lock while playing (Esc) and no panel/chat has taken over → pause
    if (!document.pointerLockElement && game.input.mode !== 'drag' && game.input.enabled && game.running) openPause();
  };
  document.addEventListener('pointerlockchange', onLock);
  // Esc also works without pointer lock ('drag' mode, touch keyboards): open the pause card, or close it again
  game.onMenu = (free) => {
    // with pointer lock the same Esc also fires pointerlockchange; only lock-free modes close the card with Esc
    const lockFree = !!touch || game.input.mode === 'drag';
    if (pause) { if (lockFree && !ui.querySelector('.pause-settings')) closePause(); }
    else if (free && game.running) openPause();
  };
  const dispose = () => {
    document.removeEventListener('pointerlockchange', onLock);
    game.onMenu = null;
    closePause(); setTouch(false);
  };
  return { openPause, closePause, setTouch, dispose, get paused() { return !!pause; } };
}
