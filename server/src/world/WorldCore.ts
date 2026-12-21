import { Block, BLOCKS } from '../../../shared/src/blocks';
import { pointInBlock } from '../../../shared/src/shapes';
import { toSub, subKey, SUBS_Y, subInWorld } from '../../../shared/src/coords';
import { generateSub, spawnPoint, type Template } from '../../../shared/src/worldgen';
import { encodeDelta, type SubDelta } from '../../../shared/src/delta';
import { C, S, decodeClient, encodeServer, type ClientMsg, type ServerMsg, type Stack } from '../../../shared/src/protocol';
import { MOVE_FLY } from '../../../shared/src/survival';
import { admit, RESERVE_MS, MAX_PLAYERS, type Conn, type SeatState } from './session';
import { validateBlockReq, type BlockReject } from './blockRules';
import type { WorldPersist, PlayerRecord } from './persistence';

export type GameMode = 'survival' | 'creative';
export interface WorldInit { template?: Template; worldId: string; seed: number; ownerKey: string; persist: WorldPersist; now: () => number; mode: GameMode; pvp?: boolean; epoch?: number }

export interface PlayerState {
  key: string; nickname: string; conn: Conn; slot: number; isOwner: boolean;
  pos: [number, number, number]; yaw: number; pitch: number; flags: number; lastMoveAt: number;
  sentCols: Set<string>; badMsgs: number; lastChatAt: number;
  inventory: (Stack | null)[]; stats: { hp: number; stamina: number };
  dead: boolean; fallPeak: number | null; mudMs: number; lastHitAt: number; mutedUntil: number;
  /** Movement checks: metres left this second, height gained since last support, time airborne. */
  moveBudget: number; airRise: number; airMs: number;
  /** Breath under water, 0..10 (drowning, design §3.5). */
  air: number;
  /** Owner-only spectating: hidden, no collisions, cannot change the world, takes no damage. */
  spectator: boolean;
  /** Explorer-journal entries unlocked in this world, and blocks placed so far (for 'builder'). */
  journal: string[]; placed: number;
}

const DELTA_RADIUS = 8; // sub columns
export const FLUSH_MS = 30_000;
const MAX_BAD = 10;
const EYE = 1.62;
const MOVE_MARGIN = 1.2, HALF_W = 0.3, MAX_JUMP = 1.6, HOVER_MS = 1500;

export class WorldCore {
  readonly seats: SeatState;
  readonly players = new Map<string, PlayerState>(); // by conn id
  private deltas = new Map<string, SubDelta>();
  private baseCache = new Map<string, Uint8Array>();
  /** Where new players and respawns start; the owner can move it (/시작점). */
  spawn: [number, number, number];
  readonly epoch: number;
  mode: GameMode; pvp: boolean;
  /** Hostile night creatures in survival (the world owner can turn them off). */
  monsters = true;
  lastRejection: BlockReject | null = null;
  /** Teacher pause: everyone but the owner is frozen, mobs stop, nobody takes damage. */
  paused = false;
  private lastFlush = 0;
  /** Hooks for later systems (inventory/survival/mobs/chat). */
  hooks: {
    onMessage?: (p: PlayerState, m: ClientMsg) => boolean; // return true if handled
    onBlockBroken?: (p: PlayerState, x: number, y: number, z: number, b: Block, slot: number) => void;
    canBreak?: (p: PlayerState, b: Block, slot: number) => boolean;
    canPlace?: (p: PlayerState, block: number, slot: number) => boolean;
    onPlaced?: (p: PlayerState, block: number, slot: number, x?: number, y?: number, z?: number) => void;
    onJoin?: (p: PlayerState) => void;
    onTick?: () => void;
    /** Runs just before blocks are written to storage (every 30 s and when the last player leaves). */
    onFlush?: () => void;
    onMoved?: (p: PlayerState, prevY: number) => void;
    onDeath?: (p: PlayerState, cause: string) => void;
    onCrafted?: (p: PlayerState, recipeId: string) => void;
  } = {};

