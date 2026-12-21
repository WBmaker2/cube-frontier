import { Block, BLOCKS } from '@shared/blocks';
import { shapeBoxes } from '@shared/shapes';

const SHAPED: boolean[] = [];
for (const [k, d] of Object.entries(BLOCKS)) SHAPED[Number(k)] = !!d.shape;

/** ao: per vertex 0..3, how open its corner is (3 = nothing around it, 0 = tucked into a corner). */
export type MeshData = { positions: Float32Array; uvs: Float32Array; tiles: Float32Array; light: Float32Array; ao: Float32Array; indices: Uint32Array };
export type TileLookup = (block: Block, face: number) => [number, number]; // atlas cell (col,row)
/** Brightness 0..1 of the cell a face looks into, in local coords (may be -1 or 16). */
export type LightFn = (x: number, y: number, z: number) => number;

const S = 16;
const OPEN = [3, 3, 3, 3];
const idx = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x;
// face dirs: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

class Builder {
  pos: number[] = []; uv: number[] = []; tile: number[] = []; light: number[] = []; ao: number[] = []; ind: number[] = [];
  quad(corners: number[][], w: number, h: number, t: [number, number], l: number, flip: boolean, ao: readonly number[] = OPEN) {
    const base = this.pos.length / 3;
    for (const c of corners) this.pos.push(c[0], c[1], c[2]);
    this.uv.push(0, 0, w, 0, w, h, 0, h);
    for (let i = 0; i < 4; i++) { this.tile.push(t[0], t[1]); this.light.push(l); this.ao.push(ao[i]); }
    // split along the brighter diagonal so the shade blends evenly (no dark streak across the quad)
    const [a, b, c, d] = ao[0] + ao[2] < ao[1] + ao[3] ? [1, 2, 3, 0] : [0, 1, 2, 3];
    if (flip) this.ind.push(base + a, base + c, base + b, base + a, base + d, base + c);
    else this.ind.push(base + a, base + b, base + c, base + a, base + c, base + d);
  }
  done(): MeshData {
    return { positions: new Float32Array(this.pos), uvs: new Float32Array(this.uv), tiles: new Float32Array(this.tile), light: new Float32Array(this.light), ao: new Float32Array(this.ao), indices: new Uint32Array(this.ind) };
  }
}

