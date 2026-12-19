import { RemoteMobs, rayHitsBox } from './entities';
import { Mob } from '@shared/mobs';

test('only the 30 nearest mobs are drawn', () => {
  const r = new RemoteMobs();
  const list = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, kind: Mob.FluffSheep, x: 100 + i, y: 50, z: 100, yaw: 0, hp: 6 }));
  r.push(0, list);
  r.update(1000, [100, 50, 100]);
  const visible = r.group.children.filter((c) => c.visible);
  expect(visible.length).toBe(30);
  expect(r.group.children.find((c) => c.userData.id === 1)!.visible).toBe(true);
  expect(r.group.children.find((c) => c.userData.id === 45)!.visible).toBe(false);
});

test('mobs missing from updates for 2 s are removed', () => {
  const r = new RemoteMobs();
  r.push(0, [{ id: 1, kind: Mob.HopRabbit, x: 0, y: 0, z: 0, yaw: 0, hp: 3 }]);
  r.push(2500, []);
  expect(r.group.children.length).toBe(0);
});

test('ray picking hits the nearest mob box in front of the camera', () => {
  expect(rayHitsBox([0, 1, 0], [1, 0, 0], [3, 0.5, 0], [0.9, 1.1], 5)).toBeCloseTo(2.55, 2);
  expect(rayHitsBox([0, 1, 0], [-1, 0, 0], [3, 0.5, 0], [0.9, 1.1], 5)).toBeNull();
  expect(rayHitsBox([0, 1, 0], [1, 0, 0], [8, 0.5, 0], [0.9, 1.1], 5)).toBeNull();
  const r = new RemoteMobs();
  r.push(0, [{ id: 7, kind: Mob.FluffSheep, x: 3, y: 0.5, z: 0, yaw: 0, hp: 6 }, { id: 8, kind: Mob.FluffSheep, x: 5, y: 0.5, z: 0, yaw: 0, hp: 6 }]);
  r.update(1000, [0, 1, 0]);
  expect(r.pick([0, 1, 0], [1, 0, 0], 6)?.id).toBe(7);
});