  /** Adds a system's hooks on top of existing ones: onMessage stops at the first handler that returns true, canPlace needs every system to agree, the rest all run. */
  addHooks(h: WorldCore['hooks']) {
    const prev = { ...this.hooks };
    const both = <K extends keyof WorldCore['hooks']>(k: K) => (prev[k] && h[k] ? true : false);
    this.hooks = {
      onMessage: both('onMessage') ? (p, m) => prev.onMessage!(p, m) || h.onMessage!(p, m) : prev.onMessage ?? h.onMessage,
      canPlace: both('canPlace') ? (p, b, s) => prev.canPlace!(p, b, s) && h.canPlace!(p, b, s) : prev.canPlace ?? h.canPlace,
      canBreak: both('canBreak') ? (p, b, s) => prev.canBreak!(p, b, s) && h.canBreak!(p, b, s) : prev.canBreak ?? h.canBreak,
      onBlockBroken: both('onBlockBroken') ? (...a) => { prev.onBlockBroken!(...a); h.onBlockBroken!(...a); } : prev.onBlockBroken ?? h.onBlockBroken,
      onPlaced: both('onPlaced') ? (...a: [PlayerState, number, number, number?, number?, number?]) => { prev.onPlaced!(...a); h.onPlaced!(...a); } : prev.onPlaced ?? h.onPlaced,
      onJoin: both('onJoin') ? (p) => { prev.onJoin!(p); h.onJoin!(p); } : prev.onJoin ?? h.onJoin,
      onTick: both('onTick') ? () => { prev.onTick!(); h.onTick!(); } : prev.onTick ?? h.onTick,
      onFlush: both('onFlush') ? () => { prev.onFlush!(); h.onFlush!(); } : prev.onFlush ?? h.onFlush,
      onMoved: both('onMoved') ? (p, y) => { prev.onMoved!(p, y); h.onMoved!(p, y); } : prev.onMoved ?? h.onMoved,
      onDeath: both('onDeath') ? (p, c) => { prev.onDeath!(p, c); h.onDeath!(p, c); } : prev.onDeath ?? h.onDeath,
      onCrafted: both('onCrafted') ? (p, r) => { prev.onCrafted!(p, r); h.onCrafted!(p, r); } : prev.onCrafted ?? h.onCrafted,
    };
  }

  constructor(private init: WorldInit) {
    this.seats = { online: new Set(), reserved: new Map(), ownerKey: init.ownerKey };
    this.mode = init.mode; this.pvp = init.pvp ?? false;
    this.monsters = init.persist.meta('monsters') !== '0';
    const sp = init.persist.meta('spawn');
    this.spawn = sp ? JSON.parse(sp) : spawnPoint(init.seed, init.template);
    if (!sp) init.persist.setMeta('spawn', JSON.stringify(this.spawn));
    const ep = init.persist.meta('epoch');
    this.epoch = ep ? Number(ep) : init.epoch ?? init.now();
    if (!ep) init.persist.setMeta('epoch', String(this.epoch));
    this.lastFlush = init.now();
  }

  /** True while someone is connected: the DO keeps its tick interval only then. */
  get wantsTimer() { return this.players.size > 0; }

  get now() { return this.init.now(); }
  get seed() { return this.init.seed; }
  get persist() { return this.init.persist; }
  get onlineCount() { return this.seats.online.size; }

  // ---------- connection lifecycle ----------
  join(conn: Conn, who: { key: string; nickname: string; mutedUntil?: number }): 'ok' | 'WORLD_FULL' {
    const isOwner = who.key === this.init.ownerKey;
    // replace an existing connection of the same player
    for (const [cid, p] of this.players) if (p.key === who.key) { p.conn.close(4000, 'replaced'); this.removePlayer(cid, false); }
    const r = admit(this.seats, { key: who.key, isOwner }, this.now);
    if (r !== 'ok') {
      conn.send(encodeServer({ t: S.Error, code: r }));
      conn.close(4001, r);
      return r;
    }
    this.seats.reserved.delete(who.key);
    this.seats.online.add(who.key);
    const used = new Set([...this.players.values()].map((p) => p.slot));
    let slot = 1; while (used.has(slot) && slot <= MAX_PLAYERS) slot++;
    const rec = this.init.persist.loadPlayer(who.key);
    // Left on the death screen last time: come back alive at the spawn point.
    if (rec && rec.stats.hp <= 0) { rec.stats = { hp: 10, stamina: Math.max(5, rec.stats.stamina) }; rec.pos = [...this.spawn]; }
    const p: PlayerState = {
      key: who.key, nickname: who.nickname, conn, slot, isOwner,
      pos: rec?.pos ?? [...this.spawn], yaw: 0, pitch: 0, flags: 0, lastMoveAt: this.now,
      sentCols: new Set(), badMsgs: 0, lastChatAt: 0,
      inventory: rec?.inventory ?? [], stats: rec?.stats ?? { hp: 10, stamina: 10 },
      dead: false, fallPeak: null, mudMs: 0, lastHitAt: 0, mutedUntil: who.mutedUntil ?? 0,
      moveBudget: 0, airRise: 0, airMs: 0, air: 10, spectator: false,
      journal: rec?.journal ?? [], placed: rec?.placed ?? 0,
    };
    this.players.set(conn.id, p);
    this.resetMovement(p);
    this.send(p, { t: S.Welcome, seed: this.init.seed, playerId: slot, spawn: p.pos, epoch: this.epoch, now: this.now, pvp: this.pvp, mode: (this.mode === 'creative' ? 1 : 0) | (this.init.template === 'flat' ? 2 : 0) | (this.monsters ? 0 : 4), isOwner });
    for (const o of this.players.values()) {
      if (o === p) continue;
      if (!o.spectator) this.send(p, { t: S.PlayerInfo, id: o.slot, name: o.nickname, left: false });
      this.send(o, { t: S.PlayerInfo, id: p.slot, name: p.nickname, left: false });
    }
    if (this.paused) this.sendMode(p);
    this.hooks.onJoin?.(p);
    this.sendNearbyDeltas(p);
    return 'ok';
  }

