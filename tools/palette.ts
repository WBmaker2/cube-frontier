/** Art-guide palette (docs/art-guide.md): 36 colours, all original. Imported tiles are snapped to it. */
export const ART_PALETTE: [number, number, number][] = [
  [122, 86, 62], [96, 66, 48], [86, 150, 96], [120, 182, 104], [60, 136, 110], [40, 96, 80],
  [128, 134, 140], [88, 92, 98], [46, 44, 58], [70, 64, 90], [184, 92, 64], [160, 76, 52],
  [226, 206, 150], [226, 240, 248], [150, 160, 176], [214, 216, 222], [226, 214, 180], [222, 206, 166],
  [110, 58, 44], [176, 92, 64], [214, 128, 70], [222, 196, 180], [60, 120, 230], [250, 214, 120],
  [255, 246, 200], [44, 140, 140], [43, 166, 154], [242, 184, 75], [200, 236, 240], [227, 93, 106],
  [18, 41, 46], [232, 241, 239],
  [148, 94, 57], [131, 81, 49], [210, 184, 222], [171, 144, 192],
];

export function nearest(p: [number, number, number] | number[], pal = ART_PALETTE): [number, number, number] {
  let best = pal[0], bd = Infinity;
  for (const c of pal) { const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
