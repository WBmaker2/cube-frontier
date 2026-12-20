import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { sizeBudget, BUDGET_BYTES, MENU_BUDGET_BYTES } from './size-budget';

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

test('fails when the menu page itself pulls in a big script', () => {
  const d = mkdtempSync(join(tmpdir(), 'dist-'));
  mkdirSync(join(d, 'assets'));
  writeFileSync(join(d, 'index.html'), '<script type="module" src="/x/assets/menu.js"></script>');
  writeFileSync(join(d, 'assets/menu.js'), randomBytes(60 * 1024).toString('base64'));
  writeFileSync(join(d, 'assets/game.js'), randomBytes(60 * 1024).toString('base64'));
  const r = sizeBudget(d);
  expect(r.menuGzip).toBeGreaterThan(MENU_BUDGET_BYTES);
  expect(r.ok).toBe(false);
});
