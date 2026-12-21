import * as THREE from 'three';
import { Mob } from '@shared/mobs';
import { mobAnim, hurtTint, HURT_MS, applyMobAnim } from './mobAnim';
import { makeMobModel } from './mobModels';

test('standing still has no leg swing', () => {
  expect(mobAnim(Mob.FluffSheep, 0, 1234).legSwing).toBe(0);
});

test('legs swing more when faster, up to a cap', () => {
  const at = (speed: number) => Math.max(...[0, 60, 120, 180, 240, 300, 360, 420].map((t) => Math.abs(mobAnim(Mob.FluffSheep, speed, t).legSwing)));
  expect(at(1)).toBeGreaterThan(0.1);
  expect(at(2)).toBeGreaterThan(at(1));
  expect(at(10)).toBeLessThanOrEqual(0.7);
});

test('a firefly bobs even when still; a frost puff flaps only when moving', () => {
  expect(Math.abs(mobAnim(Mob.FireflySpirit, 0, 250).bob)).toBeGreaterThan(0);
  expect(mobAnim(Mob.FrostPuff, 0, 40).wing).toBe(0);
  expect(Math.abs(mobAnim(Mob.FrostPuff, 2, 40).wing)).toBeGreaterThan(0);
});

test('hurt tint fades out in 200 ms', () => {
  expect(HURT_MS).toBe(200);
  expect(hurtTint(0)).toBe(1);
  expect(hurtTint(100)).toBeCloseTo(0.5);
  expect(hurtTint(200)).toBe(0);
  expect(hurtTint(Infinity)).toBe(0);
});

test('applying a pose turns the legs on opposite phases the opposite way', () => {
  const g = makeMobModel(Mob.FluffSheep);
  applyMobAnim(g, { legSwing: 0.4, bob: 0, wing: 0, tail: 0 }, 0);
  const legs = g.children.filter((c) => c.userData.part === 'leg');
  const a = legs.find((l) => l.userData.phase === 0)!, b = legs.find((l) => l.userData.phase === 1)!;
  expect(a.rotation.x).toBeCloseTo(0.4); expect(b.rotation.x).toBeCloseTo(-0.4);
});

test('the hurt tint reddens only this creature', () => {
  const g1 = makeMobModel(Mob.FluffSheep), g2 = makeMobModel(Mob.FluffSheep);
  applyMobAnim(g1, { legSwing: 0, bob: 0, wing: 0, tail: 0 }, 1);
  const red = (g: THREE.Group) => { let r = 0; g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined; if (m?.emissive) r = Math.max(r, m.emissive.r); }); return r; };
  expect(red(g1)).toBeGreaterThan(0.5);
  expect(red(g2)).toBeLessThan(0.5);
});
