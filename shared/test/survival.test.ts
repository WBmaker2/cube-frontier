import { DAY_MS, DAYLIGHT_MS, timeOfDay, fallDamage, staminaCost, canSprint, MAX_HP, MAX_STAMINA, MOVE_SPRINT } from '../src/survival';

test('day is 13 min, night 7 min; 13:00 is the start of night', () => {
  expect(DAY_MS).toBe(20 * 60_000); expect(DAYLIGHT_MS).toBe(13 * 60_000);
  const e = 5_000_000;
  expect(timeOfDay(e, e)).toEqual({ phase: 'day', t: 0 });
  expect(timeOfDay(e + 13 * 60_000, e)).toEqual({ phase: 'night', t: 0 });
  expect(timeOfDay(e + 20 * 60_000, e).phase).toBe('day');
  expect(timeOfDay(e - 1, e).phase).toBe('night'); // before epoch wraps
});

test('fall damage starts above 3 blocks, 1 per block', () => {
  expect(fallDamage(3)).toBe(0);
  expect(fallDamage(3.4)).toBe(0);
  expect(fallDamage(6)).toBe(3);
  expect(fallDamage(40)).toBe(37);
});

test('stamina costs and sprint gate', () => {
  expect(staminaCost('sprint')).toBeGreaterThan(0);
  expect(staminaCost('mine')).toBeGreaterThan(0);
  expect(staminaCost('jump')).toBeGreaterThan(0);
  expect(canSprint({ hp: 10, stamina: 0 })).toBe(false);
  expect(canSprint({ hp: 10, stamina: 0.5 })).toBe(true);
  expect(MAX_HP).toBe(10); expect(MAX_STAMINA).toBe(10);
  expect(MOVE_SPRINT).toBe(8);
});
