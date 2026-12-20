import { h } from './dom';
import { ITEMS } from '@shared/items';
import { craftable, RECIPES, type Recipe, type Station } from '@shared/recipes';
import { countItem } from '@shared/inventory';
import type { Stack } from '@shared/protocol';

const STATION_NAMES: Record<Exclude<Station, 'hand'>, string> = { anvil: '공방 모루', smelter: '용광항아리', altar: '수정 제단' };

/** The first things every survival player needs: always shown when missing, even with an empty bag. */
const STARTER_PATH = new Set(['silverbirch_plank', 'redmaple_plank', 'stick_silverbirch', 'workshop_anvil']);

export type Almost = { recipe: Recipe; missing: string[]; short: number };

/**
 * Recipes you cannot make yet but have started on (you hold at least one input), closest first, with what is
 * missing: "막대 1개 부족", "공방 모루 옆에서". Recipes that differ only in the wood keep just the closest one,
 * and none is shown when another way to make the same thing works now. Pure, for tests.
 */
export function almostCraftable(slots: (Stack | null)[], near: Station[], limit = 8): Almost[] {
  const inv = { slots };
  // recipes that differ only in the wood share a group: 'plank', 'stick', 'chest', 'hammer_wood', ...
  const group = (r: Recipe) => r.id.replace(/^(silverbirch|redmaple)_/, '').replace(/_(silverbirch|redmaple)$/, '');
  const ready = new Set(craftable(inv, near).map(group));
  const best = new Map<string, Almost>();
  for (const r of RECIPES) {
    if (ready.has(group(r))) continue;
    let short = 0, started = false;
    const missing: string[] = [];
    for (const i of r.in) {
      const have = countItem(inv, i.item);
      if (have > 0) started = true;
      if (have < i.count) { short += i.count - have; missing.push(`${ITEMS[i.item]?.name ?? i.item} ${i.count - have}개 부족`); }
    }
    const stationOk = r.station === 'hand' || near.includes(r.station);
    if (!stationOk) missing.push(`${STATION_NAMES[r.station as Exclude<Station, 'hand'>]} 옆에서`);
    if (!(started || STARTER_PATH.has(r.id)) || !missing.length) continue;
    const a = { recipe: r, missing, short: short + (stationOk ? 0 : 3) + (started ? 0 : 0.5) }; // a missing station counts as more work; started ones first
    const prev = best.get(group(r));
    if (!prev || a.short < prev.short) best.set(group(r), a);
  }
  return [...best.values()].sort((a, b) => a.short - b.short).slice(0, limit);
}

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
  const almost = almostCraftable(slots, near);
  if (almost.length) {
    root.append(h('div', { class: 'note tight almost-title' }, '조금만 더 모으면 만들 수 있어요'));
    for (const a of almost) {
      const r = a.recipe, out = ITEMS[r.out.item];
      root.append(h('div', { class: 'recipe locked', 'aria-disabled': 'true' },
        icon?.(r.out.item) ?? null,
        h('span', { class: 'rname' }, `${out?.name ?? r.out.item}${r.out.count > 1 ? ` ×${r.out.count}` : ''}`),
        h('span', { class: 'rneeds' }, a.missing.join(', '))));
    }
  }
  root.append(h('div', { class: 'note tight' }, '전체 만드는 법은 도움말(H) > 만들기에 있어요.'));
  return root;
}
