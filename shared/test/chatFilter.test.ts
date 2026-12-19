import { checkNickname, filterChat, containsBanned, DEFAULT_BANNED } from '../src/chatFilter';

test('nickname length 2..12', () => {
  expect(checkNickname('a')).toEqual({ ok: false, reason: 'LENGTH' });
  expect(checkNickname('a'.repeat(13))).toEqual({ ok: false, reason: 'LENGTH' });
  expect(checkNickname('바위토끼').ok).toBe(true);
});

test('nickname with a banned word is refused', () => {
  expect(checkNickname('시발토끼')).toEqual({ ok: false, reason: 'BANNED_WORD' });
});

test('real-name-like nickname is allowed with a warning', () => {
  expect(checkNickname('김민준')).toEqual({ ok: true, warning: 'REALNAME_LIKE' });
  expect(checkNickname('바위토끼')).toEqual({ ok: true });
});

test('banned words are caught through spacing, symbols, digits and typed jamo', () => {
  for (const s of ['시발', '시 발', '시.발', '시1발', 'ㅅㅂ', 'ㅅ ㅂ', 'ㅅㅣㅂㅏㄹ', '병!신', 'F u c k']) expect(containsBanned(s, DEFAULT_BANNED)).toBe(true);
});

test('innocent words are not caught', () => {
  expect(containsBanned('수박 먹자', DEFAULT_BANNED)).toBe(false);
  expect(containsBanned('안녕하세요 같이 놀자', DEFAULT_BANNED)).toBe(false);
});

test('chat with links is blocked', () => {
  expect(filterChat('여기 와 http://x.y').blocked).toBe(true);
  expect(filterChat('www.example.com').blocked).toBe(true);
  expect(filterChat('discord.gg/abc').blocked).toBe(true);
  expect(filterChat('안녕').blocked).toBe(false);
});

test('chat with banned words is masked, not dropped', () => {
  const r = filterChat('아 시발 졌다');
  expect(r.blocked).toBe(false);
  expect(r.text).not.toContain('시발');
  expect(r.masked).toBe(true);
});
