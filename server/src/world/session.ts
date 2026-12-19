export interface Conn { id: string; send(buf: ArrayBuffer): void; close(code: number, reason: string): void }

export const MAX_PLAYERS = 15;
export const RESERVE_MS = 30_000;

export type SeatState = { online: Set<string>; reserved: Map<string, number>; ownerKey: string };

/**
 * Seat rules (design §5.4): 15 seats in total; while the owner is neither online nor holding a
 * reservation, one seat stays free for them (regular players: 14). A dropped player keeps their
 * seat for 30 s. Must run synchronously so two joins can't both take the last seat.
 */
export function admit(s: SeatState, who: { key: string; isOwner: boolean }, now: number): 'ok' | 'WORLD_FULL' {
  for (const [k, exp] of s.reserved) if (exp <= now) s.reserved.delete(k);
  if (s.online.has(who.key) || s.reserved.has(who.key)) return 'ok';
  const used = s.online.size + s.reserved.size;
  if (who.isOwner) return used < MAX_PLAYERS ? 'ok' : 'WORLD_FULL';
  const ownerHere = s.online.has(s.ownerKey) || s.reserved.has(s.ownerKey);
  return used < (ownerHere ? MAX_PLAYERS : MAX_PLAYERS - 1) ? 'ok' : 'WORLD_FULL';
}
