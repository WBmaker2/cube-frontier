import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Design §2: first download ≤ 3 MB. Measured as the gzip size of everything in client/dist. */
export const BUDGET_BYTES = 3 * 1024 * 1024;
/** The main menu (index.html's own script, preloads and CSS) must stay light: three.js loads only when a world starts. */
export const MENU_BUDGET_BYTES = 40 * 1024;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

export function sizeBudget(dist: string) {
  const files = walk(dist).map((p) => { const raw = readFileSync(p); return { file: relative(dist, p), raw: raw.length, gzip: gzipSync(raw, { level: 9 }).length }; })
    .sort((a, b) => b.gzip - a.gzip);
  const totalGzip = files.reduce((n, f) => n + f.gzip, 0);
  const html = existsSync(join(dist, 'index.html')) ? readFileSync(join(dist, 'index.html'), 'utf8') : '';
  const menuFiles = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1].split('/').pop()!);
  const menuGzip = files.filter((f) => menuFiles.includes(f.file.split(/[\\/]/).pop()!)).reduce((n, f) => n + f.gzip, 0);
  return { files, totalGzip, menuGzip, ok: totalGzip <= BUDGET_BYTES && menuGzip <= MENU_BUDGET_BYTES };
}

if (process.argv[1]?.endsWith('size-budget.ts')) {
  const r = sizeBudget(process.argv[2] ?? 'client/dist');
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  for (const f of r.files.slice(0, 15)) console.log(`${kb(f.gzip).padStart(10)}  ${f.file}`);
  console.log(`menu gzip ${kb(r.menuGzip)} / budget ${kb(MENU_BUDGET_BYTES)}`);
  console.log(`total gzip ${kb(r.totalGzip)} / budget ${kb(BUDGET_BYTES)} → ${r.ok ? 'OK' : 'OVER BUDGET'}`);
  process.exit(r.ok ? 0 : 1);
}
