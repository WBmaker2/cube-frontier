import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { PNG } from 'pngjs';

export type AtlasMeta = { tile: number; size: number; tiles: Record<string, [number, number]> };
const TILE = 16;

export function buildAtlas(srcDir: string, outDir: string): AtlasMeta {
  const files = readdirSync(srcDir).filter((f) => f.endsWith('.png')).sort();
  const cols = Math.max(1, Math.ceil(Math.sqrt(files.length)));
  const size = 2 ** Math.ceil(Math.log2(Math.max(cols * TILE, 64)));
  const atlas = new PNG({ width: size, height: size });
  const meta: AtlasMeta = { tile: TILE, size, tiles: {} };
  const perRow = size / TILE;
  files.forEach((f, n) => {
    const png = PNG.sync.read(readFileSync(join(srcDir, f)));
    if (png.width !== TILE || png.height !== TILE) throw new Error(`${f}: tiles must be 16x16, got ${png.width}x${png.height}`);
    const col = n % perRow, row = Math.floor(n / perRow);
    PNG.bitblt(png, atlas, 0, 0, TILE, TILE, col * TILE, row * TILE);
    meta.tiles[basename(f, '.png')] = [col, row];
  });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'atlas.png'), PNG.sync.write(atlas));
  writeFileSync(join(outDir, 'atlas.json'), JSON.stringify(meta));
  return meta;
}

if (process.argv[1]?.endsWith('build-atlas.ts')) {
  const [src = 'assets/raw/tiles', out = 'client/public/assets'] = process.argv.slice(2);
  console.log(buildAtlas(src, out));
}
