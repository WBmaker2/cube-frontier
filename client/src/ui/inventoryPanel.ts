import { h, clear } from './dom';
import { ITEMS } from '@shared/items';
import { INV_SIZE, HOTBAR } from '@shared/inventory';
import type { Station } from '@shared/recipes';
import type { Stack } from '@shared/protocol';
import { renderCraftList } from './craftPanel';

export interface InventoryPanelOpts {
  icon: (item: number) => Node | null;
  onMove: (from: number, to: number) => void;
  onCraft: (recipeId: string) => void;
  onClose: () => void;
}

/** Inventory grid (36 slots, first 8 = hotbar) next to the recipe list. Click a slot, then another, to move. */
export class InventoryPanel {
  readonly el = h('div', { class: 'invpanel', style: { display: 'none' } });
  private picked: number | null = null;
  private slots: (Stack | null)[] = [];
  private near: Station[] = [];
  constructor(parent: HTMLElement, private o: InventoryPanelOpts) { parent.append(this.el); }
  get open() { return this.el.style.display !== 'none'; }
  show() { this.el.style.display = ''; this.render(); }
  hide() { this.el.style.display = 'none'; this.picked = null; }
  update(slots: (Stack | null)[], near: Station[]) { this.slots = slots; this.near = near; if (this.open) this.render(); }

  private render() {
    clear(this.el);
    const grid = h('div', { class: 'invgrid' });
    for (let i = 0; i < INV_SIZE; i++) {
      const s = this.slots[i] ?? null;
      const cell = h('button', { class: 'islot' + (i < HOTBAR ? ' hot' : '') + (this.picked === i ? ' sel' : ''), title: s ? ITEMS[s.item]?.name ?? '' : '', onclick: () => this.click(i) });
      if (s) {
        cell.append(this.o.icon(s.item) ?? h('span', {}, (ITEMS[s.item]?.name ?? '?').slice(0, 4)));
        if (s.count > 1) cell.append(h('span', { class: 'cnt' }, String(s.count)));
        const t = ITEMS[s.item]?.tool;
        if (t && s.durability != null) cell.append(h('i', { class: 'dur', style: { width: `${(s.durability / t.durability) * 100}%` } }));
      }
      grid.append(cell);
    }
    this.el.append(
      h('div', { class: 'ipanel' }, h('h3', {}, '가방'), h('p', { class: 'note' }, '칸을 누르고 다른 칸을 누르면 옮겨요. 위 8칸이 핫바예요.'), grid),
      h('div', { class: 'ipanel' }, h('h3', {}, '만들기'), renderCraftList(this.slots, this.near, this.o.onCraft, this.o.icon)),
      h('button', { class: 'btn alt iclose', onclick: () => this.o.onClose() }, '닫기 (E)'));
  }
  private click(i: number) {
    if (this.picked === null) { if (this.slots[i]) this.picked = i; }
    else { if (this.picked !== i) this.o.onMove(this.picked, i); this.picked = null; }
    this.render();
  }
}
