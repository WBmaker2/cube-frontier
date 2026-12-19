import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { installChat, allowChat, CHAT_KEEP_MS, type ChatDeps } from '../src/world/chatSystem';

function setup(over: Partial<ChatDeps> = {}) {
  const w = makeWorld({ mode: 'survival' });
  const calls: string[] = [];
  const deps: ChatDeps = {
    worldId: 'w1', bannedWords: () => ['바보'], globalChatEnabled: () => true,
    resetInvite: async () => { calls.push('invite'); return 'NEWCODE'; },
    banFromWorld: async (key) => { calls.push('ban:' + key); },
    ...over,
  };
  const chat = installChat(w.core, deps);
  return { ...w, chat, calls };
}
const sys = (c: { all: (t: S) => any[] }) => c.all(S.Chat).filter((m: any) => m.system).map((m: any) => m.text).join(' ');

test('allowChat: one message per 3 seconds', () => {
  expect(allowChat(0, 2999)).toBe(false);
  expect(allowChat(0, 3000)).toBe(true);
});

test('a second message within 3 s is dropped and the sender is told', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  a.send({ t: C.Chat, text: '안녕' });
  w.advance(1000);
  a.send({ t: C.Chat, text: '또 안녕' });
  expect(b.conn.all(S.Chat).filter((m) => !m.system).map((m) => m.text)).toEqual(['안녕']);
  expect(sys(a.conn)).toContain('3초');
});

test('messages with links are blocked; banned words are masked', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  a.send({ t: C.Chat, text: '여기 봐 https://example.com' });
  expect(b.conn.all(S.Chat).filter((m) => !m.system)).toEqual([]);
  expect(sys(a.conn)).toContain('링크');
  w.advance(3000);
  a.send({ t: C.Chat, text: '너 바보' });
  expect(b.conn.last(S.Chat)?.text).not.toContain('바보');
});

test('muted players cannot chat', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = [...w.core.players.values()][0];
  p.mutedUntil = w.now + 60_000;
  const b = join(w.core, 'b');
  a.send({ t: C.Chat, text: '안녕' });
  expect(b.conn.all(S.Chat).filter((m) => !m.system)).toEqual([]);
});

test('owner commands are refused for non-owners', () => {
  const w = setup();
  const a = join(w.core, 'a');
  a.send({ t: C.Owner, cmd: 'pvp', arg: 'on' });
  expect(w.core.pvp).toBe(false);
  expect(sys(a.conn)).toContain('주인');
});

test('owner can turn PvP on, chat off, kick, ban, and reset the invite code', async () => {
  const w = setup();
  const o = join(w.core, 'owner'), a = join(w.core, 'a'), b = join(w.core, 'b', { nickname: '구름' });
  o.send({ t: C.Owner, cmd: 'pvp', arg: 'on' });
  expect(w.core.pvp).toBe(true);
  o.send({ t: C.Owner, cmd: 'chat', arg: 'off' });
  a.send({ t: C.Chat, text: '안녕' });
  expect(o.conn.all(S.Chat).filter((m) => !m.system)).toEqual([]);
  o.send({ t: C.Owner, cmd: 'kick', arg: 'a' });
  expect(a.conn.closed).not.toBeNull();
  o.send({ t: C.Owner, cmd: 'ban', arg: '구름' });
  expect(b.conn.closed).not.toBeNull();
  o.send({ t: C.Owner, cmd: 'invite', arg: '' });
  await new Promise((r) => setTimeout(r, 0));
  expect(w.calls).toEqual(['ban:b', 'invite']);
  expect(sys(o.conn)).toContain('NEWCODE');
});

test('keeps the last 50 lines for reports and purges lines older than 7 days', () => {
  const w = setup();
  const a = join(w.core, 'a'), b = join(w.core, 'b');
  for (let i = 0; i < 60; i++) { w.advance(3000); a.send({ t: C.Chat, text: `줄 ${i}` }); }
  const ctx = w.chat.reportContext([...w.core.players.values()][0].slot)!;
  expect(ctx.targetKey).toBe('a');
  expect(ctx.lines.length).toBe(50);
  expect(ctx.lines[49].text).toBe('줄 59');
  expect(CHAT_KEEP_MS).toBe(7 * 24 * 3600_000);
  w.advance(CHAT_KEEP_MS + 1);
  w.chat.purge();
  expect(w.chat.lines().length).toBe(0);
  void b;
});

test('chat lines are written to storage with the 30 s flush, not on every message', () => {
  const w = setup();
  let writes = 0;
  const orig = w.persist.setMeta.bind(w.persist);
  w.persist.setMeta = (k: string, v: string) => { if (k === 'chatLog') writes++; orig(k, v); };
  const a = join(w.core, 'a'); join(w.core, 'b');
  for (let i = 0; i < 3; i++) { a.send({ t: C.Chat, text: '안녕 ' + i }); w.advance(3000); }
  expect(writes).toBe(0);
  w.advance(30_000); w.core.tick();
  expect(writes).toBe(1);
  expect(JSON.parse(w.persist.meta('chatLog')!).length).toBe(3);
  w.advance(30_000); w.core.tick();
  expect(writes).toBe(1); // nothing new, nothing written
});

test('the last player leaving saves the chat log', () => {
  const w = setup();
  const a = join(w.core, 'a');
  a.send({ t: C.Chat, text: '잘 있어' });
  w.core.leave(a.conn.id);
  expect(JSON.parse(w.persist.meta('chatLog')!).map((l: any) => l.text)).toEqual(['잘 있어']);
});
