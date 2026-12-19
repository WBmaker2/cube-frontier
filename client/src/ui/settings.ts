import { h, clear } from './dom';
import type { InputMode } from '../player/input';
export type Settings = { viewDist: number; renderScale: number; sensitivity: number; inputMode: InputMode };
export const DEFAULT_SETTINGS: Settings = { viewDist: 4, renderScale: 1, sensitivity: 0.0025, inputMode: 'mouse' };
export function loadSettings(): Settings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('cf-settings') || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
}
export function showSettings(ui: HTMLElement, back: () => void) {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, h('h2', { class: 'title' }, '설정'), h('button', { class: 'btn alt', onclick: back }, '돌아가기'))));
}
