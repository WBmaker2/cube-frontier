import { h, clear } from './dom';
import { ITEMS } from '@shared/items';
import type { Stack } from '@shared/protocol';
import type { AtlasMeta } from '../render/atlas';
import { iconTile } from '../render/tiles';
import { BLOCKS, type Block } from '@shared/blocks';

/** One labelled stat bar: an icon and a short name, so players know what the colour means. */
function barRow(kind: string, icon: string, name: string, bar: HTMLElement): HTMLElement {
  const b = bar.classList.contains('bar') ? bar : h('div', { class: `bar ${kind}` }, bar);
  return h('div', { class: `barrow ${kind}` }, h('span', { class: 'blabel', 'aria-hidden': 'true' }, h('b', {}, icon), name), b);
}

/** Bottom-left circular hotbar (8 slots on an arc) + thin HP/stamina bars (design §8). */
export class Hud {
  root = h('div');
  private hot = h('div', { class: 'hotbar' });
  private bars = h('div', { class: 'bars' });
  private hp = h('i'); private st = h('i'); private air = h('i');
  private airBar = h('div', { class: 'bar air', hidden: true }, this.air);
  private hpRow = barRow('hp', '❤', '체력', this.hp);
  private stRow = barRow('st', '⚡', '기력', this.st);
  private airRow = barRow('air', '💧', '숨', this.airBar);
  private info = h('div', { class: 'info', 'aria-hidden': 'true' });
  private itemName = h('div', { class: 'item-name', role: 'status', 'aria-live': 'polite' });
  private itemNameTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSel: { selected: number; item: number | null } | null = null;
  private infoText = '';
  private infoAt = 0;
  /** Creative worlds never hurt: the hp/stamina bars mean nothing there. */
  private barsWanted = true;
  private playVisible = true;
  private toastEl: HTMLElement | null = null;
  private iconCache = new Map<number, HTMLCanvasElement>();
  /** A hotbar slot was tapped (touch layout only; the mouse layout ignores pointer events). */
  onSelect: (i: number) => void = () => {};

  constructor(parent: HTMLElement, private atlas: { meta: AtlasMeta; image: TexImageSource | ImageData }) {
    this.airRow.hidden = true;
    this.bars.append(this.hpRow, this.stRow, this.airRow);
    this.hot.setAttribute('role', 'toolbar'); this.hot.setAttribute('aria-label', '손에 든 물건 (1~8)');
    this.root.append(h('div', { class: 'crosshair', 'aria-hidden': 'true' }), this.hot, this.bars, this.info, this.itemName);
    parent.append(this.root);
    this.setStats(10, 10);
  }

  setHotbar(slots: (Stack | null)[], selected: number) {
    clear(this.hot);
    slots.slice(0, 8).forEach((s, i) => {
      const a = (-90 + i * (90 / 7)) * (Math.PI / 180); // arc from up to right
      const x = 10 + Math.cos(a) * 150, y = 150 + Math.sin(a) * 150;
      const name = s ? ITEMS[s.item]?.name ?? '' : '';
      const el = h('div', { class: 'slot' + (i === selected ? ' sel' : ''), style: { left: `${x}px`, top: `${y}px` }, title: name,
        role: 'button', 'aria-label': `${i + 1}번 칸${name ? `: ${name}${s && s.count > 1 ? ` ${s.count}개` : ''}` : ' 비어 있음'}`, 'aria-pressed': String(i === selected) });
      el.append(h('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)));
      if (s) {
        const icon = this.icon(s.item);
        el.append(icon ?? document.createTextNode((ITEMS[s.item]?.name ?? '?').slice(0, 4)));
        if (s.count > 1) el.append(h('span', { class: 'cnt' }, String(s.count)));
      }
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onSelect(i); });
      this.hot.append(el);
    });
    // name the held item for a moment whenever the choice changes (not on count changes)
    const item = slots[selected]?.item ?? null;
    if (this.lastSel && (this.lastSel.selected !== selected || this.lastSel.item !== item)) this.showItemName(item);
    this.lastSel = { selected, item };
  }

  private showItemName(item: number | null) {
    this.itemName.textContent = item != null ? ITEMS[item]?.name ?? '' : '';
    this.itemName.classList.toggle('on', !!this.itemName.textContent);
    if (this.itemNameTimer) clearTimeout(this.itemNameTimer);
    this.itemNameTimer = setTimeout(() => this.itemName.classList.remove('on'), 1500);
  }

