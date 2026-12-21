import { Block, BLOCKS } from '../../../shared/src/blocks';
import { Mob, MOBS } from '../../../shared/src/mobs';
import { mulberry32 } from '../../../shared/src/rng';
import { WORLD_X, WORLD_Z } from '../../../shared/src/coords';
import type { MobPose } from '../../../shared/src/protocol';
export { Mob };

export const MAX_MOBS = 60;
export const ACTIVE_RADIUS = 64;
const DESPAWN_RADIUS = 96;
const LOCAL_CAP = 24; // mobs within 48 blocks of a spawn spot
const CHASE_RADIUS = 16;
const FLEE_RADIUS = 3;
const ATTACK_RANGE = 1.5;
const ATTACK_COOLDOWN = 1000;
const GLOW_RADIUS = 4;

export interface BlockQuery { blockAt(x: number, y: number, z: number): number; light(x: number, y: number, z: number): number }
export type PlayerPos = { id: number; pos: [number, number, number]; dead: boolean };
export type TimePhase = 'day' | 'night';
export interface MobState { id: number; kind: Mob; pos: [number, number, number]; yaw: number; hp: number; dir: [number, number]; wanderMs: number; cooldown: number; glowMs: number; nearGlow: boolean; aggro: number | null }

const solid = (b: number) => BLOCKS[b as Block]?.solid ?? false;

/** Server-side creature simulation (design §3.6): pure, tick-driven, capped. */
export class MobSystem {
  private mobs = new Map<number, MobState>();
  private nextId = 1;
  private rnd: () => number;
  onHit: (playerId: number, damage: number, kind: Mob) => void = () => {};
  constructor(seed: number, private opts: { peaceful?: boolean | (() => boolean) } = {}) { this.rnd = mulberry32(seed ^ 0x5eed); }

  count() { return this.mobs.size; }
  /** No hostile creatures spawn (creative worlds, or survival worlds with night monsters turned off). */
  peaceful() { const p = this.opts.peaceful; return typeof p === 'function' ? p() : !!p; }
  /** Takes every hostile creature out of the world (when night monsters are turned off). */
  clearHostile() { for (const [id, m] of this.mobs) if (MOBS[m.kind].hostile) this.mobs.delete(id); }
  all() { return [...this.mobs.values()]; }
  get(id: number) { return this.mobs.get(id); }
  /** Creatures of a kind within r blocks of pos (any kind when omitted). */
  near(pos: readonly number[], r: number, kind?: Mob): MobState[] {
    return [...this.mobs.values()].filter((m) => (kind == null || m.kind === kind) && Math.hypot(m.pos[0] - pos[0], m.pos[1] - pos[1], m.pos[2] - pos[2]) <= r);
  }
  add(kind: Mob, pos: [number, number, number]): number {
    const id = this.nextId++; if (this.nextId > 65000) this.nextId = 1;
    this.mobs.set(id, { id, kind, pos: [...pos], yaw: 0, hp: MOBS[kind].hp, dir: [0, 0], wanderMs: 0, cooldown: 0, glowMs: 0, nearGlow: false, aggro: null });
    return id;
  }

  /** Damages a mob. Returns its drops when it dies, otherwise null. */
  hurt(id: number, dmg: number, attacker?: number): { item: number; count: number }[] | null {
    const m = this.mobs.get(id); if (!m) return null;
    m.hp -= dmg;
    if (attacker != null) m.aggro = attacker;
    if (m.hp > 0) return null;
    this.mobs.delete(id);
    const out: { item: number; count: number }[] = [];
    for (const [item, min, max] of MOBS[m.kind].drops) { const n = min + Math.floor(this.rnd() * (max - min + 1)); if (n > 0) out.push({ item, count: n }); }
    return out;
  }

