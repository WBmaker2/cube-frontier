import { serverHttpUrl, serverWsUrl } from './config';
test('defaults to local wrangler dev', () => {
  expect(serverHttpUrl({})).toBe('http://localhost:8787');
});
test('ws url derives from http url', () => {
  expect(serverWsUrl({ VITE_SERVER_URL: 'https://cf.me.workers.dev/' })).toBe('wss://cf.me.workers.dev');
  expect(serverWsUrl({})).toBe('ws://localhost:8787');
});
