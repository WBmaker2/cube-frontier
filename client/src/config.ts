type Env = { VITE_SERVER_URL?: string };
export function serverHttpUrl(env: Env): string {
  return (env.VITE_SERVER_URL || 'http://localhost:8787').replace(/\/+$/, '');
}
export function serverWsUrl(env: Env): string {
  return serverHttpUrl(env).replace(/^http/, 'ws');
}
export const ENV: Env = (import.meta as any).env ?? {};
