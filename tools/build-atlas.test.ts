import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { buildAtlas } from './build-atlas';
import { nearest } from './palette';

function tile(path: string, w = 16, h = 16, rgb = [200, 100, 50]) {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set([...rgb, 255], i * 4);
  writeFileSync(path, PNG.sync.write(p));
}

test('three 16x16 tiles pack into a 64px atlas with 3 entries', () => {
  const src = mkdtempSync(join(tmpdir(), 'tiles-')), out = mkdtempSync(join(tmpdir(), 'atlas-'));
  tile(join(src, 'dirt.png')); tile(join(src, 'moss_top.png')); tile(join(src, 'glass.png'));
  const meta = buildAtlas(src, out);
  expect(meta.size).toBe(64);
  expect(meta.tile).toBe(16);
  expect(Object.keys(meta.tiles).sort()).toEqual(['dirt', 'glass', 'moss_top']);
  const json = JSON.parse(readFileSync(join(out, 'atlas.json'), 'utf8'));
  expect(json).toEqual(meta);
  const png = PNG.sync.read(readFileSync(join(out, 'atlas.png')));
  expect([png.width, png.height]).toEqual([64, 64]);
});

test('non-16x16 tile is rejected', () => {
  const src = mkdtempSync(join(tmpdir(), 'tiles-')), out = mkdtempSync(join(tmpdir(), 'atlas-'));
  tile(join(src, 'bad.png'), 17, 16);
  expect(() => buildAtlas(src, out)).toThrow(/16x16/);
});

test('palette option snaps every pixel to the nearest art-guide colour', async () => {
  const { ART_PALETTE } = await import('./palette');
  const src = mkdtempSync(join(tmpdir(), 'tiles-')), out = mkdtempSync(join(tmpdir(), 'atlas-'));
  tile(join(src, 'odd.png'), 16, 16, [123, 87, 61]);
  buildAtlas(src, out, { palette: ART_PALETTE });
  const png = PNG.sync.read(readFileSync(join(out, 'atlas.png')));
  const px = [...png.data.subarray(0, 3)];
  expect(ART_PALETTE.some((c) => c[0] === px[0] && c[1] === px[1] && c[2] === px[2])).toBe(true);
  expect(ART_PALETTE.length).toBeGreaterThanOrEqual(16);
  expect(ART_PALETTE.length).toBeLessThanOrEqual(36); // 32 + lilac and warm soil added at the user's request
});

test('lilac wool and warm soil keep their colour after snapping', () => {
  expect(nearest([212, 186, 224])).toEqual([210, 184, 222]);
  expect(nearest([150, 95, 58])).toEqual([148, 94, 57]);
});
