import { extrudeIcon, swingPose, ViewModel, SWING_SECONDS } from './viewModel';
import { Block } from '@shared/blocks';
import { toolItem, Tier } from '@shared/items';

const T = 4;
const pic = (on: [number, number][]) => { const p = new Uint8ClampedArray(T * T * 4); for (const [x, y] of on) p.set([200, 100, 50, 255], (y * T + x) * 4); return p; };

test('an icon becomes a thin solid with only its outside faces', () => {
  const one = extrudeIcon(pic([[1, 1]]), T, 1);
  expect(one.getIndex()!.count / 6).toBe(6); // a lone pixel is a little box
  const two = extrudeIcon(pic([[1, 1], [2, 1]]), T, 1);
  expect(two.getIndex()!.count / 6).toBe(10); // two side by side share no face
});

test('a swing strikes and comes back to rest', () => {
  expect(swingPose(0)).toEqual({ pitch: 0, forward: 0, down: 0 });
  expect(swingPose(0.35).pitch).toBeCloseTo(-1.1);
  expect(Math.abs(swingPose(0.99).pitch)).toBeLessThan(0.05);
});

function vm() { return new ViewModel(() => pic([[0, 0], [1, 1], [2, 2], [3, 3]]), T); }
const still = { digging: false, speed: 0, light: 1 };

test('shows an empty hand, a tool or a block, after a short dip', () => {
  const v = vm();
  v.update(0.2, null, still);
  const shown = () => (v as any).current as { children: { children?: unknown[]; type: string }[] };
  expect(shown().children[0].type).toBe('Group'); // the arm
  v.update(0.05, toolItem('hammer', Tier.Wood), still);
  expect((v as any).item).toBe(null); // still lowering the hand
  v.update(0.2, toolItem('hammer', Tier.Wood), still);
  expect((v as any).item).toBe(toolItem('hammer', Tier.Wood));
  v.update(0.3, Block.Brick, still);
  expect(shown().children[0].type).toBe('Mesh');
});

test('keeps swinging while digging, one swing per click otherwise', () => {
  const v = vm();
  v.update(0.2, null, still);
  v.swing(); expect(v.swinging).toBe(true);
  v.update(SWING_SECONDS + 0.01, null, still); expect(v.swinging).toBe(false);
  v.update(0.01, null, { ...still, digging: true }); expect(v.swinging).toBe(true);
});
