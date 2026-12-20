import type { Action, Input } from './input';

export const STICK_RADIUS = 56;
const DEAD = 0.12;
/** Finger this far past the stick edge while pushing forward = sprint. */
const SPRINT_PAST = 1.2;
/** Left part of the screen that starts the movement stick; the rest turns the view. */
export const STICK_SIDE = 0.4;
/** A look touch that stays still this long starts breaking; a shorter still touch is a tap (place). */
export const HOLD_MS = 350;
/** Finger travel (px) under which a look touch still counts as "still". */
export const STILL_PX = 10;

/** Finger offset from the stick centre (screen px, y down) → movement in -1..1. Outside the radius it is clamped to full speed. */
export function stickVector(dx: number, dy: number): { forward: number; strafe: number } {
  let x = dx / STICK_RADIUS, y = -dy / STICK_RADIUS;
  const len = Math.hypot(x, y);
  if (len < DEAD) return { forward: 0, strafe: 0 };
  if (len > 1) { x /= len; y /= len; }
  return { forward: y, strafe: x };
}

/** Pushing the stick well past its edge, mostly forward, sprints. */
export function stickSprint(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > STICK_RADIUS * SPRINT_PAST && -dy / Math.hypot(dx, dy) > 0.7;
}

/** How a finished look touch is read: a short still touch is a tap; anything else was only turning (or a hold, handled by its timer). */
export function lookGesture(ms: number, travel: number): 'tap' | 'none' {
  return ms < HOLD_MS && travel < STILL_PX ? 'tap' : 'none';
}

export type TouchButton = 'inventory' | 'chat' | 'journal';

export interface TouchActions {
  breakStart(): void; breakEnd(): void; place(): void;
  /** Bag, chat, journal: routed like the keyboard shortcuts. */
  action(a: Action): void;
  menu(): void;
  /** Optional camera button (saves a picture of the screen). */
  screenshot?(): void;
  canFly(): boolean; flying(): boolean; toggleFly(): void;
}

type LookTouch = { id: number; x: number; y: number; sx: number; sy: number; t: number; travel: number; holding: boolean; timer: ReturnType<typeof setTimeout> | null };

/**
 * On-screen controls for phones, tablets and touch Chromebooks.
 * Left side: a floating stick that appears where the thumb lands (push past the edge to sprint).
 * Right side: drag turns the view, a short tap places, a still hold breaks.
 * Buttons: jump, break, place, fly/down (when allowed), and a top bar for menu, bag, chat, journal and full screen.
 */
export class TouchControls {
  readonly el = document.createElement('div');
  private pad = document.createElement('div');
  private stick = document.createElement('div');
  private knob = document.createElement('div');
  private stickId: number | null = null;
  private centre = { x: 0, y: 0 };
  private look: LookTouch | null = null;
  private flyBtn: HTMLButtonElement;
  private downBtn: HTMLButtonElement;
  private sync: ReturnType<typeof setInterval>;
  private onMove = (e: TouchEvent) => this.moveAll(e);
  private onEnd = (e: TouchEvent) => this.endAll(e);
  private onFs = () => this.el.classList.toggle('fs', !!fullscreenElement());

  constructor(parent: HTMLElement, private input: Input, private act: TouchActions, buttons: TouchButton[] = []) {
    this.el.className = 'touch';
    this.pad.className = 'tpad';
    this.stick.className = 'tstick';
    this.knob.className = 'tknob'; this.stick.append(this.knob);
    const btn = (cls: string, label: string, down: () => void, up?: () => void, aria?: string) => {
      const b = document.createElement('button'); b.className = 'tbtn ' + cls; b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
      b.addEventListener('touchstart', (e) => { e.preventDefault(); b.classList.add('on'); down(); }, { passive: false });
      const release = (e: TouchEvent) => { e.preventDefault(); b.classList.remove('on'); up?.(); };
      b.addEventListener('touchend', release, { passive: false });
      b.addEventListener('touchcancel', release, { passive: false });
      // a mouse or pen on a touch Chromebook still works
      b.addEventListener('click', (e) => { if ((e as PointerEvent).pointerType !== 'touch' && e.detail !== 0) { down(); up?.(); } });
      return b;
    };
    const bar = document.createElement('div'); bar.className = 'tbar';
    // top-bar buttons act on release: full screen and the on-screen keyboard (chat) only open from a finished tap
    const none = () => {};
    bar.append(btn('tmenu', '☰', none, () => act.menu(), '메뉴'));
    const labels: Record<TouchButton, string> = { inventory: '가방', chat: '채팅', journal: '기록' };
    for (const b of buttons) bar.append(btn('t' + b, labels[b], none, () => act.action(b)));
    if (act.screenshot) bar.append(btn('tshot', '📷', none, () => act.screenshot!(), '스크린샷 저장'));
    if (fullscreenSupported()) bar.append(btn('tfull', '⛶', none, () => toggleFullscreen(), '전체 화면'));
    this.flyBtn = btn('tfly', '비행', () => act.toggleFly());
    this.downBtn = btn('tdown', '내려', () => { input.external.down = true; }, () => { input.external.down = false; });
    const hint = document.createElement('div'); hint.className = 'trot'; hint.textContent = '가로로 돌리면 더 넓게 보여요';
    this.el.append(this.pad, this.stick, hint, bar,
      btn('tbreak', '부수기', () => act.breakStart(), () => act.breakEnd()),
      btn('tplace', '놓기', () => act.place()),
      btn('tjump', '점프', () => { input.external.jump = true; }, () => { input.external.jump = false; }),
      this.flyBtn, this.downBtn);
    this.pad.addEventListener('touchstart', (e) => this.start(e), { passive: false });
    window.addEventListener('touchmove', this.onMove, { passive: false });
    window.addEventListener('touchend', this.onEnd);
    window.addEventListener('touchcancel', this.onEnd);
    document.addEventListener('fullscreenchange', this.onFs);
    document.addEventListener('webkitfullscreenchange', this.onFs);
    // fly / down buttons follow the game state; a slow poll is cheaper than wiring every mode change
    const refresh = () => {
      if (!this.el.isConnected) { this.destroy(); return; } // the screen was cleared without turning us off
      this.flyBtn.hidden = !act.canFly();
      this.flyBtn.classList.toggle('on', act.flying());
      this.downBtn.hidden = !act.flying();
      if (this.downBtn.hidden) input.external.down = false;
    };
    parent.append(this.el);
    refresh();
    this.sync = setInterval(refresh, 300);
  }

