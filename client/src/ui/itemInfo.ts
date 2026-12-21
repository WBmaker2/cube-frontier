import { ITEMS } from '@shared/items';
import { BLOCKS, type Block } from '@shared/blocks';
import type { Stack } from '@shared/protocol';

const KIND_USE: Record<string, string> = { hammer: '돌·광석 캐기', axe: '나무 캐기', shovel: '흙·모래 캐기', dagger: '싸우기' };

/** One line about a bag item: its name, how many, and what it is for. Pure, for the bag's name line. */
export function itemInfo(s: Stack | null): string {
  if (!s) return '';
  const def = ITEMS[s.item];
  const name = def?.name ?? BLOCKS[s.item as Block]?.name ?? '알 수 없는 물건';
  const parts = [s.count > 1 ? `${name} ${s.count}개` : name];
  if (def?.food) parts.push(`먹으면 기력 +${def.food}${def.heal ? ` · 체력 +${def.heal}` : ''}`);
  if (def?.tool) parts.push(`${KIND_USE[def.tool.kind] ?? ''}${s.durability != null ? ` · 내구도 ${s.durability}/${def.tool.durability}` : ''}`);
  else if (s.item < 256) parts.push('놓을 수 있는 블록');
  return parts.join(' · ');
}
