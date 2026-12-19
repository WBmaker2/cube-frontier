import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { checkAssets } from './check-assets';

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'assets-'));
  for (const d of ['assets/raw/tiles', 'assets/raw/models', 'assets/raw/sounds', 'client/public/assets']) mkdirSync(join(root, d), { recursive: true });
  return root;
}
function png(path: string, w = 16, h = 16) { const p = new PNG({ width: w, height: h }); p.data.fill(255); writeFileSync(path, PNG.sync.write(p)); }
const credits = (root: string, files: string[]) => writeFileSync(join(root, 'assets/CREDITS.md'), '# Credits\n\n| 파일 | 도구 |\n|---|---|\n' + files.map((f) => `| ${f} | Codex Image |`).join('\n') + '\n');

test('a clean asset folder has no issues', () => {
  const r = repo();
  png(join(r, 'assets/raw/tiles/dirt.png'));
  credits(r, ['tiles/dirt.png']);
  expect(checkAssets(r)).toEqual([]);
});

test('files missing from CREDITS.md are reported', () => {
  const r = repo();
  png(join(r, 'assets/raw/tiles/dirt.png')); png(join(r, 'assets/raw/tiles/sand.png'));
  credits(r, ['tiles/dirt.png']);
  expect(checkAssets(r)).toEqual([{ file: 'assets/raw/tiles/sand.png', problem: 'NOT_IN_CREDITS' }]);
});

test('tiles must be 16x16', () => {
  const r = repo();
  png(join(r, 'assets/raw/tiles/wide.png'), 17, 16);
  credits(r, ['tiles/wide.png']);
  expect(checkAssets(r)).toEqual([{ file: 'assets/raw/tiles/wide.png', problem: 'TILE_NOT_16x16' }]);
});

test('size limits: atlas 256KB, model 50KB, sound 30KB', () => {
  const r = repo();
  writeFileSync(join(r, 'client/public/assets/atlas.png'), Buffer.alloc(300 * 1024));
  writeFileSync(join(r, 'assets/raw/models/sheep.glb'), Buffer.alloc(51 * 1024));
  writeFileSync(join(r, 'assets/raw/sounds/break.ogg'), Buffer.alloc(31 * 1024));
  credits(r, ['models/sheep.glb', 'sounds/break.ogg']);
  expect(checkAssets(r).map((i) => i.problem).sort()).toEqual(['ATLAS_TOO_BIG', 'MODEL_TOO_BIG', 'SOUND_TOO_BIG']);
});
