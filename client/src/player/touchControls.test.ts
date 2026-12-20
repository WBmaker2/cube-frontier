// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TouchControls, HOLD_MS, STICK_RADIUS } from './touch';

function fakeInput() {
  return { external: { forward: 0, strafe: 0, jump: false, sprint: false, down: false }, turned: [0, 0], turn(dx: number, dy: number) { this.turned[0] += dx; this.turned[1] += dy; } };
}
function acts(flying = false) {
  return { breakStart: vi.fn(), breakEnd: vi.fn(), place: vi.fn(), action: vi.fn(), menu: vi.fn(), canFly: () => true, flying: () => flying, toggleFly: vi.fn() };
}
function touch(target: EventTarget, type: string, id: number, x: number, y: number) {
  const t = { identifier: id, clientX: x, clientY: y, target };
  const e = new Event(type, { bubbles: true, cancelable: true }) as any;
  e.changedTouches = [t]; e.touches = [t];
  target.dispatchEvent(e);
  return e as Event;
}

describe('TouchControls', () => {
  beforeEach(() => { vi.useFakeTimers(); (window as any).innerWidth = 1000; (window as any).innerHeight = 500; });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  it('a thumb on the left becomes a floating stick that moves, sprints and resets', () => {
    const inp = fakeInput(); const tc = new TouchControls(document.body, inp as any, acts());
    const pad = tc.el.querySelector('.tpad')!;
    touch(pad, 'touchstart', 1, 100, 300);
    touch(window, 'touchmove', 1, 100, 300 - STICK_RADIUS);
    expect(inp.external.forward).toBeCloseTo(1);
    expect(inp.external.sprint).toBe(false);
    touch(window, 'touchmove', 1, 100, 300 - STICK_RADIUS * 2);
    expect(inp.external.sprint).toBe(true);
    touch(window, 'touchend', 1, 100, 200);
    expect(inp.external).toMatchObject({ forward: 0, strafe: 0, sprint: false });
    tc.destroy();
  });

  it('on the right: drag turns, a quick tap places, a still hold breaks until release', () => {
    const inp = fakeInput(); const a = acts(); const tc = new TouchControls(document.body, inp as any, a);
    const pad = tc.el.querySelector('.tpad')!;
    touch(pad, 'touchstart', 2, 700, 200); touch(window, 'touchmove', 2, 760, 200); touch(window, 'touchend', 2, 760, 200);
    expect(inp.turned[0]).toBe(120); expect(a.place).not.toHaveBeenCalled();
    touch(pad, 'touchstart', 3, 700, 200); touch(window, 'touchend', 3, 700, 200);
    expect(a.place).toHaveBeenCalledTimes(1);
    touch(pad, 'touchstart', 4, 700, 200); vi.advanceTimersByTime(HOLD_MS + 10);
    expect(a.breakStart).toHaveBeenCalledTimes(1);
    touch(window, 'touchend', 4, 700, 200);
    expect(a.breakEnd).toHaveBeenCalledTimes(1); expect(a.place).toHaveBeenCalledTimes(1);
    tc.destroy();
  });

  it('stick and look work at the same time with two thumbs', () => {
    const inp = fakeInput(); const tc = new TouchControls(document.body, inp as any, acts());
    const pad = tc.el.querySelector('.tpad')!;
    touch(pad, 'touchstart', 1, 100, 300); touch(pad, 'touchstart', 2, 800, 200);
    touch(window, 'touchmove', 1, 100 + STICK_RADIUS, 300); touch(window, 'touchmove', 2, 800, 230);
    expect(inp.external.strafe).toBeCloseTo(1); expect(inp.turned[1]).toBe(60);
    tc.destroy();
  });

  it('top-bar buttons act on release; fly-down shows only while flying; destroy cleans up', () => {
    const inp = fakeInput(); const a = acts(true);
    document.body.classList.add('is-touch');
    const tc = new TouchControls(document.body, inp as any, a, ['inventory', 'chat']);
    const bag = tc.el.querySelector('.tinventory')!;
    touch(bag, 'touchstart', 5, 0, 0); expect(a.action).not.toHaveBeenCalled();
    touch(bag, 'touchend', 5, 0, 0); expect(a.action).toHaveBeenCalledWith('inventory');
    expect((tc.el.querySelector('.tdown') as HTMLElement).hidden).toBe(false);
    touch(tc.el.querySelector('.tdown')!, 'touchstart', 6, 0, 0); expect(inp.external.down).toBe(true);
    tc.destroy();
    expect(inp.external.down).toBe(false);
    expect(document.body.classList.contains('is-touch')).toBe(false);
    expect(tc.el.isConnected).toBe(false);
  });
});
