import type { SubDelta } from '../../../shared/src/delta';
import type { Stack } from '../../../shared/src/protocol';

export type PlayerRecord = { key: string; name: string; pos: [number, number, number]; inventory: (Stack | null)[]; stats: { hp: number; stamina: number }; lastSeen: number };

export interface WorldPersist {
  migrate(): void;
  loadSub(cx: number, cy: number, cz: number): SubDelta;
  queue(cx: number, cy: number, cz: number, d: SubDelta): void;
  flush(): number;
  savePlayer(p: PlayerRecord): void;
  loadPlayer(key: string): PlayerRecord | null;
  meta(key: string): string | null;
  setMeta(key: string, value: string): void;
  allSubKeys(): string[];
}
