import { Block } from './blocks';
import { SUB, WORLD_Y, subInWorld } from './coords';
import { createNoise2D, createNoise3D, fbm2 } from './noise';
import { hash3 } from './rng';

export enum Biome { MossPlains, RedCanyon, FrostForest, MushroomMarsh }
export const SEA_LEVEL = 44;
const CRYSTAL_MAX_Y = 40;

type Noises = { h: ReturnType<typeof createNoise2D>; temp: ReturnType<typeof createNoise2D>; wet: ReturnType<typeof createNoise2D>; cave: ReturnType<typeof createNoise3D>; crystal: ReturnType<typeof createNoise3D> };
const cache = new Map<number, Noises>();
function noises(seed: number): Noises {
  let n = cache.get(seed);
  if (!n) {
    n = { h: createNoise2D(seed), temp: createNoise2D(seed + 1), wet: createNoise2D(seed + 2), cave: createNoise3D(seed + 3), crystal: createNoise3D(seed + 4) };
    if (cache.size > 8) cache.clear();
    cache.set(seed, n);
  }
  return n;
}

export function biomeAt(seed: number, x: number, z: number): Biome {
  const n = noises(seed);
  const t = fbm2(n.temp, x, z, 2, 1 / 300), w = fbm2(n.wet, x, z, 2, 1 / 260);
  if (t < -0.25) return Biome.FrostForest;
  if (t > 0.25) return w > 0 ? Biome.MushroomMarsh : Biome.RedCanyon;
  return w > 0.3 ? Biome.MushroomMarsh : Biome.MossPlains;
}

const BASE: Record<Biome, [number, number]> = {
  [Biome.MossPlains]: [52, 10], [Biome.RedCanyon]: [60, 28], [Biome.FrostForest]: [56, 16], [Biome.MushroomMarsh]: [45, 5],
};

export function heightAt(seed: number, x: number, z: number): number {
  const n = noises(seed);
  // Blend biome parameters by sampling the temp field smoothly to avoid cliffs at biome edges.
  const b = biomeAt(seed, x, z);
  const [base, amp] = BASE[b];
  const h = base + fbm2(n.h, x, z, 4, 1 / 128) * amp;
  return Math.max(10, Math.min(110, Math.round(h)));
}

function topBlock(b: Biome, h: number): [Block, Block] {
  if (h <= SEA_LEVEL + 1) return [Block.Sand, Block.Sand];
  switch (b) {
    case Biome.RedCanyon: return [Block.RedSandstone, Block.RedSandstone];
    case Biome.FrostForest: return [Block.FrostSnow, Block.Dirt];
    case Biome.MushroomMarsh: return [Block.Clay, Block.Dirt];
    default: return [Block.MossDirt, Block.Dirt];
  }
}

function treeAt(seed: number, x: number, z: number, b: Biome): { log: Block; height: number } | null {
  if (b === Biome.RedCanyon) return null;
  const chance = b === Biome.FrostForest ? 0.02 : b === Biome.MossPlains ? 0.006 : 0.004;
  if (hash3(seed, x, 7777, z) >= chance) return null;
  return { log: b === Biome.FrostForest ? Block.RedMapleLog : Block.SilverBirchLog, height: 4 + Math.floor(hash3(seed, x, 31, z) * 3) };
}

/** What grows on the ground of a land column (the trunk of a tree is put over it later). */
function surfacePlant(seed: number, x: number, z: number, b: Biome): Block {
  switch (b) {
    case Biome.MushroomMarsh:
      if (hash3(seed, x, 555, z) < 0.03) return Block.LanternShroom;
      return hash3(seed, x, 777, z) < 0.03 ? Block.MarshCapPlant : Block.Air;
    case Biome.MossPlains:
      if (hash3(seed, x, 888, z) < 0.004) return Block.BerryBush;
      return hash3(seed, x, 999, z) < 0.08 ? Block.GrassTuft : Block.Air;
    case Biome.FrostForest:
      return hash3(seed, x, 888, z) < 0.004 ? Block.BerryBush : Block.Air;
    default: return Block.Air;
  }
}

/** World shapes: generated landscape, or flat ground for lessons. */
export type Template = 'natural' | 'flat';
/** Top (grass) layer of a flat world. */
export const FLAT_Y = 40;

function flatSub(cy: number, out: Uint8Array) {
  for (let ly = 0; ly < SUB; ly++) {
    const y = cy * SUB + ly;
    const b = y === 0 ? Block.Deepstone : y < FLAT_Y - 3 ? Block.Greystone : y < FLAT_Y ? Block.Dirt : y === FLAT_Y ? Block.MossDirt : Block.Air;
    if (b !== Block.Air) out.fill(b, ly << 8, (ly + 1) << 8);
  }
  return out;
}

