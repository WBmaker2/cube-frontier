import * as THREE from 'three';
import { ALL_MOBS, Mob } from '@shared/mobs';
import { makeMobModel, setMobTextures } from './mobModels';

/** Every box of a model, also those hung from a joint (legs, wings, tails). */
const meshes = (g: THREE.Group) => { const out: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };
const maps = (g: THREE.Group) => meshes(g).map((m) => (m.material as THREE.MeshLambertMaterial).map);

test('without textures, creatures are plain coloured boxes', () => {
  setMobTextures({});
  expect(maps(makeMobModel(Mob.FluffSheep)).every((m) => !m)).toBe(true);
});

test('a creature texture goes on the body boxes (white tint), not on eyes or legs', () => {
  const tex = new THREE.Texture();
  setMobTextures({ [Mob.FluffSheep]: tex });
  const g = makeMobModel(Mob.FluffSheep);
  const textured = meshes(g).filter((m) => (m.material as THREE.MeshLambertMaterial).map === tex);
  expect(textured.length).toBe(2);
  expect((textured[0].material as THREE.MeshLambertMaterial).color.getHex()).toBe(0xffffff);
  expect(meshes(g).length).toBeGreaterThan(textured.length);
  expect(maps(makeMobModel(Mob.HopRabbit)).every((m) => !m)).toBe(true);
  setMobTextures({});
});

test('every creature has a model, and walkers have legs on joints', () => {
  for (const k of ALL_MOBS) expect(meshes(makeMobModel(k)).length, `mob ${k}`).toBeGreaterThan(2);
  for (const k of [Mob.FluffSheep, Mob.FrostPuff, Mob.CanyonGecko, Mob.MarshToad]) {
    const legs = makeMobModel(k).children.filter((c) => c.userData.part === 'leg');
    expect(legs.length, `mob ${k}`).toBeGreaterThanOrEqual(2);
  }
  expect(makeMobModel(Mob.CanyonGecko).children.some((c) => c.userData.part === 'tail')).toBe(true);
  expect(makeMobModel(Mob.FrostPuff).children.filter((c) => c.userData.part === 'wing').length).toBe(2);
});
