import type { PlayerRecord } from './persistence';

/** World backup file (admin backup/restore, single-player export/import). Pure data: used by the server and the browser. */
export type WorldBackup = { meta: Record<string, string | null>; deltas: { k: string; d: [number, number][] }[]; players: PlayerRecord[] };
export const BACKUP_META = ['id', 'name', 'seed', 'owner', 'mode', 'pvp', 'createdAt', 'lastActiveAt', 'spawn', 'epoch', 'goal', 'chatOff', 'template', 'signs', 'monsters', 'regrow', 'soulChests'];
export const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

export function validBackup(b: WorldBackup): boolean {
  if (!b || typeof b !== 'object' || !b.meta || typeof b.meta !== 'object' || !Array.isArray(b.deltas) || !Array.isArray(b.players)) return false;
  if (!b.meta.seed && b.meta.seed !== '0') return false;
  for (const e of b.deltas) {
    if (!e || typeof e.k !== 'string' || !Array.isArray(e.d)) return false;
    const c = e.k.split(',').map(Number);
    if (c.length !== 3 || !c.every((n) => int(n, 0, 255))) return false;
    for (const pair of e.d) if (!Array.isArray(pair) || !int(pair[0], 0, 4095) || !int(pair[1], 0, 255)) return false;
  }
  for (const p of b.players) {
    if (!p || typeof p.key !== 'string' || typeof p.name !== 'string' || !Array.isArray(p.pos) || p.pos.length !== 3 || !p.pos.every(Number.isFinite)) return false;
    if (!Array.isArray(p.inventory) || !p.stats || typeof p.stats !== 'object') return false;
  }
  return true;
}