  leave(connId: string) { this.removePlayer(connId, true); }

  private removePlayer(connId: string, reserve: boolean) {
    const p = this.players.get(connId);
    if (!p) return;
    this.players.delete(connId);
    this.seats.online.delete(p.key);
    if (reserve) this.seats.reserved.set(p.key, this.now + RESERVE_MS);
    this.savePlayer(p);
    for (const o of this.players.values()) this.send(o, { t: S.PlayerInfo, id: p.slot, name: p.nickname, left: true });
    if (this.players.size === 0) { this.hooks.onFlush?.(); this.init.persist.flush(); }
  }

  savePlayer(p: PlayerState) {
    const rec: PlayerRecord = { key: p.key, name: p.nickname, pos: p.pos, inventory: p.inventory, stats: p.stats, lastSeen: this.now, journal: p.journal, placed: p.placed };
    this.init.persist.savePlayer(rec);
  }

  kick(connId: string, code: string) {
    const p = this.players.get(connId); if (!p) return;
    this.send(p, { t: S.Error, code });
    p.conn.close(4002, code);
    this.removePlayer(connId, false);
  }

  // ---------- messages ----------
  onMessage(connId: string, data: ArrayBuffer | string) {
    const p = this.players.get(connId);
    if (!p) return;
    const m = typeof data === 'string' ? null : decodeClient(data);
    if (!m) {
      if (++p.badMsgs > MAX_BAD) { p.conn.close(1008, 'bad messages'); this.removePlayer(connId, false); }
      return;
    }
    if (m.t === C.Respawn) { this.respawn(p); return; }
    if (p.dead && m.t !== C.Chat) return;
    if (this.blocked(p, m)) return;
    if (this.hooks.onMessage?.(p, m)) return;
    switch (m.t) {
      case C.Move: this.onMove(p, m); break;
      case C.BlockReq: this.onBlockReq(p, m); break;
      default: break;
    }
  }

  /** Spectators and (during a pause) everyone but the owner may not change the world. Returns true when the message was refused. */
  private blocked(p: PlayerState, m: ClientMsg): boolean {
    const frozen = this.paused && !p.isOwner;
    if (frozen && m.t === C.Move) {
      if (Math.abs(m.x - p.pos[0]) + Math.abs(m.y - p.pos[1]) + Math.abs(m.z - p.pos[2]) > 0.01) this.send(p, { t: S.Correct, x: p.pos[0], y: p.pos[1], z: p.pos[2] });
      p.lastMoveAt = this.now;
      return true;
    }
    if (!frozen && !p.spectator) return false;
    const acts = m.t === C.BlockReq || m.t === C.SignText || m.t === C.Attack || m.t === C.Use || m.t === C.Eat || (p.spectator && m.t === C.Craft);
    if (acts && m.t === C.BlockReq) this.reject(p, 'PAUSED', m);
    return acts;
  }

