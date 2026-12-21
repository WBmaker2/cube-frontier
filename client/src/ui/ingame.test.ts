// @vitest-environment happy-dom
import { installIngameUi } from './ingame';

function fakeGame(mode: 'mouse' | 'drag') {
  return {
    running: true, onMenu: null as null | ((free: boolean) => void), backend: {},
    input: { enabled: true, mode, keys: {}, sensitivity: 0, requestLock: vi.fn() },
    world: { manager: { setViewDistance() {} } }, setRenderScale() {}, setEffects() {}, canvas: document.createElement('canvas'), shakeEnabled: true,
  } as any;
}

beforeEach(() => localStorage.setItem('cf-settings', JSON.stringify({ inputMode: 'drag', touchControls: 'off' })));

test('the menu key opens the pause card in drag mode and closes it again', () => {
  const ui = document.createElement('div');
  const game = fakeGame('drag');
  const r = installIngameUi(ui, game, { leave() {} });
  game.onMenu(true);
  expect(r.paused).toBe(true);
  expect(game.input.enabled).toBe(false);
  game.onMenu(false);
  expect(r.paused).toBe(false);
  expect(game.input.enabled).toBe(true);
  r.dispose();
});

test('a menu key that closed a panel does not open the pause card', () => {
  const ui = document.createElement('div');
  const game = fakeGame('drag');
  const r = installIngameUi(ui, game, { leave() {} });
  game.onMenu(false);
  expect(r.paused).toBe(false);
  r.dispose();
  expect(game.onMenu).toBeNull();
});

test('mouse mode shows a click-to-start card with the controls until the mouse is captured', () => {
  localStorage.setItem('cf-settings', JSON.stringify({ inputMode: 'mouse', touchControls: 'off' }));
  const ui = document.createElement('div');
  const game = fakeGame('mouse');
  const r = installIngameUi(ui, game, { leave() {}, creative: true });
  const card = ui.querySelector('.start-card') as HTMLElement;
  expect(card).not.toBeNull();
  expect(card.textContent).toContain('W A S D');
  expect(card.textContent).toContain('비행');
  card.click();
  expect(game.input.requestLock).toHaveBeenCalled();
  expect(ui.querySelector('.start-card')).toBeNull();
  r.dispose();
});
