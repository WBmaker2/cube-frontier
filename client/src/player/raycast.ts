import { FULL, type Box } from '@shared/shapes';

export type RayHit = { hit: [number, number, number]; face: [number, number, number]; point: [number, number, number] };

/** Ray against boxes in one cell: the nearest entry within [t0, t1], with the face it enters through. */
function hitBoxes(o: number[], d: number[], cell: number[], boxes: readonly Box[], t0: number, t1: number): { t: number; face: [number, number, number] } | null {
  let best: { t: number; face: [number, number, number] } | null = null;
  for (const q of boxes) {
    let tin = -Infinity, tout = Infinity, axis = -1;
    for (let a = 0; a < 3; a++) {
      const lo = cell[a] + q[a], hi = cell[a] + q[a + 3];
      if (!d[a]) { if (o[a] < lo || o[a] > hi) { tin = Infinity; break; } continue; }
      let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > tin) { tin = ta; axis = a; }
      tout = Math.min(tout, tb);
    }
    if (tin > tout || tout < t0 || tin > t1 || axis < 0) continue;
    const t = Math.max(tin, t0);
    if (!best || t < best.t) { const face: [number, number, number] = [0, 0, 0]; face[axis] = d[axis] > 0 ? -1 : 1; best = { t, face }; }
  }
  return best;
}

/**
 * Voxel DDA (Amanatides & Woo). `solid` says what a cell holds: true for a full cube, boxes for
 * half blocks and steps (the ray must touch one), false/null for nothing.
 */
export function raycast(origin: number[], dir: number[], maxDist: number, solid: (x: number, y: number, z: number) => boolean | readonly Box[] | null): RayHit | null {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (!len) return null;
  const d = dir.map((v) => v / len);
  const cell = origin.map(Math.floor);
  const step = d.map((v) => (v > 0 ? 1 : v < 0 ? -1 : 0));
  const tDelta = d.map((v) => (v ? Math.abs(1 / v) : Infinity));
  const tMax = d.map((v, i) => (v > 0 ? (cell[i] + 1 - origin[i]) / v : v < 0 ? (origin[i] - cell[i]) / -v : Infinity));
  const face: [number, number, number] = [0, 0, 0];
  let t = 0;
  while (t <= maxDist) {
    const c = solid(cell[0], cell[1], cell[2]);
    if (c) {
      const at = (tt: number): [number, number, number] => [origin[0] + d[0] * tt, origin[1] + d[1] * tt, origin[2] + d[2] * tt];
      const hit: [number, number, number] = [cell[0], cell[1], cell[2]];
      if (c === true || c === FULL) return { hit, face: [face[0] || 0, face[1] || 0, face[2] || 0], point: at(t) };
      const h = hitBoxes(origin, d, cell, c, t, Math.min(maxDist, tMax[0], tMax[1], tMax[2]));
      if (h) return { hit, face: h.face, point: at(h.t) };
    }
    const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    t = tMax[a];
    if (t > maxDist) break;
    cell[a] += step[a];
    tMax[a] += tDelta[a];
    face[0] = face[1] = face[2] = 0; face[a] = -step[a];
  }
  return null;
}
