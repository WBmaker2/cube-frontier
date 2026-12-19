import type { Env } from './env';

export function corsHeaders(origin: string | null, env: Env): Headers {
  const h = new Headers();
  if (origin && origin === env.ALLOWED_ORIGIN) {
    h.set('Access-Control-Allow-Origin', origin);
    h.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    h.set('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    h.set('Vary', 'Origin');
  }
  return h;
}

export function json(data: unknown, status = 200, headers?: Headers): Response {
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json');
  return new Response(JSON.stringify(data), { status, headers: h });
}

export function originAllowed(req: Request, env: Env): boolean {
  const o = req.headers.get('Origin');
  return o === env.ALLOWED_ORIGIN;
}