export function greedyMesh(
  blocks: Uint8Array,
  neighbors: (Uint8Array | null)[],
  lightOf: LightFn = () => 1,
  tileOf: TileLookup = () => [0, 0],
): { opaque: MeshData; transparent: MeshData } {
  const get = (x: number, y: number, z: number): Block => {
    if (x >= 0 && x < S && y >= 0 && y < S && z >= 0 && z < S) return blocks[idx(x, y, z)];
    // only the six face neighbours are known: a cell outside on two axes counts as open
    if ((x < 0 || x >= S ? 1 : 0) + (y < 0 || y >= S ? 1 : 0) + (z < 0 || z >= S ? 1 : 0) > 1) return Block.Air;
    let n: Uint8Array | null = null;
    if (x >= S) { n = neighbors[0]; x -= S; } else if (x < 0) { n = neighbors[1]; x += S; }
    else if (y >= S) { n = neighbors[2]; y -= S; } else if (y < 0) { n = neighbors[3]; y += S; }
    else if (z >= S) { n = neighbors[4]; z -= S; } else if (z < 0) { n = neighbors[5]; z += S; }
    return n ? (n[idx(x, y, z)] as Block) : Block.Air;
  };
  const builders = { opaque: new Builder(), transparent: new Builder() };
  const mask = new Int32Array(S * S);
  const lmask = new Float32Array(S * S);
  const amask = new Int32Array(S * S); // four corner ao values, 2 bits each
  const solidAt = (x: number, y: number, z: number) => (BLOCKS[get(x, y, z)]?.opaque ? 1 : 0);
  const vao = (s1: number, s2: number, c: number) => (s1 && s2 ? 0 : 3 - s1 - s2 - c);

  for (let f = 0; f < 6; f++) {
    const [dx, dy, dz] = DIRS[f];
    const axis = dx ? 0 : dy ? 1 : 2;
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const p = [0, 0, 0];
    for (p[axis] = 0; p[axis] < S; p[axis]++) {
      let n = 0;
      for (p[v] = 0; p[v] < S; p[v]++) for (p[u] = 0; p[u] < S; p[u]++, n++) {
        const b = blocks[idx(p[0], p[1], p[2])] as Block;
        mask[n] = 0;
        if (b === Block.Air || SHAPED[b]) continue; // half blocks and steps are drawn box by box below
        const nb = get(p[0] + dx, p[1] + dy, p[2] + dz);
        const def = BLOCKS[b], ndef = BLOCKS[nb];
        if (ndef?.opaque) continue;
        if (!def.opaque && nb === b) continue;
        const l = lightOf(p[0] + dx, p[1] + dy, p[2] + dz);
        mask[n] = b + 1; lmask[n] = l; amask[n] = 0xff;
        if (def.opaque) {
          // corner shade from the cells around the one this face looks into (in its u/v plane)
          const nx = p[0] + dx, ny = p[1] + dy, nz = p[2] + dz;
          const at = (su: number, sv: number) => { const o = [nx, ny, nz]; o[u] += su; o[v] += sv; return solidAt(o[0], o[1], o[2]); };
          const um = at(-1, 0), up = at(1, 0), vm = at(0, -1), vp = at(0, 1);
          amask[n] = vao(um, vm, at(-1, -1)) | (vao(up, vm, at(1, -1)) << 2) | (vao(up, vp, at(1, 1)) << 4) | (vao(um, vp, at(-1, 1)) << 6);
        }
      }
      // greedy merge on the u×v mask
      n = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; ) {
        const k = mask[n];
        if (!k) { i++; n++; continue; }
        const l = lmask[n], a = amask[n];
        let w = 1;
        while (i + w < S && mask[n + w] === k && lmask[n + w] === l && amask[n + w] === a) w++;
        let h = 1;
        outer: for (; j + h < S; h++) {
          for (let q = 0; q < w; q++) if (mask[n + q + h * S] !== k || lmask[n + q + h * S] !== l || amask[n + q + h * S] !== a) break outer;
        }
        const b = (k - 1) as Block;
        const origin = [0, 0, 0]; origin[axis] = p[axis] + (f % 2 === 0 ? 1 : 0); origin[u] = i; origin[v] = j;
        const du = [0, 0, 0]; du[u] = w; const dv = [0, 0, 0]; dv[v] = h;
        const c0 = origin, c1 = [origin[0] + du[0], origin[1] + du[1], origin[2] + du[2]];
        const c2 = [c1[0] + dv[0], c1[1] + dv[1], c1[2] + dv[2]], c3 = [origin[0] + dv[0], origin[1] + dv[1], origin[2] + dv[2]];
        const target = BLOCKS[b].opaque ? builders.opaque : builders.transparent;
        target.quad([c0, c1, c2, c3], w, h, tileOf(b, f), l, f % 2 === 1, [a & 3, (a >> 2) & 3, (a >> 4) & 3, (a >> 6) & 3]);
        for (let hh = 0; hh < h; hh++) for (let q = 0; q < w; q++) mask[n + q + hh * S] = 0;
        i += w; n += w;
      }
    }
  }
  // half blocks, steps and cross plants, skipping faces flush against an opaque neighbour
  for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const b = blocks[idx(x, y, z)] as Block;
    if (!SHAPED[b]) continue;
    if (BLOCKS[b].shape === 'cross') { // two planes corner to corner, seen from both sides
      const t = tileOf(b, 0), l = lightOf(x, y, z);
      for (const [a0, a1] of [[[x, z], [x + 1, z + 1]], [[x + 1, z], [x, z + 1]]]) {
        const c = [[a0[0], y, a0[1]], [a1[0], y, a1[1]], [a1[0], y + 1, a1[1]], [a0[0], y + 1, a0[1]]];
        builders.transparent.quad(c, 1, 1, t, l, false);
        builders.transparent.quad(c, 1, 1, t, l, true);
      }
      continue;
    }
    const boxes = shapeBoxes(b); if (!boxes) continue;
    for (const q of boxes) for (let f = 0; f < 6; f++) {
      const [dx, dy, dz] = DIRS[f];
      const axis = dx ? 0 : dy ? 1 : 2;
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const positive = f % 2 === 0;
      const onEdge = positive ? q[axis + 3] === 1 : q[axis] === 0;
      if (onEdge && BLOCKS[get(x + dx, y + dy, z + dz)]?.opaque) continue;
      const l = onEdge ? lightOf(x + dx, y + dy, z + dz) : lightOf(x, y, z);
      const cell = [x, y, z];
      const c0 = [0, 0, 0]; c0[axis] = cell[axis] + (positive ? q[axis + 3] : q[axis]); c0[u] = cell[u] + q[u]; c0[v] = cell[v] + q[v];
      const w = q[u + 3] - q[u], h = q[v + 3] - q[v];
      const c1 = [...c0]; c1[u] += w; const c2 = [...c1]; c2[v] += h; const c3 = [...c0]; c3[v] += h;
      builders.opaque.quad([c0, c1, c2, c3], w, h, tileOf(b, f), l, !positive);
    }
  }
  return { opaque: builders.opaque.done(), transparent: builders.transparent.done() };
}
