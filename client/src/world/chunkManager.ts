import { SUBS_X, SUBS_Y, SUBS_Z, subKey } from '@shared/coords';
import type { ChunkStore } from './chunkStore';

export interface ChunkManagerOpts {
  viewDist: number;
  gen: (cx: number, cy: number, cz: number) => Promise<Uint8Array>;
  maxInFlight?: number;
  onDrop?: (cx: number, cy: number, cz: number) => void;
}

export class ChunkManager {
  viewDist: number;
  private inFlight = new Set<string>();
  private maxInFlight: number;
  private center: [number, number] = [0, 0];
  constructor(private store: ChunkStore, private opts: ChunkManagerOpts) {
    this.viewDist = clamp(opts.viewDist);
    this.maxInFlight = opts.maxInFlight ?? 4;
  }

  setViewDistance(n: number) { this.viewDist = clamp(n); }

  update(pos: [number, number, number]) {
    const pcx = pos[0] / 16, pcz = pos[2] / 16;
    this.center = [pcx, pcz];
    const r = this.viewDist;
    // drop subs outside view (+1 hysteresis)
    for (const k of [...this.store.keys()]) {
      const [cx, cy, cz] = k.split(',').map(Number);
      if (Math.max(Math.abs(cx + 0.5 - pcx), Math.abs(cz + 0.5 - pcz)) > r + 1.5) {
        this.store.drop(cx, cy, cz);
        this.opts.onDrop?.(cx, cy, cz);
      }
    }
    if (this.inFlight.size >= this.maxInFlight) return;
    const want: [number, number, number, number][] = [];
    const bx = Math.floor(pcx), bz = Math.floor(pcz);
    for (let cz = bz - r; cz <= bz + r; cz++) for (let cx = bx - r; cx <= bx + r; cx++) {
      if (cx < 0 || cz < 0 || cx >= SUBS_X || cz >= SUBS_Z) continue;
      const d = Math.hypot(cx + 0.5 - pcx, cz + 0.5 - pcz);
      if (d > r + 0.75) continue;
      for (let cy = 0; cy < SUBS_Y; cy++) {
        const k = subKey(cx, cy, cz);
        if (this.store.hasSub(cx, cy, cz) || this.inFlight.has(k)) continue;
        // vertical preference: around player's layer first
        want.push([cx, cy, cz, d * 4 + Math.abs(cy - pos[1] / 16)]);
      }
    }
    want.sort((a, b) => a[3] - b[3]);
    for (const [cx, cy, cz] of want) {
      if (this.inFlight.size >= this.maxInFlight) break;
      const k = subKey(cx, cy, cz);
      this.inFlight.add(k);
      this.opts.gen(cx, cy, cz).then((data) => {
        this.inFlight.delete(k);
        const [pcx2, pcz2] = this.center;
        if (Math.max(Math.abs(cx + 0.5 - pcx2), Math.abs(cz + 0.5 - pcz2)) <= this.viewDist + 1.5) this.store.putSub(cx, cy, cz, data);
      }, () => this.inFlight.delete(k));
    }
  }

  get pending() { return this.inFlight.size; }
}

function clamp(n: number) { return Math.max(2, Math.min(8, Math.round(n))); }
