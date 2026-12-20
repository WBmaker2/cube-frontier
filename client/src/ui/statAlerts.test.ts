import { describe, it, expect } from 'vitest';
import { statAlerts } from './statAlerts';
import { itemInfo } from './itemInfo';
import { ItemId, toolItem, Tier } from '@shared/items';
import { Block } from '@shared/blocks';

const full = { hp: 10, stamina: 10, air: 10 };
const eat = '들고 오른쪽 클릭해서';

describe('low stat notes', () => {
  it('says nothing while values stay high or stay low', () => {
    expect(statAlerts(full, { ...full, stamina: 9 }, eat)).toEqual([]);
    expect(statAlerts({ ...full, stamina: 2 }, { ...full, stamina: 1 }, eat)).toEqual([]);
  });
  it('warns once when health, stamina or breath crosses a level', () => {
    expect(statAlerts({ ...full, hp: 4 }, { ...full, hp: 3 }, eat)[0]).toContain('체력이 3');
    expect(statAlerts({ ...full, stamina: 3 }, { ...full, stamina: 2 }, eat)[0]).toContain('오른쪽 클릭');
    expect(statAlerts({ ...full, stamina: 1 }, { ...full, stamina: 0 }, eat)[0]).toContain('달릴 수 없어요');
    expect(statAlerts({ ...full, air: 4 }, { ...full, air: 3 }, eat)[0]).toContain('물 밖');
    expect(statAlerts({ ...full, air: 1 }, { ...full, air: 0 }, eat)[0]).toContain('체력이 닳고');
  });
  it('explains that health stops healing below 6 stamina only when hurt', () => {
    expect(statAlerts({ hp: 7, stamina: 6, air: 10 }, { hp: 7, stamina: 5, air: 10 }, eat)[0]).toContain('저절로 차지 않아요');
    expect(statAlerts({ ...full, stamina: 6 }, { ...full, stamina: 5 }, eat)).toEqual([]);
  });
  it('stays quiet at death (the fall-down card explains)', () => {
    expect(statAlerts({ ...full, hp: 4 }, { ...full, hp: 0 }, eat)).toEqual([]);
  });
});

describe('bag item names', () => {
  it('names blocks, food and tools with what they are for', () => {
    expect(itemInfo({ item: Block.WorkshopAnvil, count: 1 })).toBe('공방 모루 · 놓을 수 있는 블록');
    expect(itemInfo({ item: ItemId.RoastMeat, count: 3 })).toBe('구운 고기 3개 · 먹으면 기력 +6');
    expect(itemInfo({ item: toolItem('axe', Tier.Wood), count: 1, durability: 50 })).toContain('나무 캐기 · 내구도 50/60');
    expect(itemInfo(null)).toBe('');
  });
});
