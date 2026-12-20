// All names are original to this game (design doc §1, §3.2).
export enum Block {
  Air = 0, Dirt, MossDirt, Greystone, RedSandstone, Sand, FrostSnow, Clay,
  SilverBirchLog, SilverBirchPlank, RedMapleLog, RedMaplePlank, Leaves,
  CopperVein, IronVein, SapphireVein, Glowstone,
  WorkshopAnvil, SmelterPot, Chest, Glass, LanternShroom, Ladder, Door,
  BoilingMud, Water, Deepstone, SoulChest, CrystalAltar, Cobble, Wool,
  RedWool, YellowWool, BlueWool, GreenWool, Brick, Sign,
}

export type ToolKind = 'hammer' | 'axe' | 'shovel';
export interface BlockDef {
  name: string;
  hardness: number; // seconds with bare hands; Infinity = unbreakable
  tool: ToolKind | null;
  opaque: boolean;
  solid: boolean;
  light: number; // 0..15 emitted
  drop?: Block; // defaults to itself
}

const d = (name: string, hardness: number, tool: ToolKind | null, extra: Partial<BlockDef> = {}): BlockDef =>
  ({ name, hardness, tool, opaque: true, solid: true, light: 0, ...extra });

export const BLOCKS: Record<Block, BlockDef> = {
  [Block.Air]: d('공기', 0, null, { opaque: false, solid: false }),
  [Block.Dirt]: d('흙', 0.6, 'shovel'),
  [Block.MossDirt]: d('이끼흙', 0.7, 'shovel', { drop: Block.Dirt }),
  [Block.Greystone]: d('회암', 2.0, 'hammer', { drop: Block.Cobble }),
  [Block.RedSandstone]: d('붉은사암', 1.6, 'hammer'),
  [Block.Sand]: d('모래', 0.5, 'shovel'),
  [Block.FrostSnow]: d('서리눈', 0.4, 'shovel'),
  [Block.Clay]: d('점토', 0.8, 'shovel'),
  [Block.SilverBirchLog]: d('은빛자작 원목', 1.8, 'axe'),
  [Block.SilverBirchPlank]: d('은빛자작 판자', 1.5, 'axe'),
  [Block.RedMapleLog]: d('붉은단풍 원목', 1.8, 'axe'),
  [Block.RedMaplePlank]: d('붉은단풍 판자', 1.5, 'axe'),
  [Block.Leaves]: d('잎', 0.3, null, { opaque: false }),
  [Block.CopperVein]: d('구리맥', 3.0, 'hammer'),
  [Block.IronVein]: d('철맥', 3.5, 'hammer'),
  [Block.SapphireVein]: d('청옥맥', 4.5, 'hammer'),
  [Block.Glowstone]: d('빛석', 1.0, 'hammer', { light: 15 }),
  [Block.WorkshopAnvil]: d('공방 모루', 2.5, 'axe'),
  [Block.SmelterPot]: d('용광항아리', 3.0, 'hammer'),
  [Block.Chest]: d('보관함', 2.0, 'axe'),
  [Block.Glass]: d('유리', 0.4, null, { opaque: false }),
  [Block.LanternShroom]: d('등불버섯', 0.1, null, { opaque: false, solid: false, light: 13 }),
  [Block.Ladder]: d('사다리', 0.5, 'axe', { opaque: false, solid: false }),
  [Block.Door]: d('문', 1.5, 'axe', { opaque: false }),
  [Block.BoilingMud]: d('끓는 진흙', Infinity, null, { opaque: false, solid: false, light: 8 }),
  [Block.Water]: d('물', Infinity, null, { opaque: false, solid: false }),
  [Block.Deepstone]: d('심층암', Infinity, null),
  [Block.SoulChest]: d('영혼 상자', 0.5, null, { opaque: false }),
  [Block.CrystalAltar]: d('수정 제단', 4.0, 'hammer', { light: 10 }),
  [Block.Cobble]: d('깨진 회암', 1.8, 'hammer'),
  [Block.Wool]: d('양털 블록', 0.8, null),
  [Block.RedWool]: d('빨간 양털', 0.8, null),
  [Block.YellowWool]: d('노란 양털', 0.8, null),
  [Block.BlueWool]: d('파란 양털', 0.8, null),
  [Block.GreenWool]: d('초록 양털', 0.8, null),
  [Block.Brick]: d('벽돌', 2.0, 'hammer'),
  // a board with words on it (the text is kept per position by the sign system)
  [Block.Sign]: d('표지판', 1.0, 'axe'),
};

export const isOpaque = (b: Block) => BLOCKS[b]?.opaque ?? false;
export const isSolid = (b: Block) => BLOCKS[b]?.solid ?? false;
export const BLOCK_COUNT = Object.keys(BLOCKS).length;
