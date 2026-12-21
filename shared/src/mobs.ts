import { ItemId } from './items';
import { Block } from './blocks';

/** Creatures are all original designs (design §3.6). */
export enum Mob { FluffSheep = 1, HopRabbit, ShadowMossling, StoneShell, FireflySpirit, FrostPuff, CanyonGecko, MarshToad }
export interface MobDef { name: string; hp: number; speed: number; hostile: boolean; damage: number; size: [number, number]; drops: [number, number, number][] /* item, min, max */ }
export const MOBS: Record<Mob, MobDef> = {
  [Mob.FluffSheep]: { name: '뭉치양', hp: 6, speed: 1.2, hostile: false, damage: 0, size: [0.9, 1.1], drops: [[ItemId.Fleece, 1, 2], [ItemId.SheepMeat, 1, 1]] },
  [Mob.HopRabbit]: { name: '껑충토끼', hp: 3, speed: 3.0, hostile: false, damage: 0, size: [0.5, 0.6], drops: [[ItemId.RabbitMeat, 1, 1]] },
  [Mob.ShadowMossling]: { name: '그림자 이끼괴물', hp: 8, speed: 2.5, hostile: true, damage: 1, size: [0.7, 1.4], drops: [[ItemId.GlowDust, 0, 1], [Block.MossDirt, 1, 1]] },
  [Mob.StoneShell]: { name: '바위등딱지', hp: 16, speed: 1.0, hostile: true, damage: 2, size: [1.0, 0.8], drops: [[ItemId.ShellShard, 1, 2], [Block.IronVein, 0, 1]] },
  [Mob.FireflySpirit]: { name: '반딧불 정령', hp: 2, speed: 2.0, hostile: false, damage: 0, size: [0.4, 0.4], drops: [[ItemId.GlowDust, 1, 1]] },
  // one gentle creature for each biome that had none
  [Mob.FrostPuff]: { name: '서리솜털새', hp: 3, speed: 2.2, hostile: false, damage: 0, size: [0.5, 0.6], drops: [[ItemId.FrostEgg, 0, 1]] },
  [Mob.CanyonGecko]: { name: '노을도마뱀', hp: 4, speed: 3.2, hostile: false, damage: 0, size: [0.6, 0.4], drops: [] },
  [Mob.MarshToad]: { name: '등불두꺼비', hp: 4, speed: 1.4, hostile: false, damage: 0, size: [0.6, 0.5], drops: [[ItemId.MarshCap, 0, 1]] },
};
/** Every creature kind, in id order. */
export const ALL_MOBS: Mob[] = Object.keys(MOBS).map(Number);