  private start(e: TouchEvent) {
    e.preventDefault();
    // preventDefault keeps an open chat box focused on iOS: touching the game means "back to playing"
    const a = document.activeElement as HTMLElement | null;
    if (a?.tagName === 'INPUT') a.blur();
    for (const t of Array.from(e.changedTouches)) {
      if (this.stickId == null && t.clientX < innerWidth * STICK_SIDE) this.stickStart(t);
      else if (!this.look) this.lookStart(t);
    }
  }

  private stickStart(t: Touch) {
    this.stickId = t.identifier;
    this.centre = { x: t.clientX, y: t.clientY };
    const r = this.stick.offsetWidth / 2 || STICK_RADIUS;
    Object.assign(this.stick.style, { left: `${t.clientX - r}px`, top: `${t.clientY - r}px`, bottom: 'auto' });
    this.stick.classList.add('active');
    this.updateStick(t.clientX, t.clientY);
  }
  private updateStick(x: number, y: number) {
    const dx = x - this.centre.x, dy = y - this.centre.y;
    const v = stickVector(dx, dy);
    const sprint = stickSprint(dx, dy);
    this.input.external.forward = v.forward; this.input.external.strafe = v.strafe; this.input.external.sprint = sprint;
    this.knob.classList.toggle('sprint', sprint);
    this.knob.style.transform = `translate(${v.strafe * STICK_RADIUS}px, ${-v.forward * STICK_RADIUS}px)`;
  }
  private stickEnd() {
    this.stickId = null;
    Object.assign(this.input.external, { forward: 0, strafe: 0, sprint: false });
    this.knob.style.transform = ''; this.knob.classList.remove('sprint');
    this.stick.style.left = this.stick.style.top = this.stick.style.bottom = '';
    this.stick.classList.remove('active');
  }

  private lookStart(t: Touch) {
    const look: LookTouch = { id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t: performance.now(), travel: 0, holding: false, timer: null };
    look.timer = setTimeout(() => {
      look.timer = null;
      if (this.look === look && look.travel < STILL_PX) { look.holding = true; this.act.breakStart(); }
    }, HOLD_MS);
    this.look = look;
  }
  private lookEnd() {
    const l = this.look; if (!l) return;
    this.look = null;
    if (l.timer) clearTimeout(l.timer);
    if (l.holding) this.act.breakEnd();
    else if (lookGesture(performance.now() - l.t, l.travel) === 'tap') this.act.place();
  }

  private moveAll(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) { e.preventDefault(); this.updateStick(t.clientX, t.clientY); }
      else if (this.look && t.identifier === this.look.id) {
        e.preventDefault();
        const l = this.look;
        this.input.turn((t.clientX - l.x) * 2, (t.clientY - l.y) * 2);
        l.x = t.clientX; l.y = t.clientY;
        l.travel = Math.max(l.travel, Math.hypot(t.clientX - l.sx, t.clientY - l.sy));
      }
    }
  }
  private endAll(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) this.stickEnd();
      if (this.look && t.identifier === this.look.id) this.lookEnd();
    }
  }

  destroy() {
    clearInterval(this.sync);
    if (this.stickId != null) this.stickEnd();
    if (this.look) { if (this.look.timer) clearTimeout(this.look.timer); if (this.look.holding) this.act.breakEnd(); this.look = null; }
    Object.assign(this.input.external, { jump: false, down: false });
    window.removeEventListener('touchmove', this.onMove);
    window.removeEventListener('touchend', this.onEnd);
    window.removeEventListener('touchcancel', this.onEnd);
    document.removeEventListener('fullscreenchange', this.onFs);
    document.removeEventListener('webkitfullscreenchange', this.onFs);
    document.body.classList.remove('is-touch');
    this.el.remove();
  }
}

type FsDoc = Document & { webkitFullscreenElement?: Element; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fullscreenElement = () => document.fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;
/** iPhone Safari has no page full screen; Android Chrome, iPad and Chromebooks do. */
export function fullscreenSupported() { return !!(document.fullscreenEnabled || (document as FsDoc).webkitFullscreenEnabled); }
export function toggleFullscreen() {
  const d = document as FsDoc, root = document.documentElement as FsEl;
  if (fullscreenElement()) { (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.())?.catch?.(() => {}); return; }
  const p = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : (root.webkitRequestFullscreen?.(), undefined);
  // phones: also try to hold landscape while in full screen (Android only; refused elsewhere)
  Promise.resolve(p).then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape')).catch(() => {});
}
