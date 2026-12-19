// Chat & nickname safety (design §7.3, §7.4). Text is reduced to letters only (spacing, symbols and
// digits dropped) and typed-out jamo (ㅅㅣㅂㅏㄹ) is composed back into syllables. Syllable words then match
// whole syllables, and jamo-only words (ㅅㅂ) match only bare jamo, so 갑시다 or 밥상 are never caught.
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export const DEFAULT_BANNED = [
  '시발', '씨발', '씨빨', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '개새끼', '개색기', '새끼', 'ㅅㄲ', '좆', 'ㅈㄹ', '지랄', '미친놈', '미친년', '닥쳐', '꺼져', '엠창', '느금', '니애미', '애미', '애비',
  'fuck', 'shit', 'bitch', 'damn',
];

const isJamo = (c: number) => c >= 0x3131 && c <= 0x318e;

/** Composes runs of typed jamo (ㅅㅣㅂㅏㄹ → 시발); consonants not followed by a vowel stay bare. */
function composeJamo(run: string[]): string {
  let out = '';
  for (let i = 0; i < run.length; i++) {
    const cho = CHO.indexOf(run[i]), jung = i + 1 < run.length ? JUNG.indexOf(run[i + 1]) : -1;
    if (cho < 0 || jung < 0) { out += run[i]; continue; }
    let jong = 0;
    const next = run[i + 2], after = run[i + 3];
    if (next && JONG.indexOf(next) > 0 && !(after && JUNG.includes(after))) { jong = JONG.indexOf(next); i++; }
    out += String.fromCharCode(0xac00 + cho * 588 + jung * 28 + jong);
    i++;
  }
  return out;
}

/** Letters only: syllables, bare jamo (with typed runs composed) and lower-case latin. */
export function normalize(text: string): string {
  let out = '', run: string[] = [];
  const flush = () => { if (run.length) { out += composeJamo(run); run = []; } };
  for (const ch of text.toLowerCase()) {
    const c = ch.charCodeAt(0);
    if (isJamo(c)) { run.push(ch); continue; }
    if (c >= 0xac00 && c <= 0xd7a3) { flush(); out += ch; } else if (c >= 97 && c <= 122) { flush(); out += ch; }
    // spaces, digits and symbols are dropped without breaking a jamo run (ㅅ ㅂ = ㅅㅂ)
  }
  flush();
  return out;
}

export function containsBanned(text: string, words: string[]): boolean {
  const t = normalize(text);
  return words.some((w) => { const d = normalize(w); return d.length > 0 && t.includes(d); });
}

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|kr|gg|io|me|co|xyz|ly)\b)/i;
const SURNAMES = '김이박최정강조윤장임한오서신권황안송류홍전고문양손배백허유남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부황보';

export type NickCheck = { ok: true; warning?: 'REALNAME_LIKE' } | { ok: false; reason: 'LENGTH' | 'BANNED_WORD' | 'CHARS' };

export function checkNickname(s: string, words = DEFAULT_BANNED): NickCheck {
  const n = [...s.trim()];
  if (n.length < 2 || n.length > 12) return { ok: false, reason: 'LENGTH' };
  if (!/^[가-힣a-zA-Z0-9_ ]+$/.test(s.trim())) return { ok: false, reason: 'CHARS' };
  if (containsBanned(s, words)) return { ok: false, reason: 'BANNED_WORD' };
  if (n.length === 3 && /^[가-힣]{3}$/.test(s.trim()) && SURNAMES.includes(n[0])) return { ok: true, warning: 'REALNAME_LIKE' };
  return { ok: true };
}

export function filterChat(s: string, words = DEFAULT_BANNED): { text: string; blocked: boolean; masked: boolean } {
  if (LINK.test(s)) return { text: '', blocked: true, masked: false };
  if (!containsBanned(s, words)) return { text: s, blocked: false, masked: false };
  let text = s;
  for (const w of words) {
    const chars = [...w].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    text = text.replace(new RegExp(chars.join('[^가-힣a-zA-Z]*'), 'gi'), (m) => '♡'.repeat(Math.min(3, [...m].length)));
  }
  if (containsBanned(text, words)) text = '(가려진 메시지)';
  return { text, blocked: false, masked: true };
}
