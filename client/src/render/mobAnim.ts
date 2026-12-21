import * as THREE from 'three';
import { Mob } from '@shared/mobs';

export type MobPoseAnim = { legSwing: number; bob: number; wing: number; tail: number };
export const HURT_MS = 200;
const TAU = Math.PI * 2;

/** How a creature moves this frame: legs swing with speed (blocks/s), fireflies hover, puffs flap, geckos wag. Pure. */
export function mobAnim(kind: Mob, speed: number, timeMs: number): MobPoseAnim {
  const t = timeMs / 1000, moving = speed > 0.05;
  const amp = moving ? Math.min(0.7, speed * 0.35) : 0;
  const stride = 2 * Math.min(2, Math.max(0.5, speed)); // 1 block/s → 2 steps a second
  const out: MobPoseAnim = { legSwing: amp ? amp * Math.sin(TAU * stride * t) : 0, bob: 0, wing: 0, tail: 0 };
  switch (kind) {
    case Mob.FireflySpirit: out.legSwing = 0; out.bob = 0.08 * Math.sin(TAU * t); out.wing = 0.4 * Math.sin(TAU * 8 * t); break;
    case Mob.HopRabbit: out.bob = moving ? 0.15 * Math.abs(Math.sin(TAU * stride * t)) : 0; break;
    case Mob.FrostPuff: out.wing = moving ? 0.6 * Math.sin(TAU * 6 * t) : 0; break;
    case Mob.CanyonGecko: out.tail = (moving ? 0.4 : 0.12) * Math.sin(TAU * 3 * t); break;
  }
  return out;
}

/** 1 the moment a creature is hit, fading to 0 over HURT_MS. */
export function hurtTint(msSinceHit: number): number {
  return msSinceHit >= HURT_MS ? 0 : Math.max(0, 1 - msSinceHit / HURT_MS);
}

const RED = new THREE.Color(0xff3020);
type Owned = { mat: THREE.MeshLambertMaterial; base: THREE.Color; intensity: number };

/** Turns a model's joints and reddens it by `tint` (0..1). Materials are shared between creatures, so the first tint gives this one its own copies. */
export function applyMobAnim(g: THREE.Object3D, a: MobPoseAnim, tint: number) {
  for (const c of g.children) {
    const u = c.userData;
    if (u.part === 'leg') c.rotation.x = u.phase === 1 ? -a.legSwing : a.legSwing;
    else if (u.part === 'wing') c.rotation.z = (u.side ?? 1) * a.wing;
    else if (u.part === 'tail') c.rotation.y = a.tail;
  }
  if (a.bob) g.position.y += a.bob;
  let owned = g.userData.owned as Owned[] | undefined;
  if (!owned) {
    if (!tint) return;
    owned = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = (m.material as THREE.MeshLambertMaterial).clone();
      m.material = mat; owned!.push({ mat, base: mat.emissive.clone().multiplyScalar(mat.emissiveIntensity), intensity: mat.emissiveIntensity });
    });
    g.userData.owned = owned;
  }
  // glow is folded into the colour while tinted so plain (intensity 0) boxes can turn red too
  for (const o of owned) {
    if (tint) { o.mat.emissiveIntensity = 1; o.mat.emissive.copy(o.base).lerp(RED, tint * 0.8); }
    else { o.mat.emissiveIntensity = o.intensity; o.mat.emissive.copy(o.base).multiplyScalar(o.intensity ? 1 / o.intensity : 0); }
  }
}

/** Frees the materials a creature got for its hurt tint (shared ones and geometry stay). */
export function disposeMobModel(g: THREE.Object3D) {
  for (const o of (g.userData.owned as Owned[] | undefined) ?? []) o.mat.dispose();
  g.userData.owned = undefined;
}
