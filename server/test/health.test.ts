import { handleRequest } from '../src/index';
const env = { ALLOWED_ORIGIN: 'https://me.github.io' } as any;

test('GET /health returns ok', async () => {
  const res = await handleRequest(new Request('https://x/health'), env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test('foreign origin gets no CORS header', async () => {
  const res = await handleRequest(new Request('https://x/health', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
});

test('allowed origin gets CORS header', async () => {
  const res = await handleRequest(new Request('https://x/health', { method: 'OPTIONS', headers: { Origin: 'https://me.github.io' } }), env);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://me.github.io');
});
