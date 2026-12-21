import { C, S } from '../../../shared/src/protocol';
import { ITEMS, mineTimeMs, toolItem, daggerItem, Tier } from '../../../shared/src/items';
import { addItem, wearTool, blockDrop, moveSlot, normalizeSlots, takeFromSlot, type Inventory } from '../../../shared/src/inventory';
import { craft, stationsNear } from '../../../shared/src/recipes';
import type { WorldCore, PlayerState } from './WorldCore';

import { Block, BLOCKS, placeItem } from '../../../shared/src/blocks';
/** Wooden hammer, axe, shovel and dagger. */
export const STARTER_KIT = [toolItem('hammer', Tier.Wood), toolItem('axe', Tier.Wood), toolItem('shovel', Tier.Wood), daggerItem(Tier.Wood)];
const CREATIVE_HOTBAR = [Block.MossDirt, Block.Greystone, Block.SilverBirchPlank, Block.RedMaplePlank, Block.Glass, Block.Wool, Block.LanternShroom, Block.Cobble];
/** Never in the creative bag: not placeable, or ore veins and the (decorative) chest, so the 36-slot bag holds everything else. */
const NOT_IN_PALETTE = new Set<number>([Block.Air, Block.Water, Block.BoilingMud, Block.Deepstone, Block.SoulChest, Block.CopperVein, Block.IronVein, Block.SapphireVein, Block.Chest,
  // plants grow in the world; the 36-slot creative bag has no room for them
  Block.BerryBush, Block.BerryBushBare, Block.MarshCapPlant, Block.GrassTuft]);
/** Everything a creative builder can place; what is not on the hotbar waits in the bag (move it with E). */
export const CREATIVE_PALETTE: Block[] = (Object.keys(BLOCKS).map(Number) as Block[]).filter((b) => !NOT_IN_PALETTE.has(b) && BLOCKS[b].item == null);
const MINE_MARGIN = 0.8;
const inv = (p: PlayerState): Inventory => ({ slots: p.inventory });
export function sendInv(core: WorldCore, p: PlayerState) { core.send(p, { t: S.Inv, slots: p.inventory }); }

/** Server-authoritative inventory: crafting, slot moves, drops, and item use when placing (survival only). */
export function installInventory(core: WorldCore) {
  const lastBreak = new WeakMap<PlayerState, number>();
  const held = (p: PlayerState, slot: number) => (slot < 8 ? p.inventory[slot]?.item ?? null : null);
  core.addHooks({
    /** A modified client cannot mine faster than the mining time (20 % margin for lag). */
    canBreak: (p, b, slot) => core.mode === 'creative' || core.now - (lastBreak.get(p) ?? -Infinity) >= mineTimeMs(b, held(p, slot)) * MINE_MARGIN,
    onJoin: (p) => {
      p.inventory = normalizeSlots(p.inventory);
      // a survival player with nothing at all (new, or came back empty-handed) gets wooden tools to start with
      if (core.mode !== 'creative' && p.inventory.every((s) => !s)) STARTER_KIT.forEach((item, i) => { p.inventory[i] = { item, count: 1, durability: ITEMS[item].tool!.durability }; });
      if (core.mode === 'creative') {
        if (p.inventory.every((s) => !s)) CREATIVE_HOTBAR.forEach((b, i) => { p.inventory[i] = { item: b, count: 64 }; });
        // blocks added in later versions appear in empty bag slots
        const have = new Set(p.inventory.map((s) => s?.item));
        for (const b of CREATIVE_PALETTE) {
          if (have.has(b)) continue;
          const free = p.inventory.findIndex((s, i) => i >= 8 && !s);
          if (free < 0) break;
          p.inventory[free] = { item: b, count: 64 };
        }
      }
      sendInv(core, p);
    },
    onMessage: (p, m) => {
      if (m.t === C.Craft) {
        const near = stationsNear((x, y, z) => core.blockAt(x, y, z), Math.floor(p.pos[0]), Math.floor(p.pos[1]), Math.floor(p.pos[2]));
        const next = craft(inv(p), m.recipe, near);
        if (next) p.inventory = next.slots;
        sendInv(core, p);
        if (next) core.hooks.onCrafted?.(p, m.recipe); // on refusal this overwrites the client's guess
        return true;
      }
      if (m.t === C.InvMove) { moveSlot(inv(p), m.from, m.to); sendInv(core, p); return true; }
      return false;
    },
    onBlockBroken: (p, _x, _y, _z, b, slot) => {
      if (core.mode === 'creative') return;
      lastBreak.set(p, core.now);
      if (slot < 8) wearTool(inv(p), slot);
      const d = blockDrop(b);
      if (d) addItem(inv(p), d.item, d.count);
      sendInv(core, p);
    },
    canPlace: (p, block, slot) => {
      const item = placeItem(block); // a top slab or a turned step is placed with its item
      if (!ITEMS[item]?.block) return false;
      if (core.mode === 'creative') return true;
      return p.inventory[slot]?.item === item;
    },
    onPlaced: (p, block, slot) => {
      if (core.mode === 'creative') return;
      takeFromSlot(inv(p), slot, placeItem(block));
      sendInv(core, p);
    },
  });
}