  setSpectator(p: PlayerState, on: boolean) {
    if (p.spectator === on) return;
    p.spectator = on;
    for (const o of this.players.values()) if (o !== p) this.send(o, { t: S.PlayerInfo, id: p.slot, name: p.nickname, left: on });
    if (!on) this.settle(p);
    this.resetMovement(p);
    this.sendMode(p);
  }
  setPaused(on: boolean) {
    this.paused = on;
    for (const p of this.players.values()) { this.resetMovement(p); this.sendMode(p); }
  }
  sendMode(p: PlayerState) { this.send(p, { t: S.Mode, spectator: p.spectator, paused: this.paused && !p.isOwner }); }

  /** Moves a player out of any wall and down onto the ground, with no fall damage (used after spectating). */
  private settle(p: PlayerState) {
    const [x, , z] = p.pos;
    let y = Math.max(1, Math.floor(p.pos[1]));
    while (y < 127 && this.insideWall(x, y, z)) y++;
    while (y > 0 && !this.onGround([x, y, z])) y--;
    p.pos = [x, y, z]; p.fallPeak = null; p.airRise = 0; p.airMs = 0;
    this.send(p, { t: S.Correct, x, y, z });
  }

  /** Walking speed with a 20 % margin; the budget refills with real time, so sending more messages buys nothing. */
  private moveRate(p: PlayerState) { return (this.mode === 'creative' || p.spectator ? 10 : this.allowSprint(p) ? 5.6 : 4.3) * MOVE_MARGIN; }
  private resetMovement(p: PlayerState) { p.moveBudget = this.moveRate(p) + 0.5; p.airRise = 0; p.airMs = 0; p.lastMoveAt = this.now; }
  private climbable(x: number, y: number, z: number) { const b = this.inWorldBlock(Math.floor(x), Math.floor(y + 0.05), Math.floor(z)); return b === Block.Water || b === Block.Ladder; }
  /** Server-derived ground: a solid block under any corner of the feet, or water/ladder at the feet. */
  onGround(pos: readonly number[]) {
    const [x, y, z] = pos;
    if (this.climbable(x, y, z)) return true;
    for (const dx of [-HALF_W, HALF_W]) for (const dz of [-HALF_W, HALF_W]) if (this.solidAt(x + dx, y - 0.05, z + dz)) return true;
    return false;
  }
  private insideWall(x: number, y: number, z: number) { return this.solidAt(x, y + 0.05, z) || this.solidAt(x, y + 1.2, z); }
  /** Is this point inside a solid part of a block (half blocks and steps count only where they are)? */
  private solidAt(x: number, y: number, z: number) { return pointInBlock(this.inWorldBlock(Math.floor(x), Math.floor(y), Math.floor(z)), x, y, z); }

  private onMove(p: PlayerState, m: Extract<ClientMsg, { t: C.Move }>) {
    const now = this.now;
    const elapsed = Math.min(2, Math.max(0, (now - p.lastMoveAt) / 1000));
    p.lastMoveAt = now;
    const rate = this.moveRate(p);
    p.moveBudget = Math.min(rate + 0.5, p.moveBudget + rate * elapsed);
    const survival = this.mode !== 'creative';
    const horiz = Math.hypot(m.x - p.pos[0], m.z - p.pos[2]);
    const up = m.y - p.pos[1];
    if (p.spectator) {
      // No wall or flight checks while spectating; only speed and the world's height.
      if (horiz > p.moveBudget || m.y < -1 || m.y > 200 || Math.abs(up) > 10 * MOVE_MARGIN * Math.max(elapsed, 0.05) + 1.5) { this.send(p, { t: S.Correct, x: p.pos[0], y: p.pos[1], z: p.pos[2] }); return; }
      p.moveBudget -= horiz;
      const oldCol = `${p.pos[0] >> 4},${p.pos[2] >> 4}`;
      p.pos = [m.x, m.y, m.z]; p.yaw = m.yaw; p.pitch = m.pitch; p.flags = m.flags;
      if (`${m.x >> 4},${m.z >> 4}` !== oldCol) this.sendNearbyDeltas(p);
      return;
    }
    const wasGrounded = this.onGround(p.pos);
    if (wasGrounded) { p.airRise = 0; p.airMs = 0; }
    let bad = horiz > p.moveBudget || m.y < -1 || m.y > 200
      || (this.insideWall(m.x, m.y, m.z) && !this.insideWall(p.pos[0], p.pos[1], p.pos[2]));
    if (!survival) bad ||= up > 10 * MOVE_MARGIN * Math.max(elapsed, 0.05) + 1.5;
    else if (up > 0) bad ||= up > 9 * Math.max(elapsed, 0.05) + 1.5 || (!this.climbable(m.x, m.y, m.z) && p.airRise + up > MAX_JUMP);
    if (bad) { this.send(p, { t: S.Correct, x: p.pos[0], y: p.pos[1], z: p.pos[2] }); return; }
    p.moveBudget -= horiz;
    if (up > 0) p.airRise += up;
    const oldCol = `${p.pos[0] >> 4},${p.pos[2] >> 4}`;
    const prevY = p.pos[1];
    p.pos = [m.x, m.y, m.z]; p.yaw = m.yaw; p.pitch = m.pitch;
    p.flags = survival ? m.flags & ~MOVE_FLY : m.flags;
    if (survival && !this.onGround(p.pos)) {
      p.airMs += elapsed * 1000;
      // A jump or a fall lasts well under this; staying up longer without dropping is hovering.
      if (p.airMs > HOVER_MS && m.y >= prevY) { this.dropToGround(p, prevY); return; }
    } else p.airMs = 0;
    this.hooks.onMoved?.(p, prevY);
    if (`${m.x >> 4},${m.z >> 4}` !== oldCol) this.sendNearbyDeltas(p);
  }

