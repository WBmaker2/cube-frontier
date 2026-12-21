import { Block, BLOCKS, type ToolKind } from './blocks';

/** Item ids: 1..255 are the block of the same id; 256+ are non-block items. */
export type ItemIdT = number;
export enum Tier { Wood = 1, Greystone, Copper, Iron, Sapphire }
export enum ItemId {
  Stick = 256, CopperIngot, IronIngot, Sapphire, Fleece, RabbitMeat, SheepMeat, RoastMeat, ShellShard, GlowDust,
  Berry, MarshCap, RoastCap, FrostEgg, RoastEgg, Skewer,
  // tools: 300 + kindIndex*10 + tier ; daggers 340 + tier
}
const TOOL_BASE = 300;
const KINDS: ToolKind[] = ['hammer', 'axe', 'shovel'];
const TIER_NAMES = ['', '나무', '회암', '구리', '철', '청옥'];
const KIND_NAMES: Record<ToolKind, string> = { hammer: '파쇄망치', axe: '벌목도끼', shovel: '흙삽' };

export interface ItemDef { name: string; stack: number; tool?: { kind: ToolKind | 'dagger'; tier: Tier; durability: number }; food?: number; /** health restored when eaten */ heal?: number; block?: Block }

export function toolItem(kind: ToolKind, tier: Tier): number { return TOOL_BASE + KINDS.indexOf(kind) * 10 + tier; }
export function daggerItem(tier: Tier): number { return 340 + tier; }

export const ITEMS: Record<number, ItemDef> = {};
for (const [k, v] of Object.entries(BLOCKS)) {
  const id = Number(k);
  if (id === Block.Air || v.item != null) continue; // a top slab or turned step is placed by its item
  ITEMS[id] = { name: v.name, stack: 64, block: id as Block };
}
Object.assign(ITEMS, {
  [ItemId.Stick]: { name: '막대', stack: 64 },
  [ItemId.CopperIngot]: { name: '구리 주괴', stack: 64 },
  [ItemId.IronIngot]: { name: '철 주괴', stack: 64 },
  [ItemId.Sapphire]: { name: '청옥', stack: 64 },
  [ItemId.Fleece]: { name: '뭉치털', stack: 64 },
  [ItemId.RabbitMeat]: { name: '토끼 고기', stack: 32, food: 2 },
  [ItemId.SheepMeat]: { name: '뭉치양 고기', stack: 32, food: 3 },
  [ItemId.RoastMeat]: { name: '구운 고기', stack: 32, food: 6 },
  [ItemId.ShellShard]: { name: '등딱지 조각', stack: 64 },
  [ItemId.GlowDust]: { name: '반딧가루', stack: 64 },
  [ItemId.Berry]: { name: '들딸기', stack: 32, food: 2 },
  [ItemId.MarshCap]: { name: '늪버섯 갓', stack: 32, food: 1 },
  [ItemId.RoastCap]: { name: '구운 늪버섯', stack: 32, food: 4 },
  [ItemId.FrostEgg]: { name: '서리알', stack: 16 },
  [ItemId.RoastEgg]: { name: '구운 서리알', stack: 16, food: 4, heal: 1 },
  [ItemId.Skewer]: { name: '모둠 꼬치', stack: 16, food: 8, heal: 2 },
});
const DURABILITY = [0, 60, 130, 200, 260, 900];
for (const kind of KINDS)
  for (let t = Tier.Wood; t <= Tier.Sapphire; t++)
    ITEMS[toolItem(kind, t)] = { name: `${TIER_NAMES[t]} ${KIND_NAMES[kind]}`, stack: 1, tool: { kind, tier: t, durability: DURABILITY[t] } };
for (let t = Tier.Wood; t <= Tier.Sapphire; t++)
  ITEMS[daggerItem(t)] = { name: `${TIER_NAMES[t]} 단검`, stack: 1, tool: { kind: 'dagger', tier: t, durability: DURABILITY[t] } };

/** design §3.3: mining time = hardness ÷ tool tier multiplier (wrong tool → 1). */
export function mineTimeMs(block: Block, tool: number | null): number {
  const def = BLOCKS[block];
  if (!def || def.hardness === Infinity) return Infinity;
  let mult = 1;
  const t = tool != null ? ITEMS[tool]?.tool : undefined;
  if (t && t.kind === def.tool) mult = 1 + t.tier;
  return Math.round((def.hardness * 1000) / mult);
}

export function attackDamage(item: number | null): number {
  const t = item != null ? ITEMS[item]?.tool : undefined;
  if (!t) return 1;
  return t.kind === 'dagger' ? 2 + t.tier : 1 + Math.floor(t.tier / 2);
}