  tick(dtMs: number, players: PlayerPos[], world: BlockQuery, time: TimePhase): MobPose[] {
    const alive = players.filter((p) => !p.dead);
    if (!alive.length || !this.mobs.size) return [];
    const dt = dtMs / 1000, out: MobPose[] = [];
    for (const m of this.mobs.values()) {
      let near: PlayerPos | null = null, nd = Infinity;
      for (const p of alive) { const d = Math.hypot(p.pos[0] - m.pos[0], p.pos[2] - m.pos[2]); if (d < nd) { nd = d; near = p; } }
      if (!near || nd > ACTIVE_RADIUS) continue;
      this.step(m, near, nd, dt, dtMs, world, time);
      out.push({ id: m.id, kind: m.kind, x: m.pos[0], y: m.pos[1], z: m.pos[2], yaw: m.yaw, hp: m.hp });
    }
    return out;
  }

  private step(m: MobState, near: PlayerPos, nd: number, dt: number, dtMs: number, w: BlockQuery, time: TimePhase) {
    const def = MOBS[m.kind];
    m.cooldown = Math.max(0, m.cooldown - dtMs);
    let speed = def.speed, dir: [number, number] = m.dir;
    const toward: [number, number] = nd > 0.01 ? [(near.pos[0] - m.pos[0]) / nd, (near.pos[2] - m.pos[2]) / nd] : [0, 0];
    if (def.hostile && (nd < CHASE_RADIUS || m.aggro === near.id)) {
      if (m.kind === Mob.ShadowMossling) {
        m.glowMs -= dtMs;
        if (m.glowMs <= 0) { m.glowMs = 1000; m.nearGlow = this.glowNear(m, w); }
        if (m.nearGlow) speed /= 2;
      }
      if (nd <= ATTACK_RANGE && Math.abs(near.pos[1] - m.pos[1]) < 2) {
        dir = [0, 0];
        if (m.cooldown <= 0) { m.cooldown = ATTACK_COOLDOWN; this.onHit(near.id, def.damage, m.kind); }
      } else dir = toward;
    } else if (m.kind === Mob.HopRabbit && nd < FLEE_RADIUS) {
      dir = [-toward[0], -toward[1]];
    } else if (m.kind === Mob.FireflySpirit && time === 'night' && nd < 12) {
      dir = nd > 3 ? toward : [0, 0];
    } else {
      m.wanderMs -= dtMs;
      if (m.wanderMs <= 0) {
        m.wanderMs = 2000 + this.rnd() * 3000;
        const a = this.rnd() * Math.PI * 2;
        m.dir = this.rnd() < 0.4 ? [0, 0] : [Math.cos(a), Math.sin(a)];
      }
      dir = m.dir;
      speed *= 0.5;
    }
    if (dir[0] || dir[1]) m.yaw = Math.atan2(-dir[0], -dir[1]);
    this.move(m, dir[0] * speed * dt, dir[1] * speed * dt, dt, w);
  }

  private glowNear(m: MobState, w: BlockQuery) {
    const [x, y, z] = m.pos.map(Math.floor);
    for (let dy = -1; dy <= 2; dy++) for (let dz = -GLOW_RADIUS; dz <= GLOW_RADIUS; dz++) for (let dx = -GLOW_RADIUS; dx <= GLOW_RADIUS; dx++)
      if (w.blockAt(x + dx, y + dy, z + dz) === Block.Glowstone) return true;
    return false;
  }

  private move(m: MobState, dx: number, dz: number, dt: number, w: BlockQuery) {
    const [x, y, z] = m.pos;
    if (m.kind === Mob.FireflySpirit) { m.pos = [x + dx, y, z + dz]; return; }
    const nx = Math.min(WORLD_X - 0.5, Math.max(0.5, x + dx)), nz = Math.min(WORLD_Z - 0.5, Math.max(0.5, z + dz));
    const fy = Math.floor(y);
    if (dx || dz) {
      const bx = Math.floor(nx), bz = Math.floor(nz);
      if (!solid(w.blockAt(bx, fy, bz)) && !solid(w.blockAt(bx, fy + 1, bz))) { m.pos[0] = nx; m.pos[2] = nz; }
      else if (!solid(w.blockAt(bx, fy + 1, bz)) && !solid(w.blockAt(bx, fy + 2, bz))) { m.pos = [nx, fy + 1, nz]; }
      else m.wanderMs = 0; // blocked: pick a new direction
    }
    const cx = Math.floor(m.pos[0]), cz = Math.floor(m.pos[2]);
    if (!solid(w.blockAt(cx, Math.floor(m.pos[1]) - 1, cz)) && m.pos[1] > 1) {
      const ny = m.pos[1] - Math.min(1, 12 * dt);
      m.pos[1] = solid(w.blockAt(cx, Math.floor(ny), cz)) ? Math.floor(ny) + 1 : ny;
    }
  }

