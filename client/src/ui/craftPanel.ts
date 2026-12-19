import { h } from './dom';
import { ITEMS } from '@shared/items';
import { craftable, type Station } from '@shared/recipes';
import type { Stack } from '@shared/protocol';

const STATION_NAMES: Record<Exclude<Station, 'hand'>, string> = { anvil: '공방 모루', smelter: '용광항아리', altar: '수정 제단' };

/** Recipe list (design §3.4): only what you can make right now, one click to craft. */
export function renderCraftList(slots: (Stack | null)[], near: Station[], onCraft: (id: string) => void, icon?: (item: number) => Node | null): HTMLElement {
  const list = craftable({ slots }, near);
  const here = near.length ? near.map((s) => STATION_NAMES[s as Exclude<Station, 'hand'>]).join(', ') : '없음';
  const root = h('div', { class: 'craft' },
    h('div', { class: 'note' }, `근처 제작소: ${here}`),
    near.includes('anvil') ? null : h('div', { class: 'note' }, '공방 모루 근처(4칸 안)에 서면 도구와 가구를 만들 수 있어요.'));
  if (!list.length) root.append(h('p', { class: 'note' }, '지금 가진 재료로 만들 수 있는 것이 없어요.'));
  for (const r of list) {
    const out = ITEMS[r.out.item];
    const needs = r.in.map((i) => `${ITEMS[i.item]?.name ?? i.item} ${i.count}`).join(' + ');
    const b = h('button', { class: 'recipe', onclick: () => onCraft(r.id) },
      icon?.(r.out.item) ?? null,
      h('span', { class: 'rname' }, `${out?.name ?? r.out.item}${r.out.count > 1 ? ` ×${r.out.count}` : ''}`),
      h('span', { class: 'rneeds' }, needs));
    b.dataset.recipe = r.id;
    root.append(b);
  }
  return root;
}
