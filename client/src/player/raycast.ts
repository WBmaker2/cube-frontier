/** Voxel DDA (Amanatides & Woo). */
export function raycast(origin: number[], dir: number[], maxDist: number, solid: (x: number, y: number, z: number) => boolean):
  { hit: [number, number, number]; face: [number, number, number] } | null {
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
    if (solid(cell[0], cell[1], cell[2])) return { hit: [cell[0], cell[1], cell[2]], face: [face[0] || 0, face[1] || 0, face[2] || 0] };
    const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    t = tMax[a];
    if (t > maxDist) break;
    cell[a] += step[a];
    tMax[a] += tDelta[a];
    face[0] = face[1] = face[2] = 0; face[a] = -step[a];
  }
  return null;
}
