import { wsDeps } from '../src/api';
import { decodeServer } from '../../shared/src/protocol';

/** Replaces the Worker-only WebSocketPair with a recorder, so tests can see what a refused player receives. */
export const refusals: { sent: any[]; closed?: { code: number; reason: string } }[] = [];
wsDeps.refuse = (code: string) => {
  const r: (typeof refusals)[number] = { sent: [] };
  refusals.push(r);
  const server = { accept() {}, send(b: ArrayBuffer) { r.sent.push(decodeServer(b)); }, close(c: number, why: string) { r.closed = { code: c, reason: why }; } };
  return wsDeps.refuseWith(server, code, () => new Response('refused-socket', { status: 200 }));
};
