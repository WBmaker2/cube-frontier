// @vitest-environment happy-dom
import { Input } from './input';

test('destroy removes the window and canvas listeners', () => {
  const el = document.createElement('canvas');
  const onAction = vi.fn(), onHotbar = vi.fn(), onPlace = vi.fn();
  const input = new Input(el, 'mouse', { onBreakStart() {}, onBreakEnd() {}, onPlace, onAction, onHotbar, onHotbarScroll() {} });
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
  expect(onAction).toHaveBeenCalledWith('inventory');
  input.destroy();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  el.dispatchEvent(new MouseEvent('contextmenu'));
  expect(onAction).toHaveBeenCalledTimes(1);
  expect(onHotbar).not.toHaveBeenCalled();
  expect(onPlace).not.toHaveBeenCalled();
});
