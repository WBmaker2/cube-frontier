import * as THREE from 'three';
import { Interp } from '../net/interp';
import { MOBS, type Mob } from '@shared/mobs';
import type { MobPose } from '@shared/protocol';
import { makeMobModel } from './mobModels';
import { applyMobAnim, disposeMobModel, hurtTint, mobAnim } from './mobAnim';

/** Original avatar: rounded "explorer" built from boxes, with a teal coat and amber scarf; colour varies per player. */
export function makeAvatar(colorSeed: number): THREE.Group {
  const g = new THREE.Group();
  const hue = (colorSeed * 0.137) % 1;
  const coat = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(hue, 0.45, 0.45) });
  const skin = new THREE.MeshLambertMaterial({ color: 0xe9c9a8 });
  const scarf = new THREE.MeshLambertMaterial({ color: 0xf2b84b });
  const dark = new THREE.MeshLambertMaterial({ color: 0x23343a });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  box(0.5, 0.7, 0.32, coat, 0, 0.95, 0);          // body
  box(0.46, 0.42, 0.42, skin, 0, 1.52, 0);        // head
  box(0.5, 0.12, 0.46, dark, 0, 1.76, 0);         // cap
  box(0.54, 0.1, 0.36, scarf, 0, 1.28, 0);        // scarf
  box(0.16, 0.6, 0.16, coat, -0.34, 0.98, 0);     // arms
  box(0.16, 0.6, 0.16, coat, 0.34, 0.98, 0);
  box(0.2, 0.6, 0.22, dark, -0.12, 0.3, 0);       // legs
  box(0.2, 0.6, 0.22, dark, 0.12, 0.3, 0);
  box(0.08, 0.08, 0.02, dark, -0.1, 1.55, -0.215); // eyes
  box(0.08, 0.08, 0.02, dark, 0.1, 1.55, -0.215);
  return g;
}

function nameSprite(name: string): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,28,32,0.65)'; ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = '#e8f1ef'; ctx.font = 'bold 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 12), 128, 25);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(1.4, 0.26, 1); s.position.y = 2.2;
  return s;
}

export class RemotePlayers {
  readonly group = new THREE.Group();
  private players = new Map<number, { obj: THREE.Group; interp: Interp; name: string }>();
  setInfo(id: number, name: string, left: boolean) {
    const ex = this.players.get(id);
    if (left) { if (ex) { this.group.remove(ex.obj); this.players.delete(id); } return; }
    if (ex && ex.name === name) return;
    if (ex) this.group.remove(ex.obj);
    const obj = makeAvatar(id); obj.add(nameSprite(name)); obj.visible = false;
    this.group.add(obj);
    this.players.set(id, { obj, interp: new Interp(), name });
  }
  push(now: number, id: number, p: { x: number; y: number; z: number; yaw: number }) { this.players.get(id)?.interp.push(now, p); }
  update(now: number) {
    for (const { obj, interp } of this.players.values()) {
      const p = interp.at(now);
      if (!p) continue;
      obj.visible = true; obj.position.set(p.x, p.y, p.z); obj.rotation.y = p.yaw;
    }
  }
  names() { return [...this.players.values()].map((p) => p.name); }
  /** Where the other players are now (only those already seen), for the minimap. */
  positions() { return [...this.players.values()].filter((p) => p.obj.visible).map((p) => ({ x: p.obj.position.x, z: p.obj.position.z, name: p.name })); }
  idByName(name: string) { for (const [id, p] of this.players) if (p.name === name) return id; return null; }
  pick(o: number[], d: number[], maxDist: number): { id: number; dist: number } | null {
    let best: { id: number; dist: number } | null = null;
    for (const [id, p] of this.players) {
      if (!p.obj.visible) continue;
      const t = rayHitsBox(o, d, [p.obj.position.x, p.obj.position.y, p.obj.position.z], [0.6, 1.8], maxDist);
      if (t != null && (!best || t < best.dist)) best = { id, dist: t };
    }
    return best;
  }
}

/** Distance along a unit ray to an entity box (feet at pos, size [width, height]), or null beyond maxDist / no hit. */
export function rayHitsBox(o: number[], d: number[], pos: number[], size: [number, number], maxDist: number): number | null {
  const half = size[0] / 2;
  const lo = [pos[0] - half, pos[1], pos[2] - half], hi = [pos[0] + half, pos[1] + size[1], pos[2] + half];
  let t0 = 0, t1 = maxDist;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

export const MOB_RENDER_CAP = 30;
const MOB_STALE_MS = 2000;

/** Server-driven creatures with interpolation; only the 30 nearest are drawn. */
export class RemoteMobs {
  readonly group = new THREE.Group();
  private mobs = new Map<number, { obj: THREE.Group; interp: Interp; kind: Mob; seen: number; pos: [number, number, number]; hp: number; hitAt: number; speed: number; at: number }>();
  push(now: number, list: MobPose[]) {
    for (const m of list) {
      let e = this.mobs.get(m.id);
      if (!e || e.kind !== m.kind) {
        if (e) { this.group.remove(e.obj); disposeMobModel(e.obj); }
        const obj = makeMobModel(m.kind); obj.userData.id = m.id; obj.visible = false;
        this.group.add(obj);
        e = { obj, interp: new Interp(), kind: m.kind, seen: now, pos: [m.x, m.y, m.z], hp: m.hp, hitAt: -Infinity, speed: 0, at: now };
        this.mobs.set(m.id, e);
      }
      if (m.hp < e.hp) e.hitAt = now; // flash red when hurt
      e.hp = m.hp; e.seen = now; e.interp.push(now, m);
    }
    for (const [id, e] of this.mobs) if (now - e.seen >= MOB_STALE_MS) { this.group.remove(e.obj); disposeMobModel(e.obj); this.mobs.delete(id); }
  }
  update(now: number, cam: [number, number, number]) {
    const order: { e: { obj: THREE.Group; pos: [number, number, number] }; d: number }[] = [];
    for (const e of this.mobs.values()) {
      const p = e.interp.at(now);
      if (p) {
        // walking speed from how far it moved since the last frame, smoothed over about 0.2 s
        const dt = Math.max(1, now - e.at) / 1000;
        const v = Math.hypot(p.x - e.pos[0], p.z - e.pos[2]) / dt;
        e.speed += (v - e.speed) * Math.min(1, dt / 0.2); e.at = now;
        e.pos = [p.x, p.y, p.z]; e.obj.position.set(p.x, p.y, p.z); e.obj.rotation.y = p.yaw;
        applyMobAnim(e.obj, mobAnim(e.kind, e.speed, now), hurtTint(now - e.hitAt));
      }
      order.push({ e, d: Math.hypot(e.pos[0] - cam[0], e.pos[1] - cam[1], e.pos[2] - cam[2]) });
    }
    order.sort((a, b) => a.d - b.d);
    order.forEach((o, i) => { o.e.obj.visible = i < MOB_RENDER_CAP; });
  }
  pick(o: number[], d: number[], maxDist: number): { id: number; dist: number } | null {
    let best: { id: number; dist: number } | null = null;
    for (const [id, e] of this.mobs) {
      if (!e.obj.visible) continue;
      const t = rayHitsBox(o, d, e.pos, MOBS[e.kind].size, maxDist);
      if (t != null && (!best || t < best.dist)) best = { id, dist: t };
    }
    return best;
  }
}
