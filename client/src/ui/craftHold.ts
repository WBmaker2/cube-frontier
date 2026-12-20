import type { Stack } from '@shared/protocol';
import { Block } from '@shared/blocks';

/** Crafted things you make to set down once (stations, chests, doors, signs...): after crafting one, it goes straight into the hand. */
export const HOLD_AFTER_CRAFT: ReadonlySet<number> = new Set([
  Block.WorkshopAnvil, Block.SmelterPot, Block.CrystalAltar, Block.Chest, Block.LanternShroom, Block.Ladder, Block.Door, Block.Sign,
]);

export type HoldPlan = { kind: 'select'; slot: number } | { kind: 'move'; from: number; to: number } | { kind: 'full' } | null;

/**
 * How to get `item` into the hand: select it if it is already on the hotbar (0-7), otherwise move it from the bag
 * to the first empty hotbar slot (the selected slot first if it is empty). 'full' when the hotbar has no room.
 */
export function holdPlan(inv: (Stack | null)[], selected: number, item: number): HoldPlan {
  const at = inv.findIndex((s) => s?.item === item);
  if (at < 0) return null;
  if (at < 8) return { kind: 'select', slot: at };
  const order = [selected, 0, 1, 2, 3, 4, 5, 6, 7];
  const to = order.find((i) => !inv[i]);
  return to == null ? { kind: 'full' } : { kind: 'move', from: at, to };
}

/** Korean object/subject particle for a word: josa('공방 모루', '을', '를') → '를'. */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? withFinal : withoutFinal;
}
