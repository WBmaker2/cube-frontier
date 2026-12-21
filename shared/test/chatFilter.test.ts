import { checkNickname, filterChat, containsBanned, DEFAULT_BANNED, BANNED_WORDS_MAX } from '../src/chatFilter';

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

test('everyday words that only look like banned jamo across syllables are left alone', () => {
  for (const s of ['같이 갑시다', '합시다', '입시', '조절해', '조종해 봐', '옷부터 입어', '밥상', '시바견 귀여워', '접속', '역시 바다']) {
    expect(filterChat(s)).toEqual({ text: s, blocked: false, masked: false });
  }
});

test('nicknames like 집사왕 and 조종사 are allowed', () => {
  expect(checkNickname('집사왕').ok).toBe(true);
  expect(checkNickname('조종사').ok).toBe(true);
});

test('typed-out jamo is still composed and caught', () => {
  for (const s of ['ㅅㅣㅂㅏㄹ', '시ㅂㅏㄹ', 'ㅂㅕㅇㅅㅣㄴ']) expect(containsBanned(s, DEFAULT_BANNED)).toBe(true);
});

test('words added by the admin work as syllables or as jamo', () => {
  expect(containsBanned('너 바보야', ['바보'])).toBe(true);
  expect(containsBanned('ㅂ ㅂ', ['ㅂㅂ'])).toBe(true);
  expect(containsBanned('밥보다', ['ㅂㅂ'])).toBe(false);
});

test('new default words catch common slang, family insults, slurs and keyboard-typed swears', () => {
  for (const s of ['존나 못하네', 'ㅈㄴ 웃기네', '급식충 꺼', '잼민이냐', '느금마', '엄준식', '틀딱', '찐따 같아', 'tlqkf', 'qudtls', '븅신', '개새기', '씨1팔', 'ㅗ', '자살해', '뒈져', 'S T F U', 'kys']) {
    expect(containsBanned(s, DEFAULT_BANNED)).toBe(true);
  }
});

test('everyday words that contain a banned word are allowed (시발점, 새끼손가락, 등신대 …)', () => {
  for (const s of ['여기가 시발점이야', '시발역에서 만나', '새끼손가락 걸고 약속', '새끼 고양이 귀여워', '등신대 세워 놨어', '메갈로돈 봤어', '불이 꺼져 있어']) {
    expect(filterChat(s)).toEqual({ text: s, blocked: false, masked: false });
  }
  // an allowed word next to a real swear does not hide the swear
  expect(containsBanned('시발점 시발', DEFAULT_BANNED)).toBe(true);
});

test('everyday game chat is not caught by the larger default list', () => {
  for (const s of [
    '의자 위에 앉아', '야 동굴 가자', '강 간다', '한 남자가 왔어', '한 여자가 왔어', '무지개 새 봤어', '사과 2개 씹어 먹어', '사과 3개 독버섯 2개',
    '엄마한테 졸라서 샀어', '상자 뒤져 봐', '열매 따먹자', '보관 상자', '생존 내보내기', '김치 남았어', '돼지 2개', '한 바퀴 돌았냐',
    '씨 벌레 잡자', '십 알 모았어', '구운 지렁이', '운동 신발', '보지 마', '자지 마', '바다 가리비', 'this exit', 'who reads', 'push the door',
    '같이 집 짓자', '다이아 찾았다', '고마워 친구야', '내일 또 하자', '돌 아이템 줘', '조심해', '대박',
  ]) expect(filterChat(s)).toEqual({ text: s, blocked: false, masked: false });
});

test('the default list has no repeats and stays under the saved-list cap', () => {
  expect(new Set(DEFAULT_BANNED).size).toBe(DEFAULT_BANNED.length);
  expect(DEFAULT_BANNED.length).toBeGreaterThan(150);
  expect(DEFAULT_BANNED.length).toBeLessThan(BANNED_WORDS_MAX);
});
