import { Block, BLOCKS } from '@shared/blocks';
import type { LightFn } from '../render/mesher';

const idx = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x;
const OFF = [[16, 0, 0], [-16, 0, 0], [0, 16, 0], [0, -16, 0], [0, 0, 16], [0, 0, -16]];

/** Packed light: sky*16 + block, both 0..15. */
export const packLight = (sky: number, block: number) => sky * 16 + block;
export const unpackLight = (v: number) => ({ sky: Math.floor(v / 16), block: v % 16 });

/**
 * heights: 18×18 column tops (world y) for local x,z in -1..16, row-major by z then x.
 * Sky light is a heightmap test; block light is distance falloff from emitting blocks (no occlusion, cheap).
 */
export function makeLightFn(sub: Uint8Array, neighbors: (Uint8Array | null)[], cy: number, heights: Int16Array): LightFn {
  const sources: [number, number, number, number][] = [];
  const scan = (data: Uint8Array, ox: number, oy: number, oz: number) => {
    for (let i = 0; i < 4096; i++) {
      const l = BLOCKS[data[i] as Block]?.light;
      if (l) sources.push([ox + (i & 15), oy + (i >> 8), oz + ((i >> 4) & 15), l]);
    }
  };
  scan(sub, 0, 0, 0);
  neighbors.forEach((n, k) => n && scan(n, OFF[k][0], OFF[k][1], OFF[k][2]));
  const baseY = cy * 16;
  return (x, y, z) => {
    const h = heights[(z + 1) * 18 + (x + 1)];
    const sky = baseY + y > h ? 15 : 0;
    let block = 0;
    for (const [sx, sy, sz, l] of sources) {
      const v = l - (Math.abs(sx - x) + Math.abs(sy - y) + Math.abs(sz - z));
      if (v > block) block = v;
    }
    return packLight(sky, block);
  };
}
