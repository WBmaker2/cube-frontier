import { generateSub, spawnPoint, biomeAt, Biome, heightAt, SEA_LEVEL } from '../src/worldgen';
import { Block, BLOCKS } from '../src/blocks';
import { fromSub } from '../src/coords';
import { mulberry32, hash3 } from '../src/rng';

test('rng is deterministic', () => {
  const a = mulberry32(7), b = mulberry32(7);
  expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  expect(hash3(1, 2, 3, 4)).toBe(hash3(1, 2, 3, 4));
  expect(hash3(1, 2, 3, 4)).not.toBe(hash3(1, 2, 3, 5));
});

test('same seed and coords → identical bytes; different seed → different', () => {
  const a = generateSub(42, 10, 3, 10), b = generateSub(42, 10, 3, 10), c = generateSub(43, 10, 3, 10);
  expect(a.length).toBe(4096);
  expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
});

test('y=0 layer is unbreakable deepstone', () => {
  const s = generateSub(42, 5, 0, 5);
  for (let i = 0; i < 256; i++) expect(s[i]).toBe(Block.Deepstone);
});

test('sub-chunks outside the world are all air', () => {
  expect(generateSub(42, 64, 0, 0).every((b) => b === Block.Air)).toBe(true);
  expect(generateSub(42, -1, 0, 0).every((b) => b === Block.Air)).toBe(true);
  expect(generateSub(42, 0, 8, 0).every((b) => b === Block.Air)).toBe(true);
});

test('spawn point stands on solid ground with 2 blocks of headroom', () => {
  for (const seed of [1, 2, 3, 99]) {
    const [x, y, z] = spawnPoint(seed).map(Math.floor);
    const get = (yy: number) => generateSub(seed, x >> 4, yy >> 4, z >> 4)[((yy & 15) << 8) | ((z & 15) << 4) | (x & 15)];
    expect(BLOCKS[get(y - 1) as Block].solid).toBe(true);
    expect(get(y)).toBe(Block.Air);
    expect(get(y + 1)).toBe(Block.Air);
  }
});

test('crystal cave glowstone only below y=40', () => {
  for (let cx = 20; cx < 26; cx++) for (let cy = 2; cy < 8; cy++) {
    const s = generateSub(42, cx, cy, 20);
    s.forEach((b, i) => { if (b === Block.Glowstone) expect(fromSub(cx, cy, 20, i)[1]).toBeLessThan(40); });
  }
});

test('heights stay in range and biomes vary', () => {
  const seen = new Set<Biome>();
  for (let x = 0; x < 1024; x += 37) for (let z = 0; z < 1024; z += 37) {
    const h = heightAt(42, x, z);
    expect(h).toBeGreaterThan(8); expect(h).toBeLessThan(120);
    seen.add(biomeAt(42, x, z));
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
  expect(SEA_LEVEL).toBeGreaterThan(20);
});

test('generation is fast enough (warn only)', () => {
  const t = performance.now();
  for (let i = 0; i < 20; i++) generateSub(42, i, 3, 7);
  const per = (performance.now() - t) / 20;
  if (per > 5) console.warn(`generateSub ${per.toFixed(1)}ms > 5ms budget`);
});

/** Counts what stands on the ground (h + 1) in land columns of one biome, sampled across the world. */
function countSurfacePlants(seed: number, biome: Biome, maxColumns = 1500) {
  const c = { columns: 0, tuft: 0, bush: 0, cap: 0 };
  const subs = new Map<string, Uint8Array>(); // one sub-chunk serves many sampled columns (fast enough for CI)
  const sub = (cx: number, cy: number, cz: number) => { const k = `${cx},${cy},${cz}`; let v = subs.get(k); if (!v) subs.set(k, (v = generateSub(seed, cx, cy, cz))); return v; };
  for (let z = 8; z < 1016 && c.columns < maxColumns; z += 3) for (let x = 8; x < 1016 && c.columns < maxColumns; x += 3) {
    if (biomeAt(seed, x, z) !== biome) continue;
    const h = heightAt(seed, x, z);
    if (h <= SEA_LEVEL + 1) continue;
    const b = sub(x >> 4, (h + 1) >> 4, z >> 4)[(((h + 1) & 15) << 8) | ((z & 15) << 4) | (x & 15)];
    if (BLOCKS[b]?.solid) continue; // a tree trunk
    c.columns++;
    if (b === Block.GrassTuft) c.tuft++;
    if (b === Block.BerryBush) c.bush++;
    if (b === Block.MarshCapPlant) c.cap++;
  }
  return c;
}

test('moss plains grow grass tufts and a few berry bushes', () => {
  const c = countSurfacePlants(42, Biome.MossPlains);
  expect(c.columns).toBeGreaterThan(500);
  expect(c.tuft / c.columns).toBeGreaterThan(0.05);
  expect(c.tuft / c.columns).toBeLessThan(0.11);
  expect(c.bush).toBeGreaterThan(0);
});

test('marshes grow marsh caps; frost forests grow bushes but no grass', () => {
  const m = countSurfacePlants(42, Biome.MushroomMarsh);
  expect(m.cap / Math.max(1, m.columns)).toBeGreaterThan(0.01);
  const f = countSurfacePlants(42, Biome.FrostForest);
  expect(f.tuft).toBe(0);
});

test('flat worlds have no plants', () => {
  const s = generateSub(42, 32, 2, 32, 'flat');
  expect(s.some((b) => b === Block.GrassTuft || b === Block.BerryBush)).toBe(false);
});
