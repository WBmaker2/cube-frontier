import { ITEMS } from './items';
import type { Stack } from './protocol';

export const INV_SIZE = 36;
export const HOTBAR = 8;
export type Inventory = { slots: (Stack | null)[] };

export function emptyInventory(): Inventory { return { slots: Array.from({ length: INV_SIZE }, () => null) }; }
export function maxStack(item: number): number { return ITEMS[item]?.stack ?? 64; }

/** Normalises an inventory loaded from storage to exactly INV_SIZE slots. */
export function normalizeSlots(slots: (Stack | null)[] | undefined): (Stack | null)[] {
  const out: (Stack | null)[] = [];
  for (let i = 0; i < INV_SIZE; i++) { const s = slots?.[i]; out.push(s && ITEMS[s.item] && s.count > 0 ? s : null); }
  return out;
}

function fresh(item: number, count: number): Stack {
  const d = ITEMS[item]?.tool?.durability;
  return d ? { item, count, durability: d } : { item, count };
}

/** Adds n of item; returns how many did not fit. */
export function addItem(inv: Inventory, item: number, n: number): number {
  const max = maxStack(item);
  for (const s of inv.slots) {
    if (n <= 0) break;
    if (s && s.item === item && s.count < max && s.durability === undefined) { const k = Math.min(n, max - s.count); s.count += k; n -= k; }
  }
  for (let i = 0; i < inv.slots.length && n > 0; i++) {
    if (inv.slots[i]) continue;
    const k = Math.min(n, max); inv.slots[i] = fresh(item, k); n -= k;
  }
  return n;
}

export function countItem(inv: Inventory, item: number): number {
  let c = 0; for (const s of inv.slots) if (s?.item === item) c += s.count; return c;
}

/** Removes n of item across stacks; false (and no change) when there is not enough. */
export function removeItem(inv: Inventory, item: number, n: number): boolean {
  if (countItem(inv, item) < n) return false;
  for (let i = inv.slots.length - 1; i >= 0 && n > 0; i--) {
    const s = inv.slots[i];
    if (!s || s.item !== item) continue;
    const k = Math.min(n, s.count); s.count -= k; n -= k;
    if (!s.count) inv.slots[i] = null;
  }
  return true;
}

/** Removes one item from a specific slot; false when the slot does not hold that item. */
export function takeFromSlot(inv: Inventory, slot: number, item: number): boolean {
  const s = inv.slots[slot];
  if (!s || s.item !== item) return false;
  if (--s.count <= 0) inv.slots[slot] = null;
  return true;
}

export function moveSlot(inv: Inventory, from: number, to: number): void {
  const n = inv.slots.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return;
  const a = inv.slots[from], b = inv.slots[to];
  if (a && b && a.item === b.item && a.durability === undefined && b.durability === undefined) {
    const k = Math.min(a.count, maxStack(b.item) - b.count);
    b.count += k; a.count -= k;
    if (!a.count) inv.slots[from] = null;
    return;
  }
  inv.slots[from] = b; inv.slots[to] = a;
}

export function cloneInventory(inv: Inventory): Inventory { return { slots: inv.slots.map((s) => (s ? { ...s } : null)) }; }

import { Block, placeItem } from './blocks';
import { ItemId } from './items';
/** What a broken block gives (design §3: own drop table). null = nothing. */
/** One use of a tool or weapon: durability drops by 1 and the item is gone at 0. Returns true if a tool was worn. */
export function wearTool(inv: Inventory, slot: number): boolean {
  const s = inv.slots[slot];
  if (!s || s.durability === undefined) return false;
  s.durability -= 1;
  if (s.durability <= 0) inv.slots[slot] = null;
  return true;
}

export function blockDrop(b: Block): { item: number; count: number } | null {
  switch (b) {
    case Block.Air: case Block.Water: case Block.BoilingMud: case Block.Deepstone: case Block.SoulChest: case Block.Leaves: case Block.GrassTuft: return null;
    case Block.MarshCapPlant: return { item: ItemId.MarshCap, count: 1 };
    case Block.BerryBush: return { item: Block.BerryBushBare, count: 1 }; // pick the berries first (use)
    case Block.Greystone: return { item: Block.Cobble, count: 1 };
    case Block.MossDirt: return { item: Block.Dirt, count: 1 };
    case Block.Glowstone: return { item: ItemId.GlowDust, count: 2 };
    case Block.SapphireVein: return { item: ItemId.Sapphire, count: 1 };
    default: return { item: placeItem(b), count: 1 }; // a top slab or turned step gives its item back
  }
}
