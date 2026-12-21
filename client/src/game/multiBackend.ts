import * as THREE from 'three';
import { Block, placeItem } from '@shared/blocks';
import { C, S, type Stack, type MobPose } from '@shared/protocol';
import { decodeDelta, applyDelta, type SubDelta } from '@shared/delta';
import { toSub, subKey } from '@shared/coords';
import type { Game, GameBackend } from './game';
import type { Action } from '../player/input';
import { NetClient } from '../net/netClient';
import { RemotePlayers, RemoteMobs } from '../render/entities';
import { SignLabels } from '../render/signLabels';
import { timeOfDay, MOVE_SPRINT } from '@shared/survival';
import { ITEMS } from '@shared/items';
import { Mob } from '@shared/mobs';
import { sfx, distanceGain } from '../audio';


/** Multiplayer backend: predicted local edits, authoritative server state. */
export class MultiBackend implements GameBackend {
  game!: Game;
  selected = 0;
  inventory: (Stack | null)[] = [];
  stats = { hp: 10, stamina: 10, air: 10 };
  creative = false; pvp = false; isOwner = false;
  /** Night monsters in this survival world (Welcome bit 4 is set when they are off). */
  monsters = true;
  spectator = false; paused = false;
  journal: string[] = [];
  goal = { text: '', have: 0, need: 0 };
  readonly remotes = new RemotePlayers();
  readonly mobs = new RemoteMobs();
  readonly signs = new SignLabels();
  private deltas = new Map<string, SubDelta>();
  private clock = { serverNow: 0, at: 0, epoch: 0 };
  listeners: { inv?: () => void; stats?: () => void; chat?: (from: string, text: string, system: boolean) => void; error?: (code: string) => void; status?: (s: string) => void;
    mode?: () => void; signEdit?: (x: number, y: number, z: number, text: string) => void; journal?: (fresh: string[]) => void; goal?: () => void; notice?: (text: string) => void } = {};

  constructor(readonly net: NetClient) {
    net.on(S.SubDelta, (m) => {
      const d = decodeDelta(m.data); if (!d) return;
      const k = subKey(m.cx, m.cy, m.cz);
      this.deltas.set(k, d);
      const sub = this.game?.world.store.getSub(m.cx, m.cy, m.cz);
      if (sub) for (const [i, b] of d) {
        const x = m.cx * 16 + (i & 15), y = m.cy * 16 + (i >> 8), z = m.cz * 16 + ((i >> 4) & 15);
        this.game.world.store.set(x, y, z, b as Block);
      }
    });
    net.on(S.BlockSet, (m) => {
      const { cx, cy, cz, i } = toSub(m.x, m.y, m.z);
      const k = subKey(cx, cy, cz);
      const d = this.deltas.get(k) ?? new Map(); d.set(i, m.block); this.deltas.set(k, d);
      if (this.game) {
        // someone else's change (ours was already predicted): hear it, softer when far
        const old = this.game.world.store.get(m.x, m.y, m.z);
        if (old !== m.block) {
          const p = this.game.player.body.pos, g = distanceGain(Math.hypot(m.x + 0.5 - p[0], m.y + 0.5 - p[1], m.z + 0.5 - p[2]));
          if (m.block === Block.Air) sfx.block('break', old, g); else sfx.block('place', m.block, g);
        }
        this.game.world.store.set(m.x, m.y, m.z, m.block as Block);
      }
    });
    net.on(S.Players, (m) => { const now = performance.now(); for (const p of m.list) this.remotes.push(now, p.id, p); });
    net.on(S.Mobs, (m) => { this.mobs.push(performance.now(), m.list); this.mobVoices(m.list); });
    net.on(S.PlayerInfo, (m) => this.remotes.setInfo(m.id, m.name, m.left));
    net.on(S.Time, (m) => this.setClock(m.now, m.epoch));
    net.on(S.Inv, (m) => { this.inventory = m.slots; this.listeners.inv?.(); });
    net.on(S.Stats, (m) => { this.stats = { hp: m.hp, stamina: m.stamina, air: m.air }; this.listeners.stats?.(); });
    net.on(S.Chat, (m) => this.listeners.chat?.(m.from, m.text, m.system));
    net.on(S.Mode, (m) => { this.spectator = m.spectator; this.paused = m.paused; this.applyMode(); this.listeners.mode?.(); });
    net.on(S.Journal, (m) => { this.journal = m.ids; this.listeners.journal?.(m.fresh); });
    net.on(S.Goal, (m) => { this.goal = { text: m.text, have: m.have, need: m.need }; this.listeners.goal?.(); });
    net.on(S.Notice, (m) => this.listeners.notice?.(m.text));
    net.on(S.Signs, (m) => this.signs.apply(m.list));
    net.on(S.Correct, (m) => { if (this.game) { this.game.player.body.pos = [m.x, m.y, m.z]; this.game.player.body.vel = [0, 0, 0]; } });
    net.on('error', (c) => this.listeners.error?.(c));
    net.on('close', () => this.listeners.status?.('연결이 끊겼어요. 다시 연결하는 중…'));
    net.on('open', () => this.listeners.status?.(''));
  }

