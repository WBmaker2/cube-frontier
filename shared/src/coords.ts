export const WORLD_X = 1024;
export const WORLD_Y = 128;
export const WORLD_Z = 1024;
export const SUB = 16;
export const SUBS_X = WORLD_X / SUB;
export const SUBS_Y = WORLD_Y / SUB;
export const SUBS_Z = WORLD_Z / SUB;

export function inWorld(x: number, y: number, z: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) &&
    x >= 0 && x < WORLD_X && y >= 0 && y < WORLD_Y && z >= 0 && z < WORLD_Z;
}

export function subInWorld(cx: number, cy: number, cz: number): boolean {
  return cx >= 0 && cx < SUBS_X && cy >= 0 && cy < SUBS_Y && cz >= 0 && cz < SUBS_Z;
}

export function toSub(x: number, y: number, z: number): { cx: number; cy: number; cz: number; i: number } {
  return { cx: x >> 4, cy: y >> 4, cz: z >> 4, i: ((y & 15) << 8) | ((z & 15) << 4) | (x & 15) };
}

export function fromSub(cx: number, cy: number, cz: number, i: number): [number, number, number] {
  return [(cx << 4) | (i & 15), (cy << 4) | (i >> 8), (cz << 4) | ((i >> 4) & 15)];
}

export function subKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}
