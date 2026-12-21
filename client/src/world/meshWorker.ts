import { greedyMesh } from '../render/mesher';
import { makeLightFn } from './lighting';
import type { AtlasMeta } from '../render/atlas';
import { makeTileLookup } from '../render/atlas';

let lookup: ReturnType<typeof makeTileLookup> | null = null;
type Req = { id: number; meta?: AtlasMeta; blocks: Uint8Array; neighbors: (Uint8Array | null)[]; heights: Int16Array; cy: number };

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, meta, blocks, neighbors, heights, cy } = e.data;
  if (meta) lookup = makeTileLookup(meta);
  const light = makeLightFn(blocks, neighbors, cy, heights);
  const m = greedyMesh(blocks, neighbors, light, lookup ?? undefined);
  const t: Transferable[] = [];
  for (const md of [m.opaque, m.transparent]) t.push(md.positions.buffer, md.uvs.buffer, md.tiles.buffer, md.light.buffer, md.ao.buffer, md.indices.buffer);
  (self as unknown as Worker).postMessage({ id, ...m }, t);
};
