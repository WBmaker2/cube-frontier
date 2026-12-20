import { h, clear } from './dom';
import { ITEMS } from '@shared/items';
import { INV_SIZE, HOTBAR } from '@shared/inventory';
import type { Station } from '@shared/recipes';
import type { Stack } from '@shared/protocol';
import { renderCraftList } from './craftPanel';
import { itemInfo } from './itemInfo';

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
  /** The slot whose name shows under the grid (last clicked or pointed at). */
  private shown: number | null = null;
  private slots: (Stack | null)[] = [];
  private near: Station[] = [];
  constructor(parent: HTMLElement, private o: InventoryPanelOpts) { parent.append(this.el); }
  get open() { return this.el.style.display !== 'none'; }
  show() { this.el.style.display = ''; this.render(); }
  hide() { this.el.style.display = 'none'; this.picked = null; this.shown = null; }
  update(slots: (Stack | null)[], near: Station[]) { this.slots = slots; this.near = near; if (this.open) this.render(); }

  private render() {
    clear(this.el);
    const grid = h('div', { class: 'invgrid' });
    for (let i = 0; i < INV_SIZE; i++) {
      const s = this.slots[i] ?? null;
      const cell = h('button', { class: 'islot' + (i < HOTBAR ? ' hot' : '') + (this.picked === i ? ' sel' : ''), title: s ? ITEMS[s.item]?.name ?? '' : '',
        'aria-label': s ? itemInfo(s) : `${i + 1}번 칸 비어 있음`, onclick: () => this.click(i) });
      cell.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && this.slots[i]) this.showName(i); });
      if (s) {
        cell.append(this.o.icon(s.item) ?? h('span', {}, (ITEMS[s.item]?.name ?? '?').slice(0, 4)));
        if (s.count > 1) cell.append(h('span', { class: 'cnt' }, String(s.count)));
        const t = ITEMS[s.item]?.tool;
        if (t && s.durability != null) cell.append(h('i', { class: 'dur', style: { width: `${(s.durability / t.durability) * 100}%` } }));
      }
      grid.append(cell);
    }
    this.el.append(
      h('div', { class: 'ipanel' }, h('h3', {}, '가방'), h('p', { class: 'note' }, '칸을 누르면 이름이 보이고, 다른 칸을 누르면 옮겨요. 위 8칸이 핫바예요.'), grid, this.nameLine),
      h('div', { class: 'ipanel' }, h('h3', {}, '만들기'), renderCraftList(this.slots, this.near, this.o.onCraft, this.o.icon)),
      h('button', { class: 'btn alt iclose', onclick: () => this.o.onClose() }, '닫기 (E)'));
    this.showName(this.shown);
  }
  private nameLine = h('p', { class: 'iteminfo', role: 'status', 'aria-live': 'polite' });
  private showName(i: number | null) {
    this.shown = i;
    const s = i != null ? this.slots[i] ?? null : null;
    this.nameLine.textContent = s ? itemInfo(s) + (this.picked === i ? ' · 옮길 칸을 누르세요' : '') : '물건 칸을 누르면 이름이 여기 보여요';
    this.nameLine.classList.toggle('empty', !s);
  }
  private click(i: number) {
    if (this.picked === null) { if (this.slots[i]) this.picked = i; this.shown = i; }
    else { if (this.picked !== i) this.o.onMove(this.picked, i); this.picked = null; this.shown = i; }
    this.render();
  }
}
