import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Design §2: first download ≤ 3 MB. Measured as the gzip size of everything in client/dist. */
export const BUDGET_BYTES = 3 * 1024 * 1024;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

export function sizeBudget(dist: string) {
  const files = walk(dist).map((p) => { const raw = readFileSync(p); return { file: relative(dist, p), raw: raw.length, gzip: gzipSync(raw, { level: 9 }).length }; })
    .sort((a, b) => b.gzip - a.gzip);
  const totalGzip = files.reduce((n, f) => n + f.gzip, 0);
  return { files, totalGzip, ok: totalGzip <= BUDGET_BYTES };
}

if (process.argv[1]?.endsWith('size-budget.ts')) {
  const r = sizeBudget(process.argv[2] ?? 'client/dist');
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  for (const f of r.files.slice(0, 15)) console.log(`${kb(f.gzip).padStart(10)}  ${f.file}`);
  console.log(`total gzip ${kb(r.totalGzip)} / budget ${kb(BUDGET_BYTES)} → ${r.ok ? 'OK' : 'OVER BUDGET'}`);
  process.exit(r.ok ? 0 : 1);
}
