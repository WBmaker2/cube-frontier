// @vitest-environment happy-dom
import { saveOnHide } from './saveOnHide';

test('saves when the page is hidden or closed, and stops after removal', () => {
  const save = vi.fn();
  const off = saveOnHide(save);
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pagehide'));
  expect(save).toHaveBeenCalledTimes(2);
  off();
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pagehide'));
  expect(save).toHaveBeenCalledTimes(2);
});
