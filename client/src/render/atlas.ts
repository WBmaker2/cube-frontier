import type { Block } from '@shared/blocks';
import { mulberry32 } from '@shared/rng';
import { ALL_TILE_NAMES, tileName } from './tiles';
import type { TileLookup } from './mesher';

export type AtlasMeta = { tile: number; size: number; tiles: Record<string, [number, number]> };
export type Atlas = { meta: AtlasMeta; pixels: Uint8ClampedArray<ArrayBuffer> };

type RGB = [number, number, number];
type Style =
  | { k: 'noise'; c: RGB; v?: number }
  | { k: 'speck'; c: RGB; s: RGB; p: number }
  | { k: 'side'; top: RGB; c: RGB }
  | { k: 'rings'; c: RGB; r: RGB }
  | { k: 'bark'; c: RGB; s: RGB }
  | { k: 'planks'; c: RGB }
  | { k: 'glass'; c: RGB }
  | { k: 'leaves'; c: RGB }
  | { k: 'box'; c: RGB; e: RGB };

// Original palette (teal / amber theme, design §8). Not derived from any other game's textures.
const STYLES: Record<string, Style> = {
  dirt: { k: 'noise', c: [122, 86, 62] },
  moss_top: { k: 'speck', c: [86, 150, 96], s: [120, 182, 104], p: 0.25 },
  moss_side: { k: 'side', top: [86, 150, 96], c: [122, 86, 62] },
  greystone: { k: 'noise', c: [128, 134, 140], v: 18 },
  cobble: { k: 'speck', c: [112, 118, 124], s: [88, 92, 98], p: 0.35 },
  deepstone: { k: 'speck', c: [46, 44, 58], s: [70, 64, 90], p: 0.2 },
  red_sandstone: { k: 'bark', c: [184, 92, 64], s: [160, 76, 52] },
  red_sandstone_top: { k: 'noise', c: [190, 100, 70] },
  sand: { k: 'noise', c: [226, 206, 150], v: 10 },
  frost_top: { k: 'noise', c: [226, 240, 248], v: 8 },
  frost_side: { k: 'side', top: [226, 240, 248], c: [122, 86, 62] },
  clay: { k: 'noise', c: [150, 160, 176], v: 8 },
  birch_log: { k: 'bark', c: [214, 216, 222], s: [120, 124, 140] },
  birch_log_top: { k: 'rings', c: [226, 214, 180], r: [190, 176, 140] },
  birch_plank: { k: 'planks', c: [222, 206, 166] },
  maple_log: { k: 'bark', c: [110, 58, 44], s: [80, 40, 30] },
  maple_log_top: { k: 'rings', c: [196, 120, 90], r: [150, 80, 60] },
  maple_plank: { k: 'planks', c: [176, 92, 64] },
  leaves: { k: 'leaves', c: [60, 136, 110] },
  copper_vein: { k: 'speck', c: [128, 134, 140], s: [214, 128, 70], p: 0.18 },
  iron_vein: { k: 'speck', c: [128, 134, 140], s: [222, 196, 180], p: 0.18 },
  sapphire_vein: { k: 'speck', c: [128, 134, 140], s: [60, 120, 230], p: 0.16 },
  glowstone: { k: 'speck', c: [250, 214, 120], s: [255, 246, 200], p: 0.4 },
  anvil_top: { k: 'box', c: [90, 100, 110], e: [60, 66, 74] },
  anvil_side: { k: 'box', c: [150, 110, 76], e: [90, 100, 110] },
  smelter_top: { k: 'box', c: [70, 60, 56], e: [230, 120, 50] },
  smelter_side: { k: 'box', c: [150, 96, 70], e: [110, 70, 50] },
  chest_top: { k: 'box', c: [44, 140, 140], e: [30, 96, 96] },
  chest_side: { k: 'box', c: [44, 140, 140], e: [230, 170, 60] },
  glass: { k: 'glass', c: [200, 236, 240] },
  lantern_shroom: { k: 'speck', c: [240, 170, 70], s: [255, 230, 150], p: 0.3 },
  ladder: { k: 'planks', c: [176, 140, 96] },
  door: { k: 'box', c: [176, 140, 96], e: [120, 90, 60] },
  boiling_mud: { k: 'speck', c: [120, 70, 50], s: [230, 120, 60], p: 0.2 },
  water: { k: 'glass', c: [60, 130, 200] },
  soul_chest: { k: 'box', c: [150, 120, 220], e: [230, 220, 255] },
  altar_top: { k: 'speck', c: [120, 200, 220], s: [230, 250, 255], p: 0.3 },
  altar_side: { k: 'box', c: [100, 104, 120], e: [120, 200, 220] },
  wool: { k: 'noise', c: [236, 232, 222], v: 6 },
  missing: { k: 'box', c: [255, 0, 200], e: [0, 0, 0] },
};

