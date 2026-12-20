import * as THREE from 'three';
import { SUBS_X, SUBS_Y, SUBS_Z, subKey } from '@shared/coords';
import type { Template } from '@shared/worldgen';
import { ChunkStore } from '../world/chunkStore';
import { ChunkManager } from '../world/chunkManager';
import { WorkerPool } from '../world/workerPool';
import { ChunkMeshes } from '../render/chunkMeshes';
import type { AtlasMeta } from '../render/atlas';
import type { MeshData } from '../render/mesher';

type MeshRes = { opaque: MeshData; transparent: MeshData };
const NB = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Glue between chunk data, workers and Three.js meshes. */
export class WorldView {
  readonly store = new ChunkStore();
  readonly manager: ChunkManager;
  readonly meshes: ChunkMeshes;
  /** Sub-chunks waiting to be meshed, with their coordinates kept so the per-frame pick needs no string parsing. */
  private dirty = new Map<string, [number, number, number]>();
  private meshing = new Set<string>();
  private version = new Map<string, number>();
  private genPool: WorkerPool<object, { data: Uint8Array }>;
  private meshPool: WorkerPool<object, MeshRes>;
  /** Applied to freshly generated terrain (server deltas, local saves). */
  transform: (cx: number, cy: number, cz: number, data: Uint8Array) => Uint8Array | Promise<Uint8Array> = (_a, _b, _c, d) => d;

  constructor(private seed: number, texture: THREE.Texture, private meta: AtlasMeta, viewDist: number, tileAverages?: Uint8Array | null, private template: Template = 'natural') {
    this.meshes = new ChunkMeshes(texture, meta, tileAverages);
    const cores = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    this.genPool = new WorkerPool(() => new Worker(new URL('../world/genWorker.ts', import.meta.url), { type: 'module' }), cores);
    this.meshPool = new WorkerPool(() => new Worker(new URL('../world/meshWorker.ts', import.meta.url), { type: 'module' }), cores);
    this.manager = new ChunkManager(this.store, {
      viewDist,
      maxInFlight: cores * 2,
      gen: async (cx, cy, cz) => this.transform(cx, cy, cz, (await this.genPool.run({ seed: this.seed, cx, cy, cz, template: this.template })).data),
      onDrop: (cx, cy, cz) => { const k = subKey(cx, cy, cz); this.meshes.remove(k); this.dirty.delete(k); },
    });
    this.store.onChange((cx, cy, cz) => {
      const k = subKey(cx, cy, cz);
      this.dirty.set(k, [cx, cy, cz]);
      this.version.set(k, (this.version.get(k) ?? 0) + 1);
    });
  }

  private ready(cx: number, cy: number, cz: number) {
    for (const [dx, dy, dz] of NB) {
      const x = cx + dx, y = cy + dy, z = cz + dz;
      if (x < 0 || y < 0 || z < 0 || x >= SUBS_X || y >= SUBS_Y || z >= SUBS_Z) continue;
      if (!this.store.hasSub(x, y, z)) return false;
    }
    return true;
  }

  /** Call every frame. */
  update(pos: [number, number, number], budget = 4) {
    this.manager.update(pos);
    if (this.meshing.size >= 6) return;
    // keep only the `budget` nearest ready sub-chunks (no full sort of everything that is dirty)
    const best: { k: string; x: number; y: number; z: number; d: number }[] = [];
    for (const [k, [x, y, z]] of this.dirty) {
      if (this.meshing.has(k)) continue;
      const d = Math.hypot(x * 16 + 8 - pos[0], (y * 16 + 8 - pos[1]) * 0.5, z * 16 + 8 - pos[2]);
      if (best.length === budget && d >= best[best.length - 1].d) continue;
      if (!this.ready(x, y, z)) continue;
      best.push({ k, x, y, z, d }); best.sort((a, b) => a.d - b.d);
      if (best.length > budget) best.pop();
    }
    for (const c of best) this.mesh(c.k, c.x, c.y, c.z);
  }

  private mesh(k: string, cx: number, cy: number, cz: number) {
    const blocks = this.store.getSub(cx, cy, cz);
    this.dirty.delete(k);
    if (!blocks) return;
    if (blocks.every((b) => b === 0)) { this.meshes.remove(k); return; }
    const neighbors = NB.map(([dx, dy, dz]) => this.store.getSub(cx + dx, cy + dy, cz + dz)?.slice() ?? null);
    const heights = new Int16Array(18 * 18);
    for (let z = -1; z <= 16; z++) for (let x = -1; x <= 16; x++) heights[(z + 1) * 18 + (x + 1)] = this.store.heightAt(cx * 16 + x, cz * 16 + z);
    const ver = this.version.get(k);
    this.meshing.add(k);
    const req: any = { blocks: blocks.slice(), neighbors, heights, cy };
    req.meta = this.meta;
    this.meshPool.run(req).then((res) => {
      this.meshing.delete(k);
      if (!this.store.hasSub(cx, cy, cz)) return;
      if (this.version.get(k) !== ver) { this.dirty.set(k, [cx, cy, cz]); return; }
      this.meshes.set(k, cx, cy, cz, res.opaque, res.transparent);
    });
  }

  /** Ends the world: stops the workers and frees GPU memory. */
  dispose() {
    this.genPool.terminate(); this.meshPool.terminate();
    this.meshes.dispose();
    this.dirty.clear(); this.meshing.clear();
  }
}
