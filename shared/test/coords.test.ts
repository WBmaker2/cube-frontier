import { inWorld, toSub, fromSub, WORLD_X, WORLD_Y, WORLD_Z, SUB } from '../src/coords';
import { Block, BLOCKS } from '../src/blocks';
import { mineTimeMs, toolItem, Tier, ItemId, ITEMS } from '../src/items';

test('world constants', () => {
  expect([WORLD_X, WORLD_Y, WORLD_Z, SUB]).toEqual([1024, 128, 1024, 16]);
});

test('inWorld bounds', () => {
  expect(inWorld(0, 0, 0)).toBe(true);
  expect(inWorld(1023, 127, 1023)).toBe(true);
  expect(inWorld(1024, 0, 0)).toBe(false);
  expect(inWorld(0, 128, 0)).toBe(false);
  expect(inWorld(-1, 0, 0)).toBe(false);
  expect(inWorld(0, -1, 0)).toBe(false);
  expect(inWorld(0, 0, 1024)).toBe(false);
  expect(inWorld(0.5, 0, 0)).toBe(false);
});

test('toSub/fromSub round trip for every index', () => {
  for (let i = 0; i < 4096; i++) {
    const [x, y, z] = fromSub(3, 2, 5, i);
    const s = toSub(x, y, z);
    expect(s).toEqual({ cx: 3, cy: 2, cz: 5, i });
  }
});

test('index layout is y<<8 | z<<4 | x', () => {
  expect(toSub(17, 33, 18).i).toBe((1 << 8) | (2 << 4) | 1);
});

test('every block has a Korean name and definition', () => {
  for (const v of Object.values(Block)) {
    if (typeof v !== 'number') continue;
    expect(BLOCKS[v as Block]).toBeDefined();
    expect(BLOCKS[v as Block].name.length).toBeGreaterThan(0);
  }
  expect(BLOCKS[Block.Air].opaque).toBe(false);
  expect(BLOCKS[Block.Glass].opaque).toBe(false);
  expect(BLOCKS[Block.Glowstone].light).toBeGreaterThan(0);
});

test('mining time: right tool and higher tier is faster; wrong tool uses multiplier 1', () => {
  const bare = mineTimeMs(Block.Greystone, null);
  const woodHammer = mineTimeMs(Block.Greystone, toolItem('hammer', Tier.Wood));
  const ironHammer = mineTimeMs(Block.Greystone, toolItem('hammer', Tier.Iron));
  const axe = mineTimeMs(Block.Greystone, toolItem('axe', Tier.Iron));
  expect(woodHammer).toBeLessThan(bare);
  expect(ironHammer).toBeLessThan(woodHammer);
  expect(axe).toBe(bare);
  expect(mineTimeMs(Block.Deepstone, toolItem('hammer', Tier.Sapphire))).toBe(Infinity);
});

test('tool items are unique and named', () => {
  const ids = new Set<number>();
  for (const k of ['hammer', 'axe', 'shovel'] as const)
    for (const t of [Tier.Wood, Tier.Greystone, Tier.Copper, Tier.Iron, Tier.Sapphire]) {
      const id = toolItem(k, t);
      expect(ids.has(id)).toBe(false); ids.add(id);
      expect(ITEMS[id]?.name).toBeTruthy();
    }
  expect(ITEMS[ItemId.CopperIngot].name).toBeTruthy();
});
