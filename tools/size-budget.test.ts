import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { sizeBudget, BUDGET_BYTES } from './size-budget';

test('sums gzip sizes of every file in dist and passes under 3 MB', () => {
  const d = mkdtempSync(join(tmpdir(), 'dist-'));
  mkdirSync(join(d, 'assets'));
  writeFileSync(join(d, 'index.html'), '<html>'.repeat(100));
  writeFileSync(join(d, 'assets/a.js'), 'x'.repeat(50_000));
  const r = sizeBudget(d);
  expect(BUDGET_BYTES).toBe(3 * 1024 * 1024);
  expect(r.ok).toBe(true);
  expect(r.files.length).toBe(2);
  expect(r.totalGzip).toBeLessThan(2000);
});

test('fails when the gzip total is over 3 MB', () => {
  const d = mkdtempSync(join(tmpdir(), 'dist-'));
  writeFileSync(join(d, 'big.bin'), randomBytes(3.2 * 1024 * 1024)); // random data does not compress
  expect(sizeBudget(d).ok).toBe(false);
});
