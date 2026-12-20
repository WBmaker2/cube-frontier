import { Block } from '@shared/blocks';
import { SUB, subKey } from '@shared/coords';
import type { ChunkStore } from '../world/chunkStore';
import type { AtlasMeta } from '../render/atlas';
import { tileName } from '../render/tiles';
import { h } from './dom';

/** Things worth a pin on the map: the three workshop stations, signs (their words name places) and your soul chest. */
export type MarkerKind = 'anvil' | 'smelter' | 'altar' | 'sign' | 'soul';
const MARKER_OF = new Map<number, MarkerKind>([
  [Block.WorkshopAnvil, 'anvil'], [Block.SmelterPot, 'smelter'], [Block.CrystalAltar, 'altar'], [Block.Sign, 'sign'], [Block.SoulChest, 'soul'],
]);
export function markerKind(b: number): MarkerKind | null { return MARKER_OF.get(b) ?? null; }
export type Marker = { x: number; y: number; z: number; kind: MarkerKind };

/** Map sizes in canvas pixels across; both show the same 128 blocks around the player (the big one at 2 px a block), or hidden. */
export const MAP_SIZES = { small: 128, big: 256 } as const;
export const MAP_BLOCKS = 128;
export type MapSize = keyof typeof MAP_SIZES | 'off';
export function nextMapSize(s: MapSize): MapSize { return s === 'small' ? 'big' : s === 'big' ? 'off' : 'small'; }

/** Brightens a column higher than the one to its north and darkens a lower one, so hills read as hills. */
export function shade(rgb: [number, number, number], dh: number): [number, number, number] {
  const f = dh > 0 ? 1.15 : dh < 0 ? 0.8 : 1;
  return [Math.min(255, Math.round(rgb[0] * f)), Math.min(255, Math.round(rgb[1] * f)), Math.min(255, Math.round(rgb[2] * f))];
}

/** Turns world (x, z) into map pixels around the player at the centre; north (-z) is up. */
export function toMap(px: number, pz: number, x: number, z: number, size: number): [number, number] {
  return [size / 2 + (x - px), size / 2 + (z - pz)];
}

/** Keeps the positions of marker blocks, rescanning a 16³ section only when it loads or changes. */
export class MarkerIndex {
  private bySub = new Map<string, Marker[]>();
  private dirty = new Set<string>();
  private coords = new Map<string, [number, number, number]>();
  constructor(private store: ChunkStore) {
    store.onChange((cx, cy, cz) => { const k = subKey(cx, cy, cz); this.dirty.add(k); this.coords.set(k, [cx, cy, cz]); });
    for (const k of store.keys()) { const [cx, cy, cz] = k.split(',').map(Number); this.dirty.add(k); this.coords.set(k, [cx, cy, cz]); }
  }
  /** Rescans up to `budget` changed sections; drops sections that were unloaded. */
  refresh(budget = 300) {
    let n = 0;
    for (const k of this.dirty) {
      if (n++ >= budget) break;
      this.dirty.delete(k);
      const [cx, cy, cz] = this.coords.get(k)!;
      const s = this.store.getSub(cx, cy, cz);
      const found: Marker[] = [];
      if (s) for (let i = 0; i < s.length; i++) {
        const kind = s[i] ? MARKER_OF.get(s[i]) : undefined;
        if (kind) found.push({ x: cx * SUB + (i & 15), y: cy * SUB + (i >> 8), z: cz * SUB + ((i >> 4) & 15), kind });
      }
      if (found.length) this.bySub.set(k, found); else this.bySub.delete(k);
    }
    for (const [k, list] of this.bySub) {
      const m = list[0];
      if (!this.store.hasSub(m.x >> 4, m.y >> 4, m.z >> 4)) this.bySub.delete(k);
    }
  }
  near(x: number, z: number, r: number): Marker[] {
    const out: Marker[] = [];
    for (const list of this.bySub.values()) for (const m of list) if (Math.abs(m.x - x) <= r && Math.abs(m.z - z) <= r) out.push(m);
    return out;
  }
}

/** Top colour of a block from the atlas average, cached per block. */
export class BlockColors {
  private cache = new Map<number, [number, number, number]>();
  constructor(private meta: AtlasMeta, private avg: Uint8Array | null) {}
  of(b: number): [number, number, number] {
    let c = this.cache.get(b);
    if (c) return c;
    c = [128, 128, 128];
    const cell = this.meta.tiles[tileName(b as Block, 2)];
    if (cell && this.avg) {
      const n = this.meta.size / this.meta.tile, o = (cell[1] * n + cell[0]) * 4;
      c = [this.avg[o], this.avg[o + 1], this.avg[o + 2]];
    }
    if (b === Block.Water) c = [52, 104, 160];
    this.cache.set(b, c);
    return c;
  }
}

const ICON: Record<MarkerKind, { fill: string; label: string }> = {
  anvil: { fill: '#e0a050', label: '모루' }, smelter: { fill: '#e06a4a', label: '항아리' }, altar: { fill: '#b48cf0', label: '제단' },
  sign: { fill: '#f1ece2', label: '' }, soul: { fill: '#7fd6e6', label: '영혼 상자' },
};

export type MinimapSource = {
  store: ChunkStore; meta: AtlasMeta; avg: Uint8Array | null;
  player: () => { x: number; z: number; yaw: number };
  friends: () => { x: number; z: number; name: string }[];
  signText: (x: number, y: number, z: number) => string;
};

/**
 * A north-up map in the top-right corner: terrain from the loaded world, me as a yellow arrow, friends as dots,
 * workshops (anvil, smelter pot, altar) as coloured pins and signs with their words, so a class can name its village.
 * Click (or the map key) makes it bigger; the key also hides it.
 */