  private dropToGround(p: PlayerState, prevY: number) {
    const [x, , z] = p.pos;
    let y = Math.floor(p.pos[1]);
    while (y > 0 && !this.onGround([x, y, z])) y--;
    p.fallPeak = Math.max(p.fallPeak ?? prevY, prevY, p.pos[1]);
    p.pos = [x, y, z]; p.airRise = 0; p.airMs = 0;
    this.send(p, { t: S.Correct, x, y, z });
    this.hooks.onMoved?.(p, prevY);
  }

  private onBlockReq(p: PlayerState, m: Extract<ClientMsg, { t: C.BlockReq }>) {
    const eye: [number, number, number] = [p.pos[0], p.pos[1] + EYE, p.pos[2]];
    const cur = this.inWorldBlock(m.x, m.y, m.z);
    const v = validateBlockReq(m, eye, cur, this.inWorldBlock(m.x, m.y - 1, m.z));
    if (!v.ok) return this.reject(p, v.reason, m);
    if (m.op === 0) {
      if (this.hooks.canBreak && !this.hooks.canBreak(p, cur, m.slot)) return this.reject(p, 'TOO_FAST', m);
      this.setBlock(m.x, m.y, m.z, Block.Air);
      this.hooks.onBlockBroken?.(p, m.x, m.y, m.z, cur, m.slot);
    } else {
      if (this.hooks.canPlace && !this.hooks.canPlace(p, m.block, m.slot)) return this.reject(p, 'NO_ITEM', m);
      this.setBlock(m.x, m.y, m.z, m.block as Block);
      this.hooks.onPlaced?.(p, m.block, m.slot, m.x, m.y, m.z);
    }
    this.lastRejection = null;
  }

  private reject(p: PlayerState, reason: BlockReject, m: { x: number; y: number; z: number }) {
    this.lastRejection = reason;
    // tell the client the real block so its prediction is undone
    if (reason !== 'OUT_OF_WORLD') this.send(p, { t: S.BlockSet, x: m.x, y: m.y, z: m.z, block: this.inWorldBlock(m.x, m.y, m.z) });
  }

  // ---------- world data ----------
  private base(cx: number, cy: number, cz: number): Uint8Array {
    const k = subKey(cx, cy, cz);
    let b = this.baseCache.get(k);
    if (!b) {
      b = generateSub(this.init.seed, cx, cy, cz, this.init.template);
      if (this.baseCache.size > 256) this.baseCache.delete(this.baseCache.keys().next().value!);
      this.baseCache.set(k, b);
    }
    return b;
  }
  delta(cx: number, cy: number, cz: number): SubDelta {
    const k = subKey(cx, cy, cz);
    let d = this.deltas.get(k);
    if (!d) { d = this.init.persist.loadSub(cx, cy, cz); this.deltas.set(k, d); }
    return d;
  }
  private inWorldBlock(x: number, y: number, z: number): Block {
    const { cx, cy, cz, i } = toSub(x, y, z);
    if (!subInWorld(cx, cy, cz) || x < 0 || y < 0 || z < 0) return Block.Air;
    const d = this.delta(cx, cy, cz);
    return (d.has(i) ? d.get(i)! : this.base(cx, cy, cz)[i]) as Block;
  }
  blockAt(x: number, y: number, z: number): Block { return this.inWorldBlock(x, y, z); }

