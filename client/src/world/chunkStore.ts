import { Block, isOpaque } from '@shared/blocks';
import { SUB, SUBS_Y, WORLD_X, WORLD_Z, subKey } from '@shared/coords';

type Listener = (cx: number, cy: number, cz: number) => void;

export class ChunkStore {
  private subs = new Map<string, Uint8Array>();
  private listeners: Listener[] = [];
  private heights = new Int16Array(WORLD_X * WORLD_Z).fill(-1);

  getSub(cx: number, cy: number, cz: number) { return this.subs.get(subKey(cx, cy, cz)); }
  hasSub(cx: number, cy: number, cz: number) { return this.subs.has(subKey(cx, cy, cz)); }
  get size() { return this.subs.size; }
  keys() { return this.subs.keys(); }

  putSub(cx: number, cy: number, cz: number, data: Uint8Array) {
    this.subs.set(subKey(cx, cy, cz), data);
    this.recomputeColumns(cx, cz);
    this.emit(cx, cy, cz);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
      if (this.hasSub(cx + dx, cy + dy, cz + dz)) this.emit(cx + dx, cy + dy, cz + dz);
  }

  drop(cx: number, cy: number, cz: number) {
    if (this.subs.delete(subKey(cx, cy, cz))) this.recomputeColumns(cx, cz);
  }

  get(x: number, y: number, z: number): Block {
    const s = this.subs.get(subKey(x >> 4, y >> 4, z >> 4));
    return s ? (s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] as Block) : Block.Air;
  }

  /** Returns false if the sub isn't loaded. */
  set(x: number, y: number, z: number, b: Block): boolean {
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    const s = this.subs.get(subKey(cx, cy, cz));
    if (!s) return false;
    const i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
    if (s[i] === b) return true;
    s[i] = b;
    this.recomputeColumn(x, z);
    this.emit(cx, cy, cz);
    const lx = x & 15, ly = y & 15, lz = z & 15;
    if (lx === 0) this.emitIf(cx - 1, cy, cz); if (lx === 15) this.emitIf(cx + 1, cy, cz);
    if (ly === 0) this.emitIf(cx, cy - 1, cz); if (ly === 15) this.emitIf(cx, cy + 1, cz);
    if (lz === 0) this.emitIf(cx, cy, cz - 1); if (lz === 15) this.emitIf(cx, cy, cz + 1);
    return true;
  }

  /** Highest opaque y in the column among loaded subs, or -1. */
  heightAt(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= WORLD_X || z >= WORLD_Z) return -1;
    return this.heights[z * WORLD_X + x];
  }

  onChange(cb: Listener) { this.listeners.push(cb); }

  private emitIf(cx: number, cy: number, cz: number) { if (this.hasSub(cx, cy, cz)) this.emit(cx, cy, cz); }
  private emit(cx: number, cy: number, cz: number) { for (const l of this.listeners) l(cx, cy, cz); }

  private recomputeColumns(cx: number, cz: number) {
    for (let lz = 0; lz < SUB; lz++) for (let lx = 0; lx < SUB; lx++) this.recomputeColumn(cx * SUB + lx, cz * SUB + lz);
  }
  private recomputeColumn(x: number, z: number) {
    if (x < 0 || z < 0 || x >= WORLD_X || z >= WORLD_Z) return;
    const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15;
    let h = -1;
    for (let cy = SUBS_Y - 1; cy >= 0 && h < 0; cy--) {
      const s = this.subs.get(subKey(cx, cy, cz));
      if (!s) continue;
      for (let ly = 15; ly >= 0; ly--) if (isOpaque(s[(ly << 8) | (lz << 4) | lx] as Block)) { h = cy * SUB + ly; break; }
    }
    this.heights[z * WORLD_X + x] = h;
  }
}