  /** Spectating flies through walls; a pause freezes the body. */
  applyMode() {
    const pl = this.game?.player; if (!pl) return;
    pl.ghost = this.spectator; pl.frozen = this.paused;
    if (this.spectator) pl.fly = true;
    else if (!this.creative) pl.fly = false;
    pl.body.vel = [0, 0, 0];
  }

  setClock(now: number, epoch: number) { this.clock = { serverNow: now, at: performance.now(), epoch }; }
  serverNow() { return this.clock.serverNow + (performance.now() - this.clock.at); }

  /** Overlay server deltas on generated terrain. */
  transform(cx: number, cy: number, cz: number, data: Uint8Array) {
    const d = this.deltas.get(subKey(cx, cy, cz));
    return d ? applyDelta(data, d) : data;
  }

  heldItem() { return this.inventory[this.selected]?.item ?? null; }

  breakBlock(x: number, y: number, z: number) {
    if (this.spectator || this.paused) return;
    this.net.send({ t: C.BlockReq, op: 0, x, y, z, block: 0, slot: this.selected });
    this.game.world.store.set(x, y, z, Block.Air); // prediction; server echoes or corrects
  }
  placeBlock(x: number, y: number, z: number, _face?: [number, number, number], as?: number) {
    const item = this.heldItem();
    if (item == null || item >= 256 || this.spectator || this.paused) return;
    const block = as != null && placeItem(as) === item ? as : item; // a top slab or a turned step
    this.net.send({ t: C.BlockReq, op: 1, x, y, z, block, slot: this.selected });
    this.game.world.store.set(x, y, z, block as Block);
    if (item === Block.Sign) this.listeners.signEdit?.(x, y, z, ''); // a new sign asks for its words
  }
  /** Right-click: open a soul chest, pick berries, rewrite a sign, or eat the held food. */
  use(x: number, y: number, z: number) {
    if (this.game.world.store.get(x, y, z) === Block.Sign && !this.spectator && !this.paused) { this.listeners.signEdit?.(x, y, z, this.signs.textAt(x, y, z)); return true; }
    if (this.game.world.store.get(x, y, z) === Block.SoulChest) { this.net.send({ t: C.Use, x, y, z, slot: this.selected }); return true; }
    if (this.game.world.store.get(x, y, z) === Block.BerryBush && !this.spectator && !this.paused) { this.net.send({ t: C.Use, x, y, z, slot: this.selected }); sfx.block('break', Block.Leaves); return true; }
    const held = this.heldItem();
    if (held != null && ITEMS[held]?.food) {
      this.net.send({ t: C.Eat, slot: this.selected }); sfx.play('eat');
      const cam = this.game.camera, d = new THREE.Vector3(); cam.getWorldDirection(d);
      this.game.crumbs([cam.position.x + d.x * 0.4, cam.position.y - 0.15 + d.y * 0.4, cam.position.z + d.z * 0.4], held, 4);
      return true;
    }
    return false;
  }
  respawn() { this.net.send({ t: C.Respawn }); }
  writeSign(x: number, y: number, z: number, text: string) { this.net.send({ t: C.SignText, x, y, z, text }); }
  chat(text: string) { this.net.send({ t: C.Chat, text }); }
  owner(cmd: string, arg: string) { this.net.send({ t: C.Owner, cmd, arg }); }
  monsterSetting() { return { on: this.monsters, canChange: this.isOwner && !this.creative, survival: !this.creative }; }
  setMonsters(on: boolean) { if (!this.isOwner || this.creative) return; this.monsters = on; this.owner('monsters', on ? 'on' : 'off'); }
  craft(recipe: string) { this.net.send({ t: C.Craft, recipe }); }
  moveSlot(from: number, to: number) { this.net.send({ t: C.InvMove, from, to }); }
  onHotbar(i: number) { this.selected = Math.max(0, Math.min(7, i)); this.listeners.inv?.(); }
  onHotbarScroll(d: 1 | -1) { this.selected = (this.selected + d + 8) % 8; this.listeners.inv?.(); }
  onAction(game: Game, a: Action) { if (a === 'fly' && this.creative && !this.spectator) game.player.fly = !game.player.fly; this.actionHook?.(a); }
  actionHook?: (a: Action) => void;

