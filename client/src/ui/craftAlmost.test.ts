import { describe, it, expect } from 'vitest';
import { Block } from '@shared/blocks';
import { ItemId } from '@shared/items';
import { almostCraftable } from './craftPanel';

const bag = (...st: [number, number][]) => st.map(([item, count]) => ({ item, count }));
const names = (a: ReturnType<typeof almostCraftable>) => a.map((x) => x.recipe.id);

describe('almost craftable', () => {
  it('shows the first steps to a new player with an empty bag', () => {
    const a = almostCraftable([], []);
    expect(names(a)).toContain('workshop_anvil');
    expect(a.find((x) => x.recipe.id === 'workshop_anvil')!.missing).toEqual(['깨진 회암 3개 부족', '막대 2개 부족']);
  });
  it('says how many are missing', () => {
    const a = almostCraftable(bag([Block.Cobble, 3], [ItemId.Stick, 1]), []);
    expect(a[0].recipe.id).toBe('workshop_anvil');
    expect(a[0].missing).toEqual(['막대 1개 부족']);
  });
  it('names the station you have to stand next to', () => {
    const a = almostCraftable(bag([ItemId.RabbitMeat, 1]), []);
    expect(a.find((x) => x.recipe.id === 'roast_rabbit')!.missing).toEqual(['용광항아리 옆에서']);
  });
  it('hides what you can already make another way, and keeps one wood variant', () => {
    const a = almostCraftable(bag([Block.SilverBirchLog, 1]), []);
    expect(names(a)).not.toContain('silverbirch_plank');
    expect(names(a)).not.toContain('redmaple_plank');
    expect(names(a).filter((n) => n.startsWith('stick_')).length).toBe(1);
  });
});