export class Minimap {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private img: ImageData | null = null;
  private terrain: HTMLCanvasElement = h('canvas', { width: MAP_BLOCKS, height: MAP_BLOCKS }) as HTMLCanvasElement;
  private markers: MarkerIndex;
  private colors: BlockColors;
  private size: MapSize = 'small';
  private timer: ReturnType<typeof setInterval>;

  constructor(parent: HTMLElement, private src: MinimapSource) {
    this.el = h('canvas', { class: 'minimap', role: 'img', 'aria-label': '미니맵', title: '미니맵 (누르면 커지거나 작아져요)' }) as HTMLCanvasElement;
    this.el.addEventListener('click', (e) => { e.stopPropagation(); this.setSize(this.size === 'big' ? 'small' : 'big'); });
    this.ctx = this.el.getContext('2d');
    this.markers = new MarkerIndex(src.store);
    this.colors = new BlockColors(src.meta, src.avg);
    parent.prepend(this.el); // first, so panels and cards opened later cover it
    this.setSize('small');
    this.timer = setInterval(() => { if (!this.el.isConnected) { clearInterval(this.timer); return; } this.draw(); }, 400);
  }

  get mapSize() { return this.size; }
  cycle() { this.setSize(nextMapSize(this.size)); }
  setSize(s: MapSize) {
    this.size = s;
    this.el.hidden = s === 'off';
    const px = s === 'off' ? 0 : MAP_SIZES[s];
    document.documentElement.style.setProperty('--mapsz', `${px}px`);
    if (px) { this.el.width = px; this.el.height = px; this.img ??= this.ctx?.createImageData(MAP_BLOCKS, MAP_BLOCKS) ?? null; this.draw(); }
  }
  dispose() { clearInterval(this.timer); this.el.remove(); document.documentElement.style.removeProperty('--mapsz'); }

  // the last section read: neighbouring columns mostly share one, which saves a map lookup per block
  private lx = NaN; private ly = NaN; private lz = NaN; private lastSub: Uint8Array | undefined;
  private get(x: number, y: number, z: number): number {
    if (y < 0) return Block.Air;
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    if (cx !== this.lx || cy !== this.ly || cz !== this.lz) { this.lx = cx; this.ly = cy; this.lz = cz; this.lastSub = this.src.store.getSub(cx, cy, cz); }
    const s = this.lastSub;
    return s ? s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : Block.Air;
  }

  /** Terrain colour of one column (dark where nothing is loaded). */
  private column(x: number, z: number, out: Uint8ClampedArray, o: number) {
    const st = this, hgt = this.src.store.heightAt(x, z);
    if (hgt < 0) { out[o] = 20; out[o + 1] = 26; out[o + 2] = 28; out[o + 3] = 255; return; }
    let top = st.get(x, hgt, z), y = hgt;
    // leaves (not opaque) sit over the trunk: show the treetops
    for (let dy = 1; dy <= 6; dy++) if (st.get(x, hgt + dy, z) === Block.Leaves) { top = Block.Leaves; y = hgt + dy; }
    let c = this.colors.of(top);
    if (top !== Block.Leaves && st.get(x, hgt + 1, z) === Block.Water) {
      let d = 1; while (d < 8 && st.get(x, hgt + d + 1, z) === Block.Water) d++;
      const w = this.colors.of(Block.Water), k = Math.min(1, 0.45 + d * 0.08);
      c = [c[0] * (1 - k) + w[0] * k, c[1] * (1 - k) + w[1] * k, c[2] * (1 - k) + w[2] * k];
    } else c = shade(c, y - Math.max(0, this.src.store.heightAt(x, z - 1)));
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }

  draw() {
    this.lx = NaN; // sections may have changed since the last draw
    const ctx = this.ctx, img = this.img;
    if (!ctx || !img || this.size === 'off') return;
    const S = MAP_SIZES[this.size], B = MAP_BLOCKS, k = S / B, me = this.src.player();
    const ox = Math.floor(me.x) - B / 2, oz = Math.floor(me.z) - B / 2;
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) this.column(ox + i, oz + j, img.data, (j * B + i) * 4);
    const tctx = this.terrain.getContext('2d');
    if (!tctx) return;
    tctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.terrain, 0, 0, S, S);
    this.markers.refresh();
    const at = (x: number, z: number): [number, number] => { const [mx, my] = toMap(Math.floor(me.x), Math.floor(me.z), x, z, B); return [mx * k, my * k]; };
    ctx.font = `bold ${this.size === 'big' ? 11 : 10}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    const label = (t: string, x: number, y: number) => {
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(t, x, y);
      ctx.fillStyle = '#fff'; ctx.fillText(t, x, y);
    };
    for (const m of this.markers.near(me.x, me.z, B / 2)) {
      const [x, y] = at(m.x + 0.5, m.z + 0.5), icon = ICON[m.kind];
      ctx.fillStyle = icon.fill; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (m.kind === 'sign') ctx.rect(x - 2.5, y - 2.5, 5, 5); else ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      const text = m.kind === 'sign' ? this.src.signText(m.x, m.y, m.z).slice(0, this.size === 'big' ? 14 : 8) : this.size === 'big' ? icon.label : '';
      if (text) label(text, x, y - 6);
    }
    for (const f of this.src.friends()) {
      const [x, y] = at(f.x, f.z);
      if (x < 0 || y < 0 || x > S || y > S) continue;
      ctx.fillStyle = '#7fd0ff'; ctx.strokeStyle = '#0d2733'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (this.size === 'big') label(f.name, x, y - 6);
    }
    // me: a yellow arrow pointing where I look (forward is (-sin yaw, -cos yaw) in x/z)
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(-me.yaw);
    ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    label('북', S / 2, 11);
  }
}