function hashName(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

function paint(px: Uint8ClampedArray, size: number, col: number, row: number, name: string) {
  const st = STYLES[name] ?? STYLES.missing;
  const r = mulberry32(hashName(name));
  const set = (x: number, y: number, c: RGB, a = 255, jitter = 0) => {
    const j = jitter ? (r() - 0.5) * jitter : 0;
    const o = ((row * 16 + y) * size + col * 16 + x) * 4;
    px[o] = c[0] + j; px[o + 1] = c[1] + j; px[o + 2] = c[2] + j; px[o + 3] = a;
  };
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    switch (st.k) {
      case 'noise': set(x, y, st.c, 255, st.v ?? 14); break;
      case 'speck': set(x, y, r() < st.p ? st.s : st.c, 255, 10); break;
      case 'side': set(x, y, y < 4 + (r() < 0.4 ? 1 : 0) ? st.top : st.c, 255, 12); break;
      case 'rings': { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); set(x, y, Math.floor(d) % 3 === 0 ? st.r : st.c, 255, 8); break; }
      case 'bark': set(x, y, x % 5 === 0 || r() < 0.08 ? st.s : st.c, 255, 10); break;
      case 'planks': set(x, y, y % 4 === 3 || (x === ((y >> 2) * 5) % 16) ? [st.c[0] * 0.7, st.c[1] * 0.7, st.c[2] * 0.7] : st.c, 255, 8); break;
      case 'glass': { const edge = x === 0 || y === 0 || x === 15 || y === 15; set(x, y, st.c, edge ? 230 : 70); break; }
      case 'leaves': set(x, y, st.c, r() < 0.22 ? 0 : 255, 30); break;
      case 'box': { const edge = x < 2 || y < 2 || x > 13 || y > 13; set(x, y, edge ? st.e : st.c, 255, 8); break; }
    }
  }
}

let cached: Atlas | null = null;
export function proceduralAtlas(): Atlas {
  if (cached) return { meta: cached.meta, pixels: new Uint8ClampedArray(cached.pixels) };
  const names = ALL_TILE_NAMES;
  const perRow = Math.ceil(Math.sqrt(names.length));
  const size = 2 ** Math.ceil(Math.log2(perRow * 16));
  const per = size / 16;
  const pixels = new Uint8ClampedArray(size * size * 4);
  const meta: AtlasMeta = { tile: 16, size, tiles: {} };
  names.forEach((n, i) => { const c = i % per, r = Math.floor(i / per); meta.tiles[n] = [c, r]; paint(pixels, size, c, r, n); });
  cached = { meta, pixels };
  return { meta, pixels: new Uint8ClampedArray(pixels) };
}

export function makeTileLookup(meta: AtlasMeta): TileLookup {
  const missing = meta.tiles['missing'] ?? [0, 0];
  return (block: Block, face: number) => meta.tiles[tileName(block, face)] ?? missing;
}

/** Loads the built atlas (assets/atlas.json + atlas.png) if present, else the procedural one. */
export async function loadAtlas(base: string): Promise<{ meta: AtlasMeta; image: TexImageSource | ImageData }> {
  try {
    const res = await fetch(base + 'assets/atlas.json');
    if (res.ok) {
      const meta = (await res.json()) as AtlasMeta;
      const missingTiles = ALL_TILE_NAMES.filter((n) => !meta.tiles[n]);
      if (missingTiles.length === 0) {
        const img = new Image(); img.src = base + 'assets/atlas.png'; await img.decode();
        return { meta, image: img };
      }
    }
  } catch { /* fall back */ }
  const a = proceduralAtlas();
  return { meta: a.meta, image: new ImageData(a.pixels, a.meta.size, a.meta.size) };
}

/**
 * One averaged colour per atlas tile (a tiles×tiles RGBA image). Far-away faces fade to this colour so
 * 16×16 pixel textures do not shimmer or sparkle when many texels fall into one screen pixel.
 * RGB is averaged over the visible (alpha ≥ 128) texels. Alpha says whether the tile may turn solid in the
 * distance: 255 for cut-out tiles that are mostly filled (leaves, every opaque tile), 0 for see-through ones
 * (glass with a thin frame, half-transparent water), which keep their own alpha at any distance.
 */
export function averageTiles(px: ArrayLike<number>, size: number, tile: number): Uint8Array {
  const n = size / tile, out = new Uint8Array(n * n * 4);
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
    let r = 0, g = 0, b = 0, vis = 0, partial = false;
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const o = ((ty * tile + y) * size + tx * tile + x) * 4, a = px[o + 3];
      if (a > 16 && a < 240) partial = true;
      if (a < 128) continue;
      r += px[o]; g += px[o + 1]; b += px[o + 2]; vis++;
    }
    const o = (ty * n + tx) * 4;
    if (vis) { out[o] = Math.round(r / vis); out[o + 1] = Math.round(g / vis); out[o + 2] = Math.round(b / vis); }
    out[o + 3] = !partial && vis * 2 >= tile * tile ? 255 : 0;
  }
  return out;
}

/** Reads an atlas image's pixels (Image/ImageBitmap via a canvas, or ImageData as is). Null where no 2D canvas exists. */
export function atlasPixels(img: TexImageSource | ImageData, size: number): ArrayLike<number> | null {
  if (img instanceof ImageData) return img.data;
  try {
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
    ctx.drawImage(img as CanvasImageSource, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  } catch { return null; }
}
