import { decodeServer, encodeClient, type ClientMsg, type ServerMsg } from '../../shared/src/protocol';
import type { Conn } from '../src/world/session';
import { MemoryPersist } from './memoryPersist';
import { WorldCore, type WorldInit } from '../src/world/WorldCore';

export class FakeConn implements Conn {
  sent: ServerMsg[] = []; closed: { code: number; reason: string } | null = null;
  constructor(public id: string) {}
  send(buf: ArrayBuffer) { const m = decodeServer(buf); if (m) this.sent.push(m); }
  close(code: number, reason: string) { this.closed = { code, reason }; }
  last<T extends ServerMsg['t']>(t: T) { return [...this.sent].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined; }
  all<T extends ServerMsg['t']>(t: T) { return this.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]; }
}

export function makeWorld(over: Partial<WorldInit> = {}) {
  let now = 1_000_000;
  const persist = new MemoryPersist();
  const core = new WorldCore({ worldId: 'w1', seed: 42, ownerKey: 'owner', persist, now: () => now, mode: 'creative', ...over });
  return { core, persist, advance: (ms: number) => { now += ms; }, get now() { return now; } };
}

let n = 0;
export function join(core: WorldCore, key: string, opts: { nickname?: string } = {}) {
  const conn = new FakeConn(`c${++n}`);
  const r = core.join(conn, { key, nickname: opts.nickname ?? key });
  return { conn, r, send: (m: ClientMsg) => core.onMessage(conn.id, encodeClient(m)) };
}
