import { stickVector, stickSprint, lookGesture, STICK_RADIUS, HOLD_MS, STILL_PX } from './touch';

test('inside the radius the stick is proportional', () => {
  const v = stickVector(STICK_RADIUS / 2, 0);
  expect(v.strafe).toBeCloseTo(0.5); expect(v.forward).toBeCloseTo(0);
});

test('a touch outside the radius is clamped to full speed in that direction', () => {
  const v = stickVector(0, -STICK_RADIUS * 3); // finger far above the centre = forward
  expect(v.forward).toBeCloseTo(1); expect(v.strafe).toBeCloseTo(0);
  const d = stickVector(STICK_RADIUS * 5, STICK_RADIUS * 5);
  expect(Math.hypot(d.forward, d.strafe)).toBeCloseTo(1);
});

test('a tiny movement is a dead zone', () => {
  expect(stickVector(2, -2)).toEqual({ forward: 0, strafe: 0 });
});

test('pushing well past the edge, mostly forward, sprints; sideways or inside does not', () => {
  expect(stickSprint(0, -STICK_RADIUS * 1.5)).toBe(true);
  expect(stickSprint(0, -STICK_RADIUS * 0.9)).toBe(false);
  expect(stickSprint(STICK_RADIUS * 1.5, 0)).toBe(false);
  expect(stickSprint(0, STICK_RADIUS * 1.5)).toBe(false);
});

test('a short still touch is a tap; a long or moving one is not', () => {
  expect(lookGesture(120, 3)).toBe('tap');
  expect(lookGesture(HOLD_MS + 50, 3)).toBe('none');
  expect(lookGesture(120, STILL_PX + 5)).toBe('none');
});
