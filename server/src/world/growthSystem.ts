import { Block, plantSoil } from '../../../shared/src/blocks';
import { C } from '../../../shared/src/protocol';
import { ItemId } from '../../../shared/src/items';
import { addItem, blockDrop, cloneInventory } from '../../../shared/src/inventory';
import type { WorldCore, PlayerState } from './WorldCore';
import { sendInv } from './inventorySystem';

export const REGROW_MS = 5 * 60_000;
export const HARVEST_COUNT = 2;
export const MAX_REGROW = 2000;
const USE_RANGE = 6;
const CHECK_MS = 1000;
type Regrow = [x: number, y: number, z: number, readyAt: number];

/** The saved regrow list; anything broken (a hand-edited file) is dropped instead of stopping the world. */
function loadList(raw: string | null): Regrow[] {
  let v: unknown;
  try { v = JSON.parse(raw ?? '[]'); } catch { return []; }
  if (!Array.isArray(v)) return [];
  return v.filter((e): e is Regrow => Array.isArray(e) && e.length === 4 && e.every((n) => typeof n === 'number' && Number.isFinite(n))).slice(-MAX_REGROW);
}

/**
 * Plants: picking berries from a ripe bush (use), bare bushes ripening again after REGROW_MS,
 * and plants going with the ground when the block under them is broken. Kept in meta 'regrow'.
 */
export function installGrowth(core: WorldCore) {
  const persist = core.persist;
  const list = loadList(persist.meta('regrow'));
  let dirty = false, lastCheck = 0;
  const eyeDist = (p: PlayerState, x: number, y: number, z: number) => Math.hypot(p.pos[0] - x - 0.5, p.pos[1] + 1.62 - y - 0.5, p.pos[2] - z - 0.5);

  function ripen(x: number, y: number, z: number) { if (core.blockAt(x, y, z) === Block.BerryBushBare) core.setBlock(x, y, z, Block.BerryBush); }
  function schedule(x: number, y: number, z: number) {
    // a spot is timed once: an old entry (broken and replanted) must not ripen the new bush early
    for (let i = list.length - 1; i >= 0; i--) if (list[i][0] === x && list[i][1] === y && list[i][2] === z) list.splice(i, 1);
    if (list.length >= MAX_REGROW) { const [ox, oy, oz] = list.shift()!; ripen(ox, oy, oz); }
    list.push([x, y, z, core.now + REGROW_MS]); dirty = true;
  }

  core.addHooks({
    onMessage: (p, m) => {
      if (m.t !== C.Use || core.blockAt(m.x, m.y, m.z) !== Block.BerryBush) return false;
      if (eyeDist(p, m.x, m.y, m.z) > USE_RANGE) return true;
      // survival: no room means the berries stay on the bush; creative bags are always full of blocks, so pick anyway
      const fits = addItem(cloneInventory({ slots: p.inventory }), ItemId.Berry, HARVEST_COUNT) === 0;
      if (!fits && core.mode === 'survival') return true;
      if (fits) addItem({ slots: p.inventory }, ItemId.Berry, HARVEST_COUNT);
      core.setBlock(m.x, m.y, m.z, Block.BerryBushBare);
      schedule(m.x, m.y, m.z);
      sendInv(core, p);
      return true;
    },
    onPlaced: (_p, block, _slot, x, y, z) => { if (block === Block.BerryBushBare && x != null) schedule(x, y!, z!); },
    onBlockBroken: (p, x, y, z) => {
      const above = core.blockAt(x, y + 1, z);
      if (!plantSoil(above)) return;
      core.setBlock(x, y + 1, z, Block.Air);
      const d = core.mode === 'survival' ? blockDrop(above) : null;
      if (d) { addItem({ slots: p.inventory }, d.item, d.count); sendInv(core, p); }
    },
    onTick: () => {
      if (!list.length || core.now - lastCheck < CHECK_MS) return;
      lastCheck = core.now;
      for (let i = list.length - 1; i >= 0; i--) {
        const [x, y, z, at] = list[i];
        if (core.blockAt(x, y, z) !== Block.BerryBushBare) { list.splice(i, 1); dirty = true; continue; }
        if (core.now >= at) { ripen(x, y, z); list.splice(i, 1); dirty = true; }
      }
    },
    onFlush: () => { if (dirty) { persist.setMeta('regrow', JSON.stringify(list)); dirty = false; } },
  });
  return { pending: () => list.length };
}