  /** One spawn attempt per alive player plus despawning of far / out-of-season mobs. */
  spawnTick(players: PlayerPos[], w: BlockQuery, time: TimePhase) {
    const alive = players.filter((p) => !p.dead);
    if (!alive.length) return;
    for (const m of [...this.mobs.values()]) {
      const nd = Math.min(...alive.map((p) => Math.hypot(p.pos[0] - m.pos[0], p.pos[2] - m.pos[2])));
      if (nd > DESPAWN_RADIUS || (m.kind === Mob.FireflySpirit && time === 'day') || (m.kind === Mob.ShadowMossling && time === 'day' && this.rnd() < 0.05)) this.mobs.delete(m.id);
    }
    for (const p of alive) {
      if (this.mobs.size >= MAX_MOBS) return;
      const a = this.rnd() * Math.PI * 2, r = 20 + this.rnd() * 20;
      const x = Math.floor(p.pos[0] + Math.cos(a) * r), z = Math.floor(p.pos[2] + Math.sin(a) * r);
      if (x < 1 || z < 1 || x >= WORLD_X - 1 || z >= WORLD_Z - 1) continue;
      let y = -1;
      for (let yy = Math.min(126, Math.floor(p.pos[1]) + 12); yy >= Math.max(1, Math.floor(p.pos[1]) - 12); yy--)
        if (!solid(w.blockAt(x, yy, z)) && !solid(w.blockAt(x, yy + 1, z)) && solid(w.blockAt(x, yy - 1, z))) { y = yy; break; }
      if (y < 0) continue;
      let local = 0;
      for (const m of this.mobs.values()) if (Math.hypot(m.pos[0] - x, m.pos[2] - z) < 48) local++;
      if (local >= LOCAL_CAP) continue;
      const kind = this.pickKind(x, y, z, w, time);
      if (kind && this.peaceful() && MOBS[kind].hostile) continue;
      if (kind) this.add(kind, [x + 0.5, kind === Mob.FireflySpirit ? y + 1.5 : y, z + 0.5]);
    }
  }

  private pickKind(x: number, y: number, z: number, w: BlockQuery, time: TimePhase): Mob | null {
    const light = w.light(x, y, z);
    const ground = w.blockAt(x, y - 1, z);
    const roll = this.rnd();
    if (y < 40 && light <= 7) return roll < 0.6 ? Mob.StoneShell : null;
    if (time === 'night' && ground === Block.Clay && roll < 0.3) return Mob.MarshToad; // marsh nights glow with toads
    if (time === 'night' && light <= 7) return roll < 0.55 ? Mob.ShadowMossling : roll < 0.7 ? Mob.FireflySpirit : null;
    if (time === 'night') return roll < 0.2 ? Mob.FireflySpirit : null;
    if (ground === Block.MossDirt) return roll < 0.5 ? Mob.FluffSheep : roll < 0.85 ? Mob.HopRabbit : null;
    if (ground === Block.FrostSnow) return roll < 0.5 ? Mob.FrostPuff : null;
    if (ground === Block.RedSandstone) return roll < 0.4 ? Mob.CanyonGecko : null;
    if (ground === Block.Clay) return roll < 0.5 ? Mob.MarshToad : null;
    return null;
  }
}
