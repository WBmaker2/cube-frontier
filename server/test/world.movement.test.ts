import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';
import { MOVE_GROUND, MOVE_FLY } from '../../shared/src/survival';

// A stone floor at y = 89 along x 490..530, z 498..502, with air above it.
function arena(mode: 'survival' | 'creative' = 'survival') {
  const w = makeWorld({ mode });
  for (let x = 490; x <= 530; x++) for (let z = 498; z <= 502; z++) {
    w.core.setBlock(x, 89, z, Block.Greystone);
    for (let y = 90; y <= 110; y++) w.core.setBlock(x, y, z, Block.Air);
  }
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 90, 500.5]);
  const move = (x: number, y: number, z = 500.5, flags = MOVE_GROUND) => a.send({ t: C.Move, x, y, z, yaw: 0, pitch: 0, flags });
  const pos = () => w.core.positionOf(a.conn.id)!;
  return { w, a, move, pos };
}

test('sending moves at 20 Hz does not raise the speed limit (budget is per second, not per message)', () => {
  const { w, move, pos } = arena();
  let x = 500.5;
  for (let i = 0; i < 80; i++) { w.advance(50); x += 0.25; move(x, 90); } // 20 messages/s at 5 m/s
  expect(pos()[0] - 500.5).toBeCloseTo(20); // 5 m/s at 20 Hz is within the walking budget (5.16 m/s)
  for (let i = 0; i < 80; i++) { w.advance(50); x += 0.5; move(x, 90); } // 10 m/s for 4 s
  // Walking is 4.3 m/s (+20 %) → about 21 m in 4 s plus a one-second burst, never the 40 m sent.
  expect(pos()[0] - 520.5).toBeLessThan(28);
});

test('normal walking at 10 Hz is never corrected', () => {
  const { w, a, move } = arena();
  let x = 500.5;
  for (let i = 0; i < 50; i++) { w.advance(100); x += 0.43; move(x, 90); }
  expect(a.conn.last(S.Correct)).toBeUndefined();
});

test('survival players cannot fly up (rising without support is limited to one jump)', () => {
  const { w, move, pos } = arena();
  let y = 90;
  for (let i = 0; i < 20; i++) { w.advance(100); y += 0.5; move(500.5, y, 500.5, 0); }
  expect(pos()[1]).toBeLessThan(91.7);
});

test('the fly flag is ignored in survival', () => {
  const { w, move, pos } = arena();
  let y = 90;
  for (let i = 0; i < 20; i++) { w.advance(100); y += 0.5; move(500.5, y, 500.5, MOVE_FLY); }
  expect(pos()[1]).toBeLessThan(91.7);
});

test('creative players may fly', () => {
  const { w, a, move, pos } = arena('creative');
  let y = 90;
  for (let i = 0; i < 10; i++) { w.advance(100); y += 0.5; move(500.5, y, 500.5, MOVE_FLY); }
  expect(pos()[1]).toBeCloseTo(95);
  expect(a.conn.last(S.Correct)).toBeUndefined();
});

test('hovering in the air in survival is dropped back to the ground', () => {
  const { w, a, move, pos } = arena();
  w.advance(100); move(500.5, 91.2, 500.5, 0); // a jump
  for (let i = 0; i < 15; i++) { w.advance(100); move(500.5 + i * 0.1, 91.2, 500.5, 0); }
  expect(a.conn.last(S.Correct)?.y).toBe(90);
  expect(pos()[1]).toBe(90);
});

test('walking into a solid block is corrected (no passing through walls)', () => {
  const { w, a, move, pos } = arena();
  w.core.setBlock(501, 90, 500, Block.Greystone); w.core.setBlock(501, 91, 500, Block.Greystone);
  w.advance(100); move(501.5, 90);
  expect(a.conn.last(S.Correct)).toBeDefined();
  expect(pos()[0]).toBeCloseTo(500.5);
});

test('fall damage uses the real ground, not the client flag', () => {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core); installSurvival(w.core);
  for (let y = 70; y <= 90; y++) w.core.setBlock(500, y, 500, Block.Air);
  w.core.setBlock(500, 69, 500, Block.Greystone);
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 80, 500.5]);
  const p = [...w.core.players.values()][0];
  // A modified client claims "on ground" all the way down.
  for (let y = 79; y >= 70; y -= 1) { w.advance(100); a.send({ t: C.Move, x: 500.5, y, z: 500.5, yaw: 0, pitch: 0, flags: MOVE_GROUND }); }
  expect(p.stats.hp).toBe(10 - (10 - 3)); // 10 blocks → 7 damage
});

test('walking up a row of half blocks and steps is never corrected, and standing on one counts as ground', () => {
  const { w, a, move, pos } = arena();
  w.core.setBlock(502, 90, 500, Block.CobbleSlab);
  w.core.setBlock(503, 90, 500, Block.CobbleSlab);
  w.core.setBlock(504, 90, 500, Block.CobbleStair); // tall side toward +x
  w.core.setBlock(505, 90, 500, Block.Cobble);
  const path: [number, number][] = [[501.2, 90], [501.8, 90.5], [502.4, 90.5], [503.0, 90.5], [503.6, 90.5], [504.2, 90.5], [504.8, 91], [505.4, 91]];
  for (const [x, y] of path) { w.advance(150); move(x, y); }
  expect(a.conn.last(S.Correct)).toBeUndefined();
  expect(pos()[1]).toBe(91);
  for (let i = 0; i < 20; i++) { w.advance(100); move(505.4, 91); }
  expect(a.conn.last(S.Correct)).toBeUndefined(); // no hover check: the full block holds us
  w.core.teleport(a.conn.id, [502.5, 90.5, 500.5]);
  for (let i = 0; i < 20; i++) { w.advance(100); move(502.5, 90.5); }
  expect(pos()[1]).toBe(90.5); // resting on a half block is not hovering
});
