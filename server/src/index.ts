import type { Env } from './env';
import { corsHeaders, json } from './http';

export type Route = (req: Request, env: Env, url: URL, cors: Headers) => Promise<Response | null> | Response | null;
const routes: Route[] = [];
export function addRoute(r: Route) { routes.push(r); }

export async function handleRequest(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const cors = corsHeaders(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (url.pathname === '/health') return json({ ok: true }, 200, cors);
  for (const r of routes) {
    const res = await r(req, env, url, cors);
    if (res) return res;
  }
  return json({ error: 'NOT_FOUND' }, 404, cors);
}

export default { fetch: handleRequest };
