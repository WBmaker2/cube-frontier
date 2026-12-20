import { C, S, encodeClient, decodeServer, type ClientMsg, type ServerMsg } from '@shared/protocol';

export const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];
const FATAL = new Set(['WORLD_FULL', 'BAD_INVITE', 'BANNED', 'MAINTENANCE', 'QUOTA', 'ARCHIVED', 'BAD_TOKEN', 'KICKED', 'LOCKED', 'RESTORED', 'OUTDATED']);
const MOVE_INTERVAL = 100;

type Handler<T> = (m: T) => void;
type MoveState = { x: number; y: number; z: number; yaw: number; pitch: number; flags: number };

export interface NetOpts { url: string; socket?: (url: string) => WebSocket; now?: () => number }

export class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Map<string | number, Handler<any>[]>();
  private attempt = 0;
  private fatal: string | null = null;
  private closedByUser = false;
  private lastMove: MoveState | null = null;
  private lastMoveAt = -Infinity;
  private pendingMove: MoveState | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private mk: (u: string) => WebSocket;
  private now: () => number;
  connected = false;

  constructor(private opts: NetOpts) {
    this.mk = opts.socket ?? ((u) => new WebSocket(u));
    this.now = opts.now ?? (() => performance.now());
  }

  on<T extends S>(t: T, h: Handler<Extract<ServerMsg, { t: T }>>): void;
  on(t: 'error', h: Handler<string>): void;
  on(t: 'open' | 'close', h: Handler<void>): void;
  on(t: string | number, h: Handler<any>) { const l = this.handlers.get(t) ?? []; l.push(h); this.handlers.set(t, l); }
  private emit(t: string | number, v?: unknown) { for (const h of this.handlers.get(t) ?? []) h(v); }

  connect() {
    this.closedByUser = false;
    const ws = this.mk(this.opts.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => { this.attempt = 0; this.connected = true; this.lastMove = null; this.emit('open'); };
    ws.onmessage = (e: MessageEvent) => {
      if (!(e.data instanceof ArrayBuffer)) return;
      const m = decodeServer(e.data);
      if (!m) return;
      if (m.t === S.Error && FATAL.has(m.code)) { this.fatal = m.code; this.emit('error', m.code); }
      this.emit(m.t, m);
    };
    ws.onclose = (e?: CloseEvent) => {
      this.connected = false;
      if (this.ws !== ws) return;
      // 4000: the same account joined from another tab or device; reconnecting would push it out again.
      if (e?.code === 4000 && !this.fatal) { this.fatal = 'REPLACED'; this.emit('error', 'REPLACED'); }
      this.emit('close');
      if (this.fatal || this.closedByUser) return;
      const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
      this.attempt++;
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  send(m: ClientMsg) { if (this.ws && this.ws.readyState === 1) this.ws.send(encodeClient(m)); }

  /** At most 10 Hz; skipped when nothing changed (design §5.2). Call every frame. */
  sendMove(s: MoveState) {
    const same = this.lastMove && s.x === this.lastMove.x && s.y === this.lastMove.y && s.z === this.lastMove.z && s.yaw === this.lastMove.yaw && s.pitch === this.lastMove.pitch && s.flags === this.lastMove.flags;
    if (same) { this.pendingMove = null; return; }
    this.pendingMove = s;
    if (this.now() - this.lastMoveAt < MOVE_INTERVAL - 0.001) return;
    this.flushMove();
  }
  private flushMove() {
    if (!this.pendingMove || !this.ws || this.ws.readyState !== 1) return;
    const s = this.pendingMove;
    this.send({ t: C.Move, ...s });
    this.lastMove = s; this.pendingMove = null; this.lastMoveAt = this.now();
  }

  close() {
    this.closedByUser = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
  }
  get fatalError() { return this.fatal; }
}
