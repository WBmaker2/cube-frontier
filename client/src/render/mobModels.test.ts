import * as THREE from 'three';
import { Mob } from '@shared/mobs';
import { makeMobModel, setMobTextures } from './mobModels';

const meshes = (g: THREE.Group) => g.children as THREE.Mesh[];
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