  icon(item: number): HTMLCanvasElement | null {
    if (this.iconCache.has(item)) { const copy = h('canvas', { width: 16, height: 16 }) as HTMLCanvasElement; copy.getContext('2d')?.drawImage(this.iconCache.get(item)!, 0, 0); return copy; }
    const cell = this.atlas.meta.tiles[iconTile(item)];
    if (!cell) return null;
    const c = h('canvas', { width: 16, height: 16 }) as HTMLCanvasElement;
    const ctx = c.getContext('2d'); if (!ctx) return null;
    const img = this.atlas.image;
    if (img instanceof ImageData) {
      const sub = new ImageData(16, 16);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const o = ((cell[1] * 16 + y) * img.width + cell[0] * 16 + x) * 4;
        sub.data.set(img.data.subarray(o, o + 4), (y * 16 + x) * 4);
      }
      ctx.putImageData(sub, 0, 0);
    } else ctx.drawImage(img as CanvasImageSource, cell[0] * 16, cell[1] * 16, 16, 16, 0, 0, 16, 16);
    // half blocks show their lower half, steps an L
    const shape = item < 256 ? BLOCKS[item]?.shape : undefined;
    if (shape === 'slab') ctx.clearRect(0, 0, 16, 8);
    else if (shape === 'stair') ctx.clearRect(0, 0, 8, 8);
    this.iconCache.set(item, c);
    const copy = h('canvas', { width: 16, height: 16 }) as HTMLCanvasElement;
    copy.getContext('2d')?.drawImage(c, 0, 0);
    return copy;
  }

  /** Air (0-10) shows only while it is below full, i.e. under water. */
  setStats(hp: number, stamina: number, air = 10) {
    this.hp.style.width = `${(hp / 10) * 100}%`;
    this.st.style.width = `${(stamina / 10) * 100}%`;
    this.airBar.hidden = this.airRow.hidden = air >= 10;
    const r = (v: number) => Math.max(0, Math.round(v));
    this.hpRow.title = `체력 ${r(hp)}/10: 0이 되면 쓰러져요. 기력이 넉넉하면 천천히 다시 차요.`;
    this.stRow.title = `기력(배부름) ${r(stamina)}/10: 달리기·캐기로 줄고 음식으로 채워요. 6보다 낮으면 체력이 저절로 안 차요.`;
    this.airRow.title = `숨 ${r(air)}/10: 물속에서 줄어요. 0이 되면 체력이 닳아요.`;
    this.air.style.width = `${(Math.max(0, air) / 10) * 100}%`;
  }
  /** Spectators hold nothing: hide the hotbar and the bars. */
  setPlayVisible(v: boolean) { this.playVisible = v; this.hot.hidden = !v; this.bars.hidden = !v || !this.barsWanted; }
  /** Hides hp/stamina in creative worlds. */
  setBarsWanted(v: boolean) { this.barsWanted = v; this.bars.hidden = !this.playVisible || !v; }
  /** Corner text. Called every frame, but the DOM only changes when the text does, at most 4 times a second. */
  setInfo(lines: string[], now = performance.now()) {
    if (now - this.infoAt < 250) return;
    this.infoAt = now;
    const text = lines.join('\n');
    if (text === this.infoText) return;
    this.infoText = text;
    clear(this.info); lines.forEach((l) => this.info.append(h('div', {}, l)));
  }
  toast(text: string, ms = 2500) {
    this.toastEl?.remove();
    const t = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, text);
    this.root.append(t); this.toastEl = t;
    setTimeout(() => t.remove(), ms);
  }
  /** A small note at the bottom of the screen (low health, stamina or breath). */
  private alertEl = h('div', { class: 'lowalert', role: 'status', 'aria-live': 'polite' });
  private alertTimer: ReturnType<typeof setTimeout> | null = null;
  alert(lines: string[], ms = 6000) {
    if (!lines.length) return;
    if (!this.alertEl.isConnected) this.root.append(this.alertEl);
    clear(this.alertEl); lines.forEach((l) => this.alertEl.append(h('div', {}, l)));
    this.alertEl.classList.add('on');
    if (this.alertTimer) clearTimeout(this.alertTimer);
    this.alertTimer = setTimeout(() => this.alertEl.classList.remove('on'), ms);
  }
  destroy() { this.root.remove(); }
}
