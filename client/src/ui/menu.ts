import { h, clear } from './dom';
export function showMultiMenu(ui: HTMLElement, o: { atlasBase: string; back: () => void }) {
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card' },
    h('h2', { class: 'title' }, '함께 하기'), h('p', { class: 'note' }, '준비 중이에요.'),
    h('button', { class: 'btn alt', onclick: o.back }, '돌아가기'))));
}
