export type StatValues = { hp: number; stamina: number; air: number };

/**
 * Short notes for the bottom of the screen when health, stamina or breath falls past a level that matters
 * (only when it crosses downward, so a value that stays low does not nag). `eat` says how to eat on this device.
 */
export function statAlerts(prev: StatValues, cur: StatValues, eat: string): string[] {
  const out: string[] = [];
  const crossed = (a: number, b: number, level: number) => a > level && b <= level;
  if (cur.hp <= 0) return out; // the fall-down card says the rest
  if (crossed(prev.hp, cur.hp, 3)) out.push(`❤ 체력이 ${cur.hp} 남았어요. 안전한 곳으로 피하고, 기력을 6 이상으로 채우면 체력이 다시 차요.`);
  if (crossed(prev.stamina, cur.stamina, 0)) out.push(`⚡ 기력이 다 떨어져서 달릴 수 없어요. 고기를 ${eat} 먹어서 채워요.`);
  else if (crossed(prev.stamina, cur.stamina, 2)) out.push(`⚡ 기력이 ${cur.stamina} 남았어요. 0이 되면 달릴 수 없어요. 고기를 ${eat} 먹어요.`);
  else if (crossed(prev.stamina, cur.stamina, 5) && cur.hp < 10) out.push('⚡ 기력이 6보다 낮아서 체력이 저절로 차지 않아요. 음식을 먹어 채워요.');
  if (crossed(prev.air, cur.air, 0)) out.push('💧 숨이 없어서 체력이 닳고 있어요. 바로 물 밖으로 올라가요!');
  else if (crossed(prev.air, cur.air, 3)) out.push('💧 숨이 얼마 안 남았어요. 물 밖으로 올라가요.');
  return out;
}
