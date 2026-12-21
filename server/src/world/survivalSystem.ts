import { Block } from '../../../shared/src/blocks';
import { C, S, type Stack } from '../../../shared/src/protocol';
import { ITEMS, attackDamage } from '../../../shared/src/items';
import { addItem, takeFromSlot, wearTool } from '../../../shared/src/inventory';
import { fallDamage, staminaCost, MAX_HP, MAX_STAMINA, MOVE_SPRINT } from '../../../shared/src/survival';
import { inWorld } from '../../../shared/src/coords';
import type { WorldCore, PlayerState } from './WorldCore';
import { sendInv } from './inventorySystem';

export const SOUL_CHEST_MS = 10 * 60_000;
const MUD_DPS = 2;
const PVP_RANGE = 4;
const HIT_COOLDOWN_MS = 400;
const USE_RANGE = 6;
const REGEN_MS = 4000; // +1 hp every 4 s while stamina ≥ 6, costs 0.5 stamina
type SoulChest = { x: number; y: number; z: number; slots: Stack[]; expires: number };

/** Saved soul chests; broken entries and stacks (a hand-edited file) are dropped instead of stopping the world. */
function loadChests(raw: string | null, now: number): SoulChest[] {
  let v: unknown;
  try { v = JSON.parse(raw ?? '[]'); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const out: SoulChest[] = [];
  for (const e of v) {
    if (!e || typeof e !== 'object' || !inWorld(e.x, e.y, e.z) || ![e.x, e.y, e.z].every(Number.isInteger) || !Array.isArray(e.slots)) continue;
    const slots: Stack[] = e.slots.filter((s: any) => s && Number.isInteger(s.item) && ITEMS[s.item] && Number.isInteger(s.count) && s.count > 0 && s.count <= 64)
      .map((s: any) => (s.durability != null && Number.isFinite(s.durability) ? { item: s.item, count: s.count, durability: s.durability } : { item: s.item, count: s.count }));
    // new saves keep the time left; older ones kept the end time
    const expires = Number.isFinite(e.left) ? now + Math.min(SOUL_CHEST_MS, Math.max(0, e.left)) : Number.isFinite(e.expires) ? e.expires : now + SOUL_CHEST_MS;
    out.push({ x: e.x, y: e.y, z: e.z, slots, expires });
  }
  return out;
}

/** Health, stamina, fall/boiling-mud damage, death → soul chest, food, PvP (design §3.5, §4). */
export function installSurvival(core: WorldCore) {
  const persist = core.persist;
  const saved = persist.meta('soulChests');
  const chests = loadChests(saved, core.now);
  // `left` is what remains of the 10 minutes, so the time does not run while the world is closed
  const saveChests = () => persist.setMeta('soulChests', JSON.stringify(chests.map((c) => ({ ...c, left: Math.max(0, c.expires - core.now) }))));
  if (saved != null) saveChests(); // rewrite without anything that was broken
  const lastSent = new WeakMap<PlayerState, string>();
  const regen = new WeakMap<PlayerState, number>();
  const drown = new WeakMap<PlayerState, number>();
  let lastTick = core.now;
  const survival = () => core.mode === 'survival';
  const statsChanged = (p: PlayerState) => {
    const k = `${Math.ceil(p.stats.hp)},${Math.ceil(p.stats.stamina)},${Math.ceil(p.air - 1e-6)}`;
    if (lastSent.get(p) !== k) { lastSent.set(p, k); core.sendStats(p); }
  };
  const feetBlock = (p: PlayerState, dy = 0) => core.blockAt(Math.floor(p.pos[0]), Math.floor(p.pos[1] + dy), Math.floor(p.pos[2]));
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  function placeChest(p: PlayerState) {
    const slots: Stack[] = [];
    const filled = p.inventory.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    const take = Math.ceil(filled.length / 2);
    for (const i of filled.slice(-take)) { slots.push(p.inventory[i]!); p.inventory[i] = null; }
    if (!slots.length) return;
    const x = Math.floor(p.pos[0]), z = Math.floor(p.pos[2]);
    let y = Math.max(1, Math.floor(p.pos[1]));
    while (y < 127 && ![Block.Air, Block.Water, Block.Leaves].includes(core.blockAt(x, y, z))) y++;
    if (!inWorld(x, y, z)) return;
    core.setBlock(x, y, z, Block.SoulChest);
    chests.push({ x, y, z, slots, expires: core.now + SOUL_CHEST_MS });
    saveChests();
    sendInv(core, p);
  }

  core.addHooks({
    onJoin: (p) => { lastSent.delete(p); statsChanged(p); },
    onMoved: (p, prevY) => {
      if (!survival() || p.dead) return;
      const y = p.pos[1];
      const landed = core.onGround(p.pos); // derived on the server; the client's ground flag is not trusted
      if (landed) {
        if (p.fallPeak != null) { const d = fallDamage(p.fallPeak - y); p.fallPeak = null; if (d && feetBlock(p) !== Block.Water) core.damage(p, d, 'fall'); }
      } else if (y < prevY) p.fallPeak = Math.max(p.fallPeak ?? prevY, prevY);
      else if (y > prevY) p.fallPeak = null;
    },
    onBlockBroken: (p, x, y, z, b) => {
      if (b === Block.SoulChest) {
        const c = chests.find((k) => k.x === x && k.y === y && k.z === z);
        if (c) { chests.splice(chests.indexOf(c), 1); for (const s of c.slots) addItem({ slots: p.inventory }, s.item, s.count); saveChests(); sendInv(core, p); }
      }
      if (survival()) { p.stats.stamina = Math.max(0, p.stats.stamina - staminaCost('mine')); statsChanged(p); } },
    onDeath: (p) => placeChest(p),
    onFlush: () => { if (chests.length) saveChests(); },
    onMessage: (p, m) => {
      if (m.t === C.Eat) {
        const s = p.inventory[m.slot]; const food = s ? ITEMS[s.item]?.food : undefined;
        if (s && food && takeFromSlot({ slots: p.inventory }, m.slot, s.item)) {
          p.stats.stamina = Math.min(MAX_STAMINA, p.stats.stamina + food);
          p.stats.hp = Math.min(MAX_HP, p.stats.hp + (ITEMS[s.item]?.heal ?? 0));
          sendInv(core, p); statsChanged(p);
        }
        return true;
      }
      if (m.t === C.Use) {
        const c = chests.find((k) => k.x === m.x && k.y === m.y && k.z === m.z);
        if (!c || core.blockAt(m.x, m.y, m.z) !== Block.SoulChest) return false;
        if (dist([p.pos[0], p.pos[1] + 1.62, p.pos[2]], [m.x + 0.5, m.y + 0.5, m.z + 0.5]) > USE_RANGE) return true;
        c.slots = c.slots.filter((s) => { const left = addItem({ slots: p.inventory }, s.item, s.count); if (left) s.count = left; return left > 0; });
        if (!c.slots.length) { chests.splice(chests.indexOf(c), 1); core.setBlock(c.x, c.y, c.z, Block.Air); }
        saveChests(); sendInv(core, p);
        return true;
      }
      if (m.t === C.Attack && m.kind === 0) {
        const target = [...core.players.values()].find((o) => o.slot === m.target);
        if (!target || target === p || !core.pvp || target.dead) return true;
        if (core.now - p.lastHitAt < HIT_COOLDOWN_MS || dist(p.pos, target.pos) > PVP_RANGE) return true;
        p.lastHitAt = core.now;
        const held = m.slot < 8 ? p.inventory[m.slot]?.item ?? null : null;
        core.damage(target, attackDamage(held), 'pvp');
        if (m.slot < 8 && wearTool({ slots: p.inventory }, m.slot)) sendInv(core, p);
        return true;
      }
      return false;
    },
    onTick: () => {
      const now = core.now, dt = Math.min(1000, Math.max(0, now - lastTick)); lastTick = now;
      for (let i = chests.length - 1; i >= 0; i--) {
        const c = chests[i];
        if (now < c.expires) continue;
        chests.splice(i, 1);
        if (core.blockAt(c.x, c.y, c.z) === Block.SoulChest) core.setBlock(c.x, c.y, c.z, Block.Air);
        saveChests();
      }
      if (!survival()) return;
      for (const p of core.players.values()) {
        if (p.dead) continue;
        if (feetBlock(p) === Block.BoilingMud || feetBlock(p, 1) === Block.BoilingMud) {
          p.mudMs += dt;
          while (p.mudMs >= 1000 && !p.dead) { p.mudMs -= 1000; core.damage(p, MUD_DPS, 'mud'); }
        } else p.mudMs = 0;
        // Breath: head (feet + 1.6) in water uses 1 air/s; at 0, 1 hp/s. On air it comes back 2/s.
        if (core.blockAt(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 1.6), Math.floor(p.pos[2])) === Block.Water) {
          p.air = Math.max(0, p.air - dt / 1000);
          if (p.air <= 1e-6) { let acc = (drown.get(p) ?? 0) + dt; while (acc >= 1000 && !p.dead) { acc -= 1000; core.damage(p, 1, 'drown'); } drown.set(p, acc); }
        } else { p.air = Math.min(10, p.air + (2 * dt) / 1000); drown.set(p, 0); }
        if (p.flags & MOVE_SPRINT && p.stats.stamina > 0) p.stats.stamina = Math.max(0, p.stats.stamina - (staminaCost('sprint') * dt) / 1000);
        if (p.stats.hp < MAX_HP && p.stats.stamina >= 6) {
          const r = (regen.get(p) ?? 0) + dt;
          if (r >= REGEN_MS) { p.stats.hp = Math.min(MAX_HP, p.stats.hp + 1); p.stats.stamina -= 0.5; regen.set(p, r - REGEN_MS); } else regen.set(p, r);
        } else regen.set(p, 0);
        statsChanged(p);
      }
    },
  });
}
