import { stepPhysics, newBody, WALK, SPRINT, GRAVITY, JUMP_V, type MoveInput, type Solid } from './physics';
import { shapeBoxes } from '@shared/shapes';
import { Block } from '@shared/blocks';

const floorAt = (h: number) => (_x: number, y: number, _z: number) => y < h;
const idle: MoveInput = { forward: 0, strafe: 0, jump: false, sprint: false, yaw: 0, fly: false, up: 0 };
const run = (b: ReturnType<typeof newBody>, inp: MoveInput, secs: number, solid: Solid) => {
  for (let t = 0; t < secs; t += 1 / 60) b = stepPhysics(b, inp, 1 / 60, solid);
  return b;
};

test('constants match the design', () => {
  expect([WALK, SPRINT, GRAVITY]).toEqual([4.3, 5.6, -28]);
  expect((JUMP_V * JUMP_V) / (2 * 28)).toBeCloseTo(1.25, 2);
});

test('falls under gravity and lands on the floor', () => {
  const b = run(newBody([10.5, 20, 10.5]), idle, 3, floorAt(10));
  expect(b.pos[1]).toBeCloseTo(10, 3);
  expect(b.onGround).toBe(true);
  expect(b.fallDistance).toBe(0);
});

test('reports fall distance on landing', () => {
  let b = newBody([10.5, 20, 10.5]);
  let landed = 0;
  for (let i = 0; i < 240; i++) { b = stepPhysics(b, idle, 1 / 60, floorAt(10)); if (b.landedFrom) landed = b.landedFrom; }
  expect(landed).toBeCloseTo(10, 0);
});

test('does not pass through a wall', () => {
  const wall = (x: number, y: number) => y < 10 || (x >= 12 && y < 13);
  const b = run(newBody([10.5, 10, 10.5]), { ...idle, forward: 1, yaw: -Math.PI / 2 }, 3, wall);
  expect(b.pos[0]).toBeLessThanOrEqual(12 - 0.3 + 1e-6);
});

test('walking speed ~4.3 m/s, sprinting ~5.6 m/s', () => {
  const w = run(newBody([100.5, 10, 100.5]), { ...idle, forward: 1, yaw: -Math.PI / 2 }, 2, floorAt(10));
  const s = run(newBody([100.5, 10, 100.5]), { ...idle, forward: 1, sprint: true, yaw: -Math.PI / 2 }, 2, floorAt(10));
  expect((w.pos[0] - 100.5) / 2).toBeGreaterThan(3.9); expect((w.pos[0] - 100.5) / 2).toBeLessThan(4.4);
  expect((s.pos[0] - 100.5) / 2).toBeGreaterThan(5.1); expect((s.pos[0] - 100.5) / 2).toBeLessThan(5.7);
});

test('cannot leave the world on x or z', () => {
  const b = run(newBody([1.5, 10, 1.5]), { ...idle, forward: 1, yaw: Math.PI / 2 }, 3, floorAt(10));
  expect(b.pos[0]).toBeGreaterThanOrEqual(0.3);
  const c = run(newBody([1022.5, 10, 1022.5]), { ...idle, forward: 1, yaw: -Math.PI / 2 }, 3, floorAt(10));
  expect(c.pos[0]).toBeLessThanOrEqual(1024 - 0.3);
});

test('flying ignores gravity', () => {
  const b = run(newBody([10.5, 50, 10.5]), { ...idle, fly: true }, 1, floorAt(10));
  expect(b.pos[1]).toBeCloseTo(50, 3);
});

test('jump reaches about 1.25 blocks', () => {
  let b = run(newBody([10.5, 10, 10.5]), idle, 0.2, floorAt(10));
  let maxY = 0;
  b = stepPhysics(b, { ...idle, jump: true }, 1 / 60, floorAt(10));
  for (let i = 0; i < 60; i++) { b = stepPhysics(b, idle, 1 / 60, floorAt(10)); maxY = Math.max(maxY, b.pos[1]); }
  expect(maxY - 10).toBeGreaterThan(1.1); expect(maxY - 10).toBeLessThan(1.35);
});

// floor at y<10, then a row of blocks at x=12 on the floor
const row = (b: number): Solid => (x, y) => y < 10 || (y === 10 && (x === 12 || (x > 12 && b === Block.CobbleSlab)) ? shapeBoxes(b) : false);
const east = { ...idle, forward: 1, yaw: -Math.PI / 2 };

test('walks up onto a half block without jumping', () => {
  const b = run(newBody([10.5, 10, 10.5]), east, 2, row(Block.CobbleSlab));
  expect(b.pos[0]).toBeGreaterThan(13);
  expect(b.pos[1]).toBeCloseTo(10.5, 3);
  expect(b.onGround).toBe(true);
});

test('walks up a step facing away, but not a full block', () => {
  const stair = run(newBody([10.5, 10, 10.5]), east, 1.2, (x, y) => y < 10 || (x === 12 && y === 10 ? shapeBoxes(Block.CobbleStair) : x === 13 && y <= 11 && y >= 10));
  expect(stair.pos[1]).toBeGreaterThanOrEqual(10.5 - 1e-6); // climbed the low half of the step
  const wall = run(newBody([10.5, 10, 10.5]), east, 2, row(Block.Cobble));
  expect(wall.pos[0]).toBeLessThanOrEqual(12 - 0.3 + 1e-6);
  expect(wall.pos[1]).toBeCloseTo(10, 3);
});

test('a top half block leaves room to walk under only if the gap is tall enough', () => {
  // slab top at y=11 covers 11.5..12: the 1.8 tall body (10..11.8) bumps into it
  const b = run(newBody([10.5, 10, 10.5]), east, 2, (x, y) => y < 10 || (x === 12 && y === 11 ? shapeBoxes(45) : false));
  expect(b.pos[0]).toBeLessThanOrEqual(12 - 0.3 + 1e-6);
});
