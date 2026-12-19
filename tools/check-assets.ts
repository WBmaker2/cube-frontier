import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { PNG } from 'pngjs';

export type Issue = { file: string; problem: 'NOT_IN_CREDITS' | 'TILE_NOT_16x16' | 'BAD_PNG' | 'ATLAS_TOO_BIG' | 'MODEL_TOO_BIG' | 'SOUND_TOO_BIG' };
export const LIMITS = { atlas: 256 * 1024, model: 50 * 1024, sound: 30 * 1024 };

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

/** Design §12.2: every raw asset is credited, tiles are 16×16, and size budgets hold. `root` is the repository root. */
export function checkAssets(root: string): Issue[] {
  const issues: Issue[] = [];
  const raw = join(root, 'assets/raw');
  const creditsPath = join(root, 'assets/CREDITS.md');
  const credits = existsSync(creditsPath) ? readFileSync(creditsPath, 'utf8') : '';
  for (const abs of walk(raw).sort()) {
    const rel = relative(raw, abs).split('\\').join('/');
    const file = `assets/raw/${rel}`;
    if (rel.endsWith('.gitkeep') || rel.endsWith('.md')) continue;
    if (!credits.includes(rel)) issues.push({ file, problem: 'NOT_IN_CREDITS' });
    const size = statSync(abs).size, ext = extname(abs).toLowerCase();
    if (rel.startsWith('tiles/') && ext === '.png') {
      try { const p = PNG.sync.read(readFileSync(abs)); if (p.width !== 16 || p.height !== 16) issues.push({ file, problem: 'TILE_NOT_16x16' }); }
      catch { issues.push({ file, problem: 'BAD_PNG' }); }
    }
    if (rel.startsWith('models/') && size > LIMITS.model) issues.push({ file, problem: 'MODEL_TOO_BIG' });
    if (rel.startsWith('sounds/') && size > LIMITS.sound) issues.push({ file, problem: 'SOUND_TOO_BIG' });
  }
  const atlas = join(root, 'client/public/assets/atlas.png');
  if (existsSync(atlas) && statSync(atlas).size > LIMITS.atlas) issues.push({ file: 'client/public/assets/atlas.png', problem: 'ATLAS_TOO_BIG' });
  return issues;
}

if (process.argv[1]?.endsWith('check-assets.ts')) {
  const issues = checkAssets(process.argv[2] ?? '.');
  for (const i of issues) console.error(`${i.problem}: ${i.file}`);
  console.log(issues.length ? `${issues.length} asset issue(s)` : 'assets OK');
  process.exit(issues.length ? 1 : 0);
}
