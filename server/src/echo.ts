import type { Env } from './env';
import { originAllowed } from './http';

/** Connection diagnostics: echoes every frame back. Used by the client's diagnostics screen. */
export function echoRoute(req: Request, env: Env, url: URL): Response | null {
  if (url.pathname !== '/echo') return null;
  if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
  if (!originAllowed(req, env)) return new Response('forbidden', { status: 403 });
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.addEventListener('message', (e) => server.send(e.data as ArrayBuffer));
  return new Response(null, { status: 101, webSocket: client });
}