  setBlock(x: number, y: number, z: number, b: Block) {
    const { cx, cy, cz, i } = toSub(x, y, z);
    const d = this.delta(cx, cy, cz);
    if (this.base(cx, cy, cz)[i] === b) d.delete(i); else d.set(i, b);
    this.init.persist.queue(cx, cy, cz, new Map([[i, b]]));
    this.broadcast({ t: S.BlockSet, x, y, z, block: b });
  }

  isSolid(x: number, y: number, z: number) { return BLOCKS[this.inWorldBlock(x, y, z)]?.solid ?? false; }

  private sendNearbyDeltas(p: PlayerState) {
    const pcx = Math.floor(p.pos[0] / 16), pcz = Math.floor(p.pos[2] / 16);
    for (let cz = pcz - DELTA_RADIUS; cz <= pcz + DELTA_RADIUS; cz++) for (let cx = pcx - DELTA_RADIUS; cx <= pcx + DELTA_RADIUS; cx++) {
      const col = `${cx},${cz}`;
      if (p.sentCols.has(col) || !subInWorld(cx, 0, cz)) continue;
      p.sentCols.add(col);
      for (let cy = 0; cy < SUBS_Y; cy++) {
        const d = this.delta(cx, cy, cz);
        if (d.size) this.send(p, { t: S.SubDelta, cx, cy, cz, data: encodeDelta(d) });
      }
    }
  }

  // ---------- periodic ----------
  tick() {
    if (this.now - this.lastFlush >= FLUSH_MS) {
      this.lastFlush = this.now;
      // Players are saved with the blocks so a deploy restart (no webSocketClose) neither loses nor duplicates items.
      for (const p of this.players.values()) this.savePlayer(p);
      this.hooks.onFlush?.();
      this.init.persist.flush();
    }
    for (const p of this.players.values()) this.sendNearbyDeltas(p);
    const list = [...this.players.values()].filter((p) => !p.spectator).map((p) => ({ id: p.slot, x: p.pos[0], y: p.pos[1], z: p.pos[2], yaw: p.yaw }));
    if (list.length > 1) this.broadcast({ t: S.Players, list });
    this.hooks.onTick?.();
  }

  // ---------- helpers ----------
  send(p: PlayerState, m: ServerMsg) { try { p.conn.send(encodeServer(m)); } catch { /* socket gone */ } }
  broadcast(m: ServerMsg, except?: PlayerState) {
    const buf = encodeServer(m);
    for (const p of this.players.values()) if (p !== except) { try { p.conn.send(buf); } catch { /* ignore */ } }
  }
  teleport(connId: string, pos: [number, number, number]) {
    const p = this.players.get(connId); if (!p) return;
    p.pos = [...pos]; p.fallPeak = null; this.resetMovement(p); this.sendNearbyDeltas(p);
  }

  // ---------- health ----------
  sendStats(p: PlayerState) { this.send(p, { t: S.Stats, hp: Math.max(0, Math.ceil(p.stats.hp)), stamina: Math.max(0, Math.ceil(p.stats.stamina)), air: Math.max(0, Math.ceil(p.air - 1e-6)) }); }
  allowSprint(p: PlayerState) { return p.stats.stamina > 0; }
  /** Applies damage (survival only). At 0 hp the player dies: hooks.onDeath runs, then the player waits for Respawn. */
  damage(p: PlayerState, n: number, cause: string) {
    if (p.dead || n <= 0 || this.mode === 'creative' || p.spectator || this.paused) return;
    p.stats.hp = Math.max(0, p.stats.hp - n);
    if (p.stats.hp <= 0) { p.dead = true; this.hooks.onDeath?.(p, cause); }
    this.sendStats(p);
  }
  respawn(p: PlayerState) {
    if (!p.dead) return;
    p.dead = false; p.stats.hp = 10; p.stats.stamina = Math.max(p.stats.stamina, 5);
    p.pos = [...this.spawn]; p.fallPeak = null; p.mudMs = 0; p.air = 10; this.resetMovement(p);
    this.send(p, { t: S.Correct, x: p.pos[0], y: p.pos[1], z: p.pos[2] });
    this.sendStats(p); this.sendNearbyDeltas(p);
  }
  positionOf(connId: string) { return this.players.get(connId)?.pos; }
  slotOf(connId: string) { return this.players.get(connId)?.slot; }
}