export function generateSub(seed: number, cx: number, cy: number, cz: number, template: Template = 'natural'): Uint8Array {
  const out = new Uint8Array(SUB * SUB * SUB);
  if (!subInWorld(cx, cy, cz)) return out;
  if (template === 'flat') return flatSub(cy, out);
  const n = noises(seed);
  const x0 = cx * SUB, y0 = cy * SUB, z0 = cz * SUB;
  const heights = new Int16Array(256), biomes = new Uint8Array(256);
  for (let lz = 0; lz < SUB; lz++) for (let lx = 0; lx < SUB; lx++) {
    const b = biomeAt(seed, x0 + lx, z0 + lz);
    biomes[lz * 16 + lx] = b;
    heights[lz * 16 + lx] = heightAt(seed, x0 + lx, z0 + lz);
  }
  for (let ly = 0; ly < SUB; ly++) {
    const y = y0 + ly;
    for (let lz = 0; lz < SUB; lz++) for (let lx = 0; lx < SUB; lx++) {
      const x = x0 + lx, z = z0 + lz, col = lz * 16 + lx;
      const h = heights[col], biome = biomes[col] as Biome;
      const i = (ly << 8) | (lz << 4) | lx;
      let b = Block.Air;
      if (y === 0) b = Block.Deepstone;
      else if (y <= h) {
        const [top, under] = topBlock(biome, h);
        b = y === h ? top : y > h - 4 ? under : Block.Greystone;
        if (b === Block.Greystone) {
          const r = hash3(seed, x, y, z);
          if (y < 20 && r < 0.003) b = Block.SapphireVein;
          else if (y < 45 && r < 0.008) b = Block.IronVein;
          else if (y < 70 && r < 0.014) b = Block.CopperVein;
        }
        // caves (not through the surface layer near sea, not at y<3)
        if (y > 3 && y < h - 2) {
          const c = n.cave(x / 24, y / 16, z / 24);
          if (c > 0.55) {
            b = Block.Air;
            if (y < CRYSTAL_MAX_Y && n.crystal(x / 40, y / 40, z / 40) > 0.45 && hash3(seed, x, y, z ^ 99) < 0.04) b = Block.Glowstone;
            else if (y < 10 && hash3(seed, x, y, z ^ 5) < 0.3) b = Block.BoilingMud;
          }
        }
      } else if (y <= SEA_LEVEL) {
        b = Block.Water;
      } else if (y === h + 1 && h > SEA_LEVEL + 1) {
        b = surfacePlant(seed, x, z, biome);
      }
      out[i] = b;
    }
  }
  // Trees: scan columns in this sub plus a 2-block margin so leaves crossing borders match.
  for (let wz = z0 - 2; wz < z0 + SUB + 2; wz++) for (let wx = x0 - 2; wx < x0 + SUB + 2; wx++) {
    const b = biomeAt(seed, wx, wz);
    const tr = treeAt(seed, wx, wz, b);
    if (!tr) continue;
    const h = heightAt(seed, wx, wz);
    if (h <= SEA_LEVEL + 1) continue;
    const top = h + tr.height;
    const put = (x: number, y: number, z: number, blk: Block, onlyAir: boolean) => {
      if (x < x0 || x >= x0 + SUB || y < y0 || y >= y0 + SUB || z < z0 || z >= z0 + SUB || y >= WORLD_Y) return;
      const i = ((y - y0) << 8) | ((z - z0) << 4) | (x - x0);
      if (onlyAir && out[i] !== Block.Air) return;
      out[i] = blk;
    };
    for (let y = h + 1; y <= top; y++) put(wx, y, wz, tr.log, false);
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy >= 0 ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && hash3(seed, wx + dx, top + dy, wz + dz) < 0.5) continue;
        put(wx + dx, top + dy, wz + dz, Block.Leaves, true);
      }
    }
  }
  return out;
}

export function spawnPoint(seed: number, template: Template = 'natural'): [number, number, number] {
  if (template === 'flat') return [512.5, FLAT_Y + 1, 512.5];
  for (let r = 0; r < 200; r++) {
    for (let a = 0; a < Math.max(1, r * 4); a++) {
      const ang = (a / Math.max(1, r * 4)) * Math.PI * 2;
      const x = Math.floor(512 + Math.cos(ang) * r), z = Math.floor(512 + Math.sin(ang) * r);
      const h = heightAt(seed, x, z);
      if (h <= SEA_LEVEL + 1) continue;
      if (treeAt(seed, x, z, biomeAt(seed, x, z))) continue;
      const sub = generateSub(seed, x >> 4, (h + 1) >> 4, z >> 4);
      const sub2 = generateSub(seed, x >> 4, (h + 2) >> 4, z >> 4);
      const at = (s: Uint8Array, y: number) => s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)];
      if (at(sub, h + 1) === Block.Air && at(sub2, h + 2) === Block.Air) return [x + 0.5, h + 1, z + 0.5];
    }
  }
  return [512.5, 100, 512.5];
}
