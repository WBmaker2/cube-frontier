// @vitest-environment happy-dom
import { navEnter, navStay, navHome } from './nav';

test('Back in a menu returns once; in a game it pauses and stays', () => {
  const back = vi.fn();
  navEnter(back);
  expect(history.state).toEqual({ cf: 1 });
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  expect(back).toHaveBeenCalledTimes(1);
  const pause = vi.fn();
  navStay(pause);
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  expect(pause).toHaveBeenCalledTimes(2);
  expect(history.state).toEqual({ cf: 1 });
  navHome();
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  expect(pause).toHaveBeenCalledTimes(2);
});
