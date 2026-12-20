import { describe, it, expect } from 'vitest';
import { Block } from '@shared/blocks';
import { HOLD_AFTER_CRAFT, holdPlan, josa } from './craftHold';

const A = Block.WorkshopAnvil;
const inv = (at: Record<number, number>) => Array.from({ length: 36 }, (_, i) => (at[i] != null ? { item: at[i], count: 1 } : null));

describe('holding a crafted block', () => {
  it('covers the workshop anvil and the sign, not plain building blocks', () => {
    expect(HOLD_AFTER_CRAFT.has(A)).toBe(true);
    expect(HOLD_AFTER_CRAFT.has(Block.Sign)).toBe(true);
    expect(HOLD_AFTER_CRAFT.has(Block.SilverBirchPlank)).toBe(false);
  });
  it('selects it when it is already on the hotbar', () => {
    expect(holdPlan(inv({ 0: 300, 3: A }), 0, A)).toEqual({ kind: 'select', slot: 3 });
  });
  it('moves it from the bag to the selected slot when that slot is empty', () => {
    expect(holdPlan(inv({ 0: 300, 12: A }), 2, A)).toEqual({ kind: 'move', from: 12, to: 2 });
  });
  it('otherwise to the first empty hotbar slot', () => {
    expect(holdPlan(inv({ 0: 300, 1: 301, 12: A }), 0, A)).toEqual({ kind: 'move', from: 12, to: 2 });
  });
  it('says full when the hotbar has no room, and null when it is not there yet', () => {
    expect(holdPlan(inv({ 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 20: A }), 0, A)).toEqual({ kind: 'full' });
    expect(holdPlan(inv({}), 0, A)).toBeNull();
  });
  it('picks the right particle', () => {
    expect(josa('공방 모루', '을', '를')).toBe('를');
    expect(josa('표지판', '을', '를')).toBe('을');
  });
});
