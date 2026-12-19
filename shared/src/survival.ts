export const DAY_MS = 20 * 60_000;
export const DAYLIGHT_MS = 13 * 60_000;
export const MAX_HP = 10;
export const MAX_STAMINA = 10;
/** Move flag bits: 2 = on ground, 4 = flying, 8 = sprinting. */
export const MOVE_GROUND = 2, MOVE_FLY = 4, MOVE_SPRINT = 8;
export type Stats = { hp: number; stamina: number };

export function timeOfDay(nowMs: number, epochMs: number): { phase: 'day' | 'night'; t: number } {
  const m = (((nowMs - epochMs) % DAY_MS) + DAY_MS) % DAY_MS;
  return m < DAYLIGHT_MS ? { phase: 'day', t: m / DAYLIGHT_MS } : { phase: 'night', t: (m - DAYLIGHT_MS) / (DAY_MS - DAYLIGHT_MS) };
}

/** 1 hp per block fallen beyond 3 (design §3.5). */
export function fallDamage(blocksFallen: number): number { return Math.max(0, Math.floor(blocksFallen) - 3); }

/** sprint: per second; mine: per block broken; jump: per jump. */
export function staminaCost(action: 'sprint' | 'mine' | 'jump'): number {
  return action === 'sprint' ? 0.15 : action === 'mine' ? 0.05 : 0.05;
}
export function canSprint(s: Stats): boolean { return s.stamina > 0; }
