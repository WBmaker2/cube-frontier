import { describe, it, expect } from 'vitest';
import { Block } from '@shared/blocks';
import { ChunkStore } from '../world/chunkStore';
import { MarkerIndex, markerKind, nextMapSize, shade, toMap, BlockColors } from './minimap';

describe('minimap', () => {
  it('pins workshops, signs and the soul chest only', () => {
    expect(markerKind(Block.WorkshopAnvil)).toBe('anvil');
    expect(markerKind(Block.SmelterPot)).toBe('smelter');
    expect(markerKind(Block.CrystalAltar)).toBe('altar');
    expect(markerKind(Block.Sign)).toBe('sign');
    expect(markerKind(Block.Dirt)).toBeNull();
  });
  it('cycles small, big, off', () => {
    expect(nextMapSize('small')).toBe('big');
    expect(nextMapSize('big')).toBe('off');
    expect(nextMapSize('off')).toBe('small');
  });
  it('shades hills and puts north up', () => {
    expect(shade([100, 100, 100], 1)[0]).toBeGreaterThan(100);
    expect(shade([100, 100, 100], -1)[0]).toBeLessThan(100);
    expect(toMap(100, 100, 100, 90, 128)).toEqual([64, 54]); // 10 blocks north = 10 px up
    expect(toMap(100, 100, 110, 100, 128)).toEqual([74, 64]); // east = right
  });
  it('finds marker blocks as sections load, change and unload', () => {
    const st = new ChunkStore();
    const idx = new MarkerIndex(st);
    st.putSub(2, 2, 2, new Uint8Array(4096));
    st.set(33, 40, 35, Block.WorkshopAnvil);
    st.set(40, 41, 36, Block.Sign);
    idx.refresh();
    expect(idx.near(35, 35, 20).map((m) => m.kind).sort()).toEqual(['anvil', 'sign']);
    expect(idx.near(35, 35, 20).find((m) => m.kind === 'anvil')).toMatchObject({ x: 33, y: 40, z: 35 });
    expect(idx.near(200, 200, 20)).toEqual([]);
    st.set(33, 40, 35, Block.Air); idx.refresh();
    expect(idx.near(35, 35, 20).map((m) => m.kind)).toEqual(['sign']);
    st.drop(2, 2, 2); idx.refresh();
    expect(idx.near(35, 35, 20)).toEqual([]);
  });
  it('colours a block from its atlas tile average', () => {
    const meta = { size: 32, tile: 16, tiles: { moss_top: [1, 0] } } as never;
    const avg = new Uint8Array(16); avg.set([10, 200, 30, 255], 4);
    const c = new BlockColors(meta, avg);
    expect(c.of(Block.Water)).toEqual([52, 104, 160]);
    expect(c.of(9999)).toEqual([128, 128, 128]);
  });
});
