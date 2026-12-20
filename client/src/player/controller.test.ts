import * as THREE from 'three';
import { PlayerController } from './controller';
import { Block } from '@shared/blocks';

// standing on a floor of dirt at y = 9, looking straight down at (10, 9, 10)
function setup() {
  const world = { get: (_x: number, y: number) => (y <= 9 ? Block.Dirt : Block.Air) };
  const broken: string[] = [];
  const c = new PlayerController([10.5, 10, 10.5], new THREE.PerspectiveCamera(), world, {
    breakBlock: (x, y, z) => broken.push(`${x},${y},${z}`), placeBlock: () => {}, heldItem: () => null,
  });
  const idle = { forward: 0, strafe: 0, jump: false, sprint: false, yaw: 0, fly: false, up: 0 };
  const frames = (secs: number) => { for (let t = 0; t < secs - 1e-9; t += 0.05) c.update(0.05, idle, -Math.PI / 2, true); };
  return { c, broken, frames };
}

test('holding the button digs a block out in its mining time (dirt 0.6 s by hand)', () => {
  const { c, broken, frames } = setup();
  c.breaking = true; frames(0.5);
  expect(broken).toEqual([]);
  frames(0.15);
  expect(broken).toEqual(['10,9,10']);
});

test('clicking again and again digs too, never faster than holding', () => {
  const { c, broken, frames } = setup();
  for (let i = 0; i < 3 && !broken.length; i++) { c.breaking = true; frames(0.1); c.breaking = false; frames(0.2); }
  expect(broken).toEqual(['10,9,10']); // 3 clicks 0.3 s apart (0.9 s) are enough for 0.6 s of digging
});

test('a single click leaves a crack that fades if not hit again', () => {
  const { c, frames } = setup();
  c.breaking = true; frames(0.1); c.breaking = false; frames(0.5);
  expect(c.mineProgress).toBeGreaterThan(0);
  frames(2.5);
  expect(c.mineProgress).toBe(0);
});
