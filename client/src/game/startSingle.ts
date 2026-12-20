import { h, clear } from '../ui/dom';
import { openLocalDb } from '../save/localDb';

/** Single player entry: the world list. */
export async function startSingle(ui: HTMLElement, _canvas: HTMLCanvasElement, _base: string, back: () => void) {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' }, h('p', {}, '월드 목록을 불러오는 중…'))));
  const db = await openLocalDb();
  const { showSingleMenu } = await import('../ui/singleMenu');
  await showSingleMenu(ui, db, back);
}
