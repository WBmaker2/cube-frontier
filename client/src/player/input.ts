import type { MoveInput } from './physics';

export type InputMode = 'mouse' | 'touchpad' | 'drag';
export type Action = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'sprint' | 'down' | 'inventory' | 'chat' | 'fly' | 'menu' | 'journal' | 'screenshot' | 'help' | 'map';
export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', down: 'ControlLeft',
  inventory: 'KeyE', chat: 'Enter', fly: 'KeyF', menu: 'Escape', journal: 'KeyJ', screenshot: 'KeyP', help: 'KeyH', map: 'KeyM',
};

const NO_EXT = Object.freeze({ forward: 0, strafe: 0, jump: false, sprint: false, down: false });

export interface InputEvents {
  onBreakStart(): void; onBreakEnd(): void; onPlace(): void;
  onAction(a: Action): void; onHotbar(i: number): void; onHotbarScroll(dir: 1 | -1): void;
}

/**
 * Keyboard + pointer handling. Modes (design §6): mouse = pointer lock, left hold break / right place;
 * touchpad = long press (≥300 ms) breaks, two-finger click (contextmenu) places;
 * drag = no pointer lock, dragging turns the camera, tap breaks, long press places.
 */
export class Input {
  yaw = 0; pitch = 0; sensitivity = 0.0025;
  keys: Record<Action, string> = { ...DEFAULT_KEYS };
  private down = new Set<string>();
  private pressTimer: number | null = null;
  private dragging: { x: number; y: number; moved: boolean; t: number } | null = null;
  enabled = true;

  private off: (() => void)[] = [];

  constructor(private el: HTMLElement, public mode: InputMode, private ev: InputEvents) {
    const on = <K extends string>(t: EventTarget, type: K, fn: (e: any) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(type, fn, o); this.off.push(() => t.removeEventListener(type, fn, o));
    };
    on(window, 'keydown', (e: KeyboardEvent) => this.key(e, true));
    on(window, 'keyup', (e: KeyboardEvent) => this.key(e, false));
    on(window, 'blur', () => this.down.clear());
    on(el, 'contextmenu', (e: MouseEvent) => { e.preventDefault(); if (this.enabled && this.mode !== 'drag') this.ev.onPlace(); });
    on(el, 'mousedown', (e: MouseEvent) => this.mouseDown(e));
    on(window, 'mouseup', (e: MouseEvent) => this.mouseUp(e));
    on(window, 'mousemove', (e: MouseEvent) => this.mouseMove(e));
    on(el, 'wheel', (e: WheelEvent) => this.ev.onHotbarScroll(e.deltaY > 0 ? 1 : -1), { passive: true });
  }

  /** Removes every listener (the canvas is reused by the next game). */
  destroy() {
    for (const f of this.off) f();
    this.off = [];
    if (this.pressTimer != null) clearTimeout(this.pressTimer);
    this.down.clear(); this.enabled = false;
  }

  get locked() { return document.pointerLockElement === this.el; }
  requestLock() { if (this.mode !== 'drag') this.el.requestPointerLock?.()?.catch?.(() => { this.mode = 'drag'; }); }

  private key(e: KeyboardEvent, isDown: boolean) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (isDown) {
      if (!this.down.has(e.code)) {
        for (const [a, code] of Object.entries(this.keys)) if (code === e.code) this.ev.onAction(a as Action);
        if (/^Digit[1-8]$/.test(e.code)) this.ev.onHotbar(Number(e.code.slice(5)) - 1);
      }
      this.down.add(e.code);
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    } else this.down.delete(e.code);
  }

  private mouseDown(e: MouseEvent) {
    if (!this.enabled) return;
    if (this.mode === 'mouse') {
      if (!this.locked) { this.requestLock(); return; }
      if (e.button === 0) this.ev.onBreakStart();
    } else if (this.mode === 'touchpad') {
      if (e.button !== 0) return;
      this.pressTimer = window.setTimeout(() => { this.pressTimer = null; this.ev.onBreakStart(); }, 300);
      if (!this.locked) this.requestLock();
    } else {
      this.dragging = { x: e.clientX, y: e.clientY, moved: false, t: performance.now() };
    }
  }
  private mouseUp(e: MouseEvent) {
    if (this.mode === 'drag' && this.dragging) {
      const d = this.dragging; this.dragging = null;
      if (!d.moved) (performance.now() - d.t > 400 ? this.ev.onPlace() : (this.ev.onBreakStart(), setTimeout(() => this.ev.onBreakEnd(), 250)));
      return;
    }
    if (this.pressTimer != null) { clearTimeout(this.pressTimer); this.pressTimer = null; return; }
    if (e.button === 0) this.ev.onBreakEnd();
  }
  private mouseMove(e: MouseEvent) {
    if (!this.enabled) return;
    let dx = 0, dy = 0;
    if (this.locked) { dx = e.movementX; dy = e.movementY; }
    else if (this.mode === 'drag' && this.dragging) {
      dx = e.clientX - this.dragging.x; dy = e.clientY - this.dragging.y;
      this.dragging.x = e.clientX; this.dragging.y = e.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragging.moved = true;
      dx *= 2; dy *= 2;
    } else return;
    this.turn(dx, dy);
  }
  turn(dx: number, dy: number) {
    this.yaw -= dx * this.sensitivity;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * this.sensitivity));
  }

  held(a: Action) { return this.enabled && this.down.has(this.keys[a]); }
  move(fly: boolean): MoveInput {
    const ext = this.enabled ? this.external : NO_EXT;
    return {
      forward: (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0) + ext.forward,
      strafe: (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0) + ext.strafe,
      jump: this.held('jump') || ext.jump, sprint: this.held('sprint') || ext.sprint, yaw: this.yaw, fly,
      up: (this.held('jump') || ext.jump ? 1 : 0) - (this.held('down') || ext.down ? 1 : 0),
    };
  }
  /** On-screen touch controls' contribution (stick, jump, sprint, fly down). */
  external = { forward: 0, strafe: 0, jump: false, sprint: false, down: false };
}
