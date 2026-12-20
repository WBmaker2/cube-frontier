import { WorldCore, type GameMode } from '../../../server/src/world/WorldCore';
import { installGameplay, type WorldServices } from '../../../server/src/world/gameplay';
import type { Conn } from '../../../server/src/world/session';
import { DEFAULT_BANNED } from '@shared/chatFilter';
import type { LocalPersist } from './localPersist';

export const LOCAL_KEY = 'me';
const TICK_MS = 100;

/** Single player has no lobby: default banned words, chat on, no invites or bans. */
const localServices: WorldServices = {
  bannedWords: async () => DEFAULT_BANNED, chatEnabled: async () => true,
  resetInvite: async () => '', banFromWorld: async () => {},
};

/**
 * The real world rules (the same WorldCore and systems the server runs) inside the browser, so single player
 * gets survival, crafting, creatures and the journal for free. `socket()` gives NetClient a WebSocket look-alike.
 */
export class LocalServer {
  readonly core: WorldCore;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextId = 0;

  constructor(readonly persist: LocalPersist, o: { worldId: string; seed: number; mode: GameMode; template?: 'natural' | 'flat' }) {
    this.core = new WorldCore({ template: o.template, worldId: o.worldId, seed: o.seed, ownerKey: LOCAL_KEY, persist, now: () => Date.now(), mode: o.mode, pvp: false });
    installGameplay(this.core, { worldId: o.worldId, services: () => localServices });
  }

  /** A WebSocket stand-in wired to this world. Messages are delivered on the next microtask, like a network would. */
  socket(nickname = '나'): WebSocket {
    const id = `local-${++this.nextId}`;
    const server = this;
    let open = true;
    const ws: any = {
      readyState: 0, binaryType: 'arraybuffer', onopen: null, onmessage: null, onclose: null, onerror: null,
      send(buf: ArrayBuffer) { if (open) { const copy = buf.slice(0); queueMicrotask(() => { if (open) server.core.onMessage(id, copy); }); } },
      close() { if (!open) return; open = false; ws.readyState = 3; server.core.leave(id); server.stopIfEmpty(); queueMicrotask(() => ws.onclose?.({ code: 1000 })); },
    };
    const conn: Conn = {
      id,
      send(buf) { const copy = buf.slice(0); queueMicrotask(() => { if (open) ws.onmessage?.({ data: copy }); }); },
      close(code) { if (!open) return; open = false; ws.readyState = 3; queueMicrotask(() => ws.onclose?.({ code })); },
    };
    queueMicrotask(() => {
      ws.readyState = 1; ws.onopen?.();
      this.core.join(conn, { key: LOCAL_KEY, nickname });
      this.start();
    });
    return ws as WebSocket;
  }

  private start() { if (!this.timer) this.timer = setInterval(() => this.core.tick(), TICK_MS); }
  private stopIfEmpty() { if (this.timer && this.core.players.size === 0) { clearInterval(this.timer); this.timer = null; } }

  /** Saves players and blocks now (page hidden, leaving). */
  saveNow() {
    for (const p of this.core.players.values()) this.core.savePlayer(p);
    this.core.hooks.onFlush?.();
    this.persist.flush();
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}
