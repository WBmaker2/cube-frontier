import { Block, materialOf } from '@shared/blocks';

/** Tile names per block face: [top, side, bottom]. Atlas files are assets/raw/tiles/<name>.png */
export const BLOCK_TILES: Partial<Record<Block, [string, string, string]>> = {
  [Block.Dirt]: ['dirt', 'dirt', 'dirt'],
  [Block.MossDirt]: ['moss_top', 'moss_side', 'dirt'],
  [Block.Greystone]: ['greystone', 'greystone', 'greystone'],
  [Block.RedSandstone]: ['red_sandstone_top', 'red_sandstone', 'red_sandstone_top'],
  [Block.Sand]: ['sand', 'sand', 'sand'],
  [Block.FrostSnow]: ['frost_top', 'frost_side', 'dirt'],
  [Block.Clay]: ['clay', 'clay', 'clay'],
  [Block.SilverBirchLog]: ['birch_log_top', 'birch_log', 'birch_log_top'],
  [Block.SilverBirchPlank]: ['birch_plank', 'birch_plank', 'birch_plank'],
  [Block.RedMapleLog]: ['maple_log_top', 'maple_log', 'maple_log_top'],
  [Block.RedMaplePlank]: ['maple_plank', 'maple_plank', 'maple_plank'],
  [Block.Leaves]: ['leaves', 'leaves', 'leaves'],
  [Block.CopperVein]: ['copper_vein', 'copper_vein', 'copper_vein'],
  [Block.IronVein]: ['iron_vein', 'iron_vein', 'iron_vein'],
  [Block.SapphireVein]: ['sapphire_vein', 'sapphire_vein', 'sapphire_vein'],
  [Block.Glowstone]: ['glowstone', 'glowstone', 'glowstone'],
  [Block.WorkshopAnvil]: ['anvil_top', 'anvil_side', 'birch_plank'],
  [Block.SmelterPot]: ['smelter_top', 'smelter_side', 'cobble'],
  [Block.Chest]: ['chest_top', 'chest_side', 'chest_top'],
  [Block.Glass]: ['glass', 'glass', 'glass'],
  [Block.BerryBush]: ['berry_bush', 'berry_bush', 'berry_bush'],
  [Block.BerryBushBare]: ['berry_bush_bare', 'berry_bush_bare', 'berry_bush_bare'],
  [Block.MarshCapPlant]: ['marsh_cap', 'marsh_cap', 'marsh_cap'],
  [Block.GrassTuft]: ['grass_tuft', 'grass_tuft', 'grass_tuft'],
  [Block.LanternShroom]: ['lantern_shroom_cut', 'lantern_shroom_cut', 'lantern_shroom_cut'], // cut out of its backdrop: drawn as a cross plant
  [Block.Ladder]: ['ladder', 'ladder', 'ladder'],
  [Block.Door]: ['door', 'door', 'door'],
  [Block.BoilingMud]: ['boiling_mud', 'boiling_mud', 'boiling_mud'],
  [Block.Water]: ['water', 'water', 'water'],
  [Block.Deepstone]: ['deepstone', 'deepstone', 'deepstone'],
  [Block.SoulChest]: ['soul_chest', 'soul_chest', 'soul_chest'],
  [Block.CrystalAltar]: ['altar_top', 'altar_side', 'cobble'],
  [Block.Cobble]: ['cobble', 'cobble', 'cobble'],
  [Block.Wool]: ['wool', 'wool', 'wool'],
  [Block.RedWool]: ['wool_red', 'wool_red', 'wool_red'],
  [Block.YellowWool]: ['wool_yellow', 'wool_yellow', 'wool_yellow'],
  [Block.BlueWool]: ['wool_blue', 'wool_blue', 'wool_blue'],
  [Block.GreenWool]: ['wool_green', 'wool_green', 'wool_green'],
  [Block.Brick]: ['brick', 'brick', 'brick'],
  [Block.Sign]: ['birch_plank', 'sign', 'birch_plank'],
};

/** face: 0 +x, 1 -x, 2 +y (top), 3 -y (bottom), 4 +z, 5 -z */
export function tileName(block: Block, face: number): string {
  const t = BLOCK_TILES[materialOf(block) as Block] ?? ['missing', 'missing', 'missing'];
  return face === 2 ? t[0] : face === 3 ? t[2] : t[1];
}

export const ALL_TILE_NAMES = [...new Set(Object.values(BLOCK_TILES).flat() as string[]), 'missing'];

/** Atlas tile for an item's icon: blocks show their side tile, other items (tools, ingots, food) have item_<id> tiles. */
export function iconTile(item: number): string { return item >= 256 ? `item_${item}` : tileName(item as Block, 0); }
