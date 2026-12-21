// @vitest-environment happy-dom
import { loadSettings, saveSettings, rebindKey, DEFAULT_SETTINGS, COLOR_FILTERS } from './settings';
import { DEFAULT_KEYS } from '../player/input';

beforeEach(() => localStorage.clear());

test('broken or out-of-range stored values fall back to defaults', () => {
  localStorage.setItem('cf-settings', '{not json');
  expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  localStorage.setItem('cf-settings', JSON.stringify({ viewDist: 99, renderScale: 0.1, sensitivity: 'fast', inputMode: 'joystick', colorBlind: 'x', shake: 'yes', keys: { forward: 5 } }));
  const s = loadSettings();
  expect(s.viewDist).toBe(8);
  expect(s.renderScale).toBe(0.5);
  expect(s.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
  expect(s.inputMode).toBe('mouse');
  expect(s.colorBlind).toBe('off');
  expect(s.shake).toBe(true);
  expect(s.monsters).toBe(true); // night monsters on unless turned off
  expect(s.keys).toEqual(DEFAULT_KEYS);
});

test('settings round-trip through localStorage', () => {
  const s = { ...DEFAULT_SETTINGS, viewDist: 3, inputMode: 'drag' as const, colorBlind: 'deut' as const, shake: false, monsters: false };
  saveSettings(s);
  expect(loadSettings()).toEqual(s);
});

test('rebinding a key that another action uses unbinds the old action', () => {
  const keys = rebindKey({ ...DEFAULT_KEYS }, 'jump', 'KeyW');
  expect(keys.jump).toBe('KeyW');
  expect(keys.forward).toBe('');
  expect(keys.back).toBe('KeyS');
});

test('there is a colour filter for each colour-blind mode', () => {
  expect(Object.keys(COLOR_FILTERS).sort()).toEqual(['deut', 'prot', 'trit']);
});

test('old saved settings get effects on; effects off survives save and load', () => {
  localStorage.setItem('cf-settings', JSON.stringify({ viewDist: 3 }));
  expect(loadSettings().effects).toBe(true);
  saveSettings({ ...DEFAULT_SETTINGS, effects: false });
  expect(loadSettings().effects).toBe(false);
});
