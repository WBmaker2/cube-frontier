import type { Input } from './input';

export const STICK_RADIUS = 56;
const DEAD = 0.12;

/** Finger offset from the stick centre (screen px, y down) → movement in -1..1. Outside the radius it is clamped to full speed. */
export function stickVector(dx: number, dy: number): { forward: number; strafe: number } {
  let x = dx / STICK_RADIUS, y = -dy / STICK_RADIUS;
  const len = Math.hypot(x, y);
  if (len < DEAD) return { forward: 0, strafe: 0 };
  if (len > 1) { x /= len; y /= len; }
  return { forward: y, strafe: x };
}

export interface TouchActions { breakStart(): void; breakEnd(): void; place(): void; inventory(): void }

/** On-screen controls for touch Chromebooks: left stick moves, right side drags the view, buttons break / place / jump / bag. */
export class TouchControls {
  readonly el = document.createElement('div');
  private stickId: number | null = null;
  private lookId: number | null = null;
  private centre = { x: 0, y: 0 };
  private last = { x: 0, y: 0 };
  private knob = document.createElement('div');
  constructor(parent: HTMLElement, private input: Input, private act: TouchActions) {
    this.el.className = 'touch';
    const stick = document.createElement('div'); stick.className = 'tstick';
    this.knob.className = 'tknob'; stick.append(this.knob);
    const look = document.createElement('div'); look.className = 'tlook';
    const btn = (cls: string, label: string, down: () => void, up?: () => void) => {
      const b = document.createElement('button'); b.className = 'tbtn ' + cls; b.textContent = label;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); down(); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); up?.(); }, { passive: false });
      return b;
    };
    this.el.append(look, stick,
      btn('tbreak', '부수기', () => act.breakStart(), () => act.breakEnd()),
      btn('tplace', '놓기', () => act.place()),
      btn('tjump', '점프', () => { input.external.jump = true; }, () => { input.external.jump = false; }),
      btn('tbag', '가방', () => act.inventory()));
    stick.addEventListener('touchstart', (e) => this.stickStart(e, stick), { passive: false });
    look.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; this.lookId = t.identifier; this.last = { x: t.clientX, y: t.clientY }; }, { passive: false });
    window.addEventListener('touchmove', (e) => this.moveAll(e), { passive: false });
    window.addEventListener('touchend', (e) => this.endAll(e));
    window.addEventListener('touchcancel', (e) => this.endAll(e));
    parent.append(this.el);
  }
  private stickStart(e: TouchEvent, stick: HTMLElement) {
    e.preventDefault();
    const t = e.changedTouches[0], r = stick.getBoundingClientRect();
    this.stickId = t.identifier; this.centre = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.updateStick(t.clientX, t.clientY);
  }
  private updateStick(x: number, y: number) {
    const v = stickVector(x - this.centre.x, y - this.centre.y);
    this.input.external.forward = v.forward; this.input.external.strafe = v.strafe;
    this.knob.style.transform = `translate(${v.strafe * STICK_RADIUS}px, ${-v.forward * STICK_RADIUS}px)`;
  }
  private moveAll(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) { e.preventDefault(); this.updateStick(t.clientX, t.clientY); }
      else if (t.identifier === this.lookId) {
        e.preventDefault();
        this.input.turn((t.clientX - this.last.x) * 2, (t.clientY - this.last.y) * 2);
        this.last = { x: t.clientX, y: t.clientY };
      }
    }
  }
  private endAll(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) { this.stickId = null; this.input.external.forward = 0; this.input.external.strafe = 0; this.knob.style.transform = ''; }
      if (t.identifier === this.lookId) this.lookId = null;
    }
  }
  destroy() { this.el.remove(); }
}