  timeOfDay() { return timeOfDay(this.serverNow(), this.clock.epoch); }

  tick(game: Game) {
    this.game = game;
    if (this.paused) { this.remotes.update(performance.now()); this.mobs.update(performance.now(), game.player.body.pos as [number, number, number]); return; }
    const p = game.player.body.pos;
    game.player.sprintAllowed = this.creative || this.stats.stamina > 0;
    const flags = (game.player.fly ? 4 : 0) | (game.player.body.onGround ? 2 : 0) | (game.player.sprinting ? MOVE_SPRINT : 0);
    this.net.sendMove({ x: p[0], y: p[1], z: p[2], yaw: game.input.yaw, pitch: game.input.pitch, flags });
    this.remotes.update(performance.now());
    this.mobs.update(performance.now(), [p[0], p[1], p[2]]);
    this.signs.update([p[0], p[1] + 1.6, p[2]]);
  }

  private nextVoice = new Map<number, number>();
  private mobHp = new Map<number, number>();
  /** Creatures nearby call now and then, and cry out when hurt. */
  private mobVoices(list: MobPose[]) {
    if (!this.game) return;
    const now = performance.now(), p = this.game.player.body.pos, seen = new Set<number>();
    for (const m of list) {
      seen.add(m.id);
      const g = distanceGain(Math.hypot(m.x - p[0], m.y - p[1], m.z - p[2]));
      const hp = this.mobHp.get(m.id);
      if (hp != null && m.hp < hp) sfx.mob(m.kind as Mob, Math.max(g, 0.3), true);
      this.mobHp.set(m.id, m.hp);
      const next = this.nextVoice.get(m.id);
      if (next == null) { this.nextVoice.set(m.id, now + 3000 + Math.random() * 12000); continue; }
      if (now >= next) { if (g > 0) sfx.mob(m.kind as Mob, g * 0.7); this.nextVoice.set(m.id, now + 8000 + Math.random() * 14000); }
    }
    for (const id of this.mobHp.keys()) if (!seen.has(id)) { this.mobHp.delete(id); this.nextVoice.delete(id); }
  }

  attach(scene: THREE.Scene) { scene.add(this.remotes.group, this.mobs.group, this.signs.group); }

  tryAttack(game: Game) {
    if (this.spectator || this.paused) return true; // swallow the click: nothing to hit or mine
    const cam = game.camera, dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const o = [cam.position.x, cam.position.y, cam.position.z], d = [dir.x, dir.y, dir.z];
    const blockDist = game.player.target ? Math.hypot(game.player.target.hit[0] + 0.5 - o[0], game.player.target.hit[1] + 0.5 - o[1], game.player.target.hit[2] + 0.5 - o[2]) : Infinity;
    const reach = Math.min(4, blockDist);
    const mob = this.mobs.pick(o, d, reach), pl = this.pvp ? this.remotes.pick(o, d, reach) : null;
    const hit = mob && (!pl || mob.dist <= pl.dist) ? { ...mob, kind: 1 } : pl ? { ...pl, kind: 0 } : null;
    if (!hit) return false;
    this.net.send({ t: C.Attack, target: hit.id, kind: hit.kind, slot: this.selected });
    game.crumbs([o[0] + d[0] * hit.dist, o[1] + d[1] * hit.dist, o[2] + d[2] * hit.dist], new THREE.Color(0xffffff), 4);
    return true;
  }
  dispose() { this.net.close(); this.signs.dispose(); }
}
