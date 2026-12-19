import data from './recipes.json';
import { Block } from './blocks';
import { addItem, cloneInventory, countItem, removeItem, type Inventory } from './inventory';

export type Station = 'hand' | 'anvil' | 'smelter' | 'altar';
export interface Recipe { id: string; out: { item: number; count: number }; in: { item: number; count: number }[]; station: Station }
export const RECIPES: Recipe[] = data as Recipe[];
const BY_ID = new Map(RECIPES.map((r) => [r.id, r]));
export const STATION_RANGE = 4;
const STATION_BLOCKS: [Block, Station][] = [[Block.WorkshopAnvil, 'anvil'], [Block.SmelterPot, 'smelter'], [Block.CrystalAltar, 'altar']];

export function recipeById(id: string): Recipe | undefined { return BY_ID.get(id); }

function hasInputs(inv: Inventory, r: Recipe) { return r.in.every((i) => countItem(inv, i.item) >= i.count); }
function stationOk(r: Recipe, near: Station[]) { return r.station === 'hand' || near.includes(r.station); }

export function craftable(inv: Inventory, nearStations: Station[]): Recipe[] {
  return RECIPES.filter((r) => stationOk(r, nearStations) && hasInputs(inv, r));
}

/** Returns a new inventory after crafting, or null if the recipe is unknown, unavailable here, short of materials, or the output does not fit. */
export function craft(inv: Inventory, recipeId: string, nearStations: Station[]): Inventory | null {
  const r = BY_ID.get(recipeId);
  if (!r || !stationOk(r, nearStations) || !hasInputs(inv, r)) return null;
  const next = cloneInventory(inv);
  for (const i of r.in) removeItem(next, i.item, i.count);
  if (addItem(next, r.out.item, r.out.count) > 0) return null;
  return next;
}

/** Stations within STATION_RANGE blocks (Chebyshev) of the given block position. */
export function stationsNear(blockAt: (x: number, y: number, z: number) => number, x: number, y: number, z: number): Station[] {
  const found = new Set<Station>();
  const R = STATION_RANGE;
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const b = blockAt(x + dx, y + dy, z + dz);
    for (const [blk, st] of STATION_BLOCKS) if (b === blk) found.add(st);
  }
  return STATION_BLOCKS.map(([, s]) => s).filter((s) => found.has(s));
}
