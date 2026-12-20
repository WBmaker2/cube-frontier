import { Block, BLOCKS } from '../../../shared/src/blocks';
import { C, S, type MobPose } from '../../../shared/src/protocol';
import { attackDamage } from '../../../shared/src/items';
import { addItem, wearTool } from '../../../shared/src/inventory';
import { timeOfDay } from '../../../shared/src/survival';
import { MobSystem, ACTIVE_RADIUS, type BlockQuery, type PlayerPos } from './mobs';
import { sendInv } from './inventorySystem';
import type { WorldCore } from './WorldCore';

const MOB_TICK_MS = 200;
const SPAWN_MS = 1000;
const SEND_CAP = 30;
const HIT_RANGE = 4;
const HIT_COOLDOWN_MS = 400;
const LIGHTS = new Set<number>([Block.Glowstone, Block.LanternShroom]);

/** Rough light for spawning: sky exposure (day 15 / night 4) or nearby light blocks. */
export function makeLightQuery(core: WorldCore, phase: () => 'day' | 'night'): BlockQuery {
  return {
    blockAt: (x, y, z) => core.blockAt(x, y, z),
    light: (x, y, z) => {
      let best = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++)
        if (LIGHTS.has(core.blockAt(x + dx, y + dy, z + dz))) best = Math.max(best, 15 - Math.abs(dx) - Math.abs(dy) - Math.abs(dz));
      let sky = true;
      for (let yy = y + 1; yy < 128; yy++) if (BLOCKS[core.blockAt(x, yy, z)]?.opaque) { sky = false; break; }
      return Math.max(best, sky ? (phase() === 'day' ? 15 : 4) : 0);
    },
  };
}

export function installMobs(core: WorldCore): MobSystem {
  const mobs = new MobSystem(core.seed, { peaceful: () => core.mode === 'creative' || !core.monsters });
  const phase = () => timeOfDay(core.now, core.epoch).phase;
  const world = makeLightQuery(core, phase);
  let mobAcc = 0, spawnAcc = 0, last = core.now;
  const positions = (): PlayerPos[] => [...core.players.values()].filter((p) => !p.spectator).map((p) => ({ id: p.slot, pos: p.pos, dead: p.dead }));
  mobs.onHit = (pid, dmg) => { const p = [...core.players.values()].find((q) => q.slot === pid); if (p) core.damage(p, dmg, 'mob'); };

  core.addHooks({
    onTick: () => {
      const dt = Math.min(1000, core.now - last); last = core.now;
      if (core.paused) return; // teacher pause: mobs stand still
      if (mobs.peaceful()) mobs.clearHostile(); // night monsters were just turned off
      mobAcc += dt; spawnAcc += dt;
      if (spawnAcc >= SPAWN_MS) { spawnAcc = 0; mobs.spawnTick(positions(), world, phase()); }
      if (mobAcc < MOB_TICK_MS) return;
      const poses = mobs.tick(mobAcc, positions(), world, phase());
      mobAcc = 0;
      for (const p of core.players.values()) {
        const near = poses
          .map((m) => ({ m, d: Math.hypot(m.x - p.pos[0], m.z - p.pos[2]) }))
          .filter((x) => x.d <= ACTIVE_RADIUS).sort((a, b) => a.d - b.d).slice(0, SEND_CAP).map((x) => x.m as MobPose);
        if (near.length || mobs.count()) core.send(p, { t: S.Mobs, list: near });
      }
    },
    onMessage: (p, m) => {
      if (m.t !== C.Attack || m.kind !== 1) return false;
      const mob = mobs.get(m.target);
      if (!mob || core.now - p.lastHitAt < HIT_COOLDOWN_MS) return true;
      if (Math.hypot(mob.pos[0] - p.pos[0], mob.pos[1] - p.pos[1], mob.pos[2] - p.pos[2]) > HIT_RANGE) return true;
      p.lastHitAt = core.now;
      const held = m.slot < 8 ? p.inventory[m.slot]?.item ?? null : null;
      const drops = mobs.hurt(m.target, attackDamage(held), p.slot);
      if (core.mode !== 'creative' && m.slot < 8 && wearTool({ slots: p.inventory }, m.slot) && !drops) sendInv(core, p);
      if (drops) { for (const d of drops) addItem({ slots: p.inventory }, d.item, d.count); sendInv(core, p); }
      return true;
    },
  });
  return mobs;
}
