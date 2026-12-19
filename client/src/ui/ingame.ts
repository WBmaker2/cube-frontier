import { h } from './dom';
import type { Game } from '../game/game';
import { applySettings, loadSettings, showSettings, touchWanted } from './settings';
import { TouchControls } from '../player/touch';

/**
 * Shared in-game UI for single and multiplayer: applies settings, adds touch controls on touch screens,
 * and shows a pause card when the mouse is released (Esc) so the player can open settings or leave.
 */
export function installIngameUi(ui: HTMLElement, game: Game, opts: { leave: () => void; inventory?: () => void }) {
  const s = loadSettings();
  applySettings(game, s);
  let touch: TouchControls | null = null;
  const setTouch = (on: boolean) => {
    if (on && !touch) touch = new TouchControls(ui, game.input, {
      breakStart: () => { if (!game.backend.tryAttack?.(game)) game.player.breaking = true; },
      breakEnd: () => { game.player.breaking = false; },
      place: () => game.player.place(),
      inventory: () => opts.inventory?.(),
    });
    if (!on && touch) { touch.destroy(); touch = null; }
  };
  setTouch(touchWanted(s));

  let pause: HTMLElement | null = null;
  const closePause = () => { pause?.remove(); pause = null; game.input.enabled = true; };
  const openPause = () => {
    if (pause) return;
    game.input.enabled = false;
    pause = h('div', { class: 'screen pause' }, h('div', { class: 'card' },
      h('h2', { class: 'title' }, '잠깐 멈춤'),
      h('button', { class: 'btn', onclick: () => { closePause(); game.input.requestLock(); } }, '계속하기'),
      h('button', { class: 'btn alt', onclick: () => {
        const holder = h('div', { class: 'pause-settings' });
        ui.append(holder);
        showSettings(holder, () => { holder.remove(); const ns = loadSettings(); applySettings(game, ns); setTouch(touchWanted(ns)); }, game);
      } }, '설정'),
      h('button', { class: 'btn alt', onclick: () => { closePause(); touch?.destroy(); opts.leave(); } }, '나가기')));
    ui.append(pause);
  };
  document.addEventListener('pointerlockchange', () => {
    // lost the lock while playing (Esc) and no panel/chat has taken over → pause
    if (!document.pointerLockElement && game.input.mode !== 'drag' && game.input.enabled && game.running) openPause();
  });
  return { openPause, closePause, setTouch };
}
