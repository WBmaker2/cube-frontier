import { C, S } from '../../../shared/src/protocol';
import { ITEMS } from '../../../shared/src/items';
import { addItem, blockDrop, moveSlot, normalizeSlots, takeFromSlot, type Inventory } from '../../../shared/src/inventory';
import { craft, stationsNear } from '../../../shared/src/recipes';
import type { WorldCore, PlayerState } from './WorldCore';

import { Block } from '../../../shared/src/blocks';
const CREATIVE_HOTBAR = [Block.MossDirt, Block.Greystone, Block.SilverBirchPlank, Block.RedMaplePlank, Block.Glass, Block.Wool, Block.LanternShroom, Block.Cobble];
const inv = (p: PlayerState): Inventory => ({ slots: p.inventory });
export function sendInv(core: WorldCore, p: PlayerState) { core.send(p, { t: S.Inv, slots: p.inventory }); }

/** Server-authoritative inventory: crafting, slot moves, drops, and item use when placing (survival only). */
export function installInventory(core: WorldCore) {
  core.addHooks({
    onJoin: (p) => {
      p.inventory = normalizeSlots(p.inventory);
      if (core.mode === 'creative' && p.inventory.every((s) => !s)) CREATIVE_HOTBAR.forEach((b, i) => { p.inventory[i] = { item: b, count: 64 }; });
      sendInv(core, p);
    },
    onMessage: (p, m) => {
      if (m.t === C.Craft) {
        const near = stationsNear((x, y, z) => core.blockAt(x, y, z), Math.floor(p.pos[0]), Math.floor(p.pos[1]), Math.floor(p.pos[2]));
        const next = craft(inv(p), m.recipe, near);
        if (next) p.inventory = next.slots;
        sendInv(core, p); // on refusal this overwrites the client's guess
        return true;
      }
      if (m.t === C.InvMove) { moveSlot(inv(p), m.from, m.to); sendInv(core, p); return true; }
      return false;
    },
    onBlockBroken: (p, _x, _y, _z, b) => {
      if (core.mode === 'creative') return;
      const d = blockDrop(b);
      if (d) addItem(inv(p), d.item, d.count);
      sendInv(core, p);
    },
    canPlace: (p, block, slot) => {
      if (!ITEMS[block]?.block) return false;
      if (core.mode === 'creative') return true;
      return p.inventory[slot]?.item === block;
    },
    onPlaced: (p, block, slot) => {
      if (core.mode === 'creative') return;
      takeFromSlot(inv(p), slot, block);
      sendInv(core, p);
    },
  });
}
