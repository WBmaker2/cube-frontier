// Chat & nickname safety (design §7.3, §7.4). Matching is done on fully decomposed jamo so that
// spacing, symbols, digits and typed-out jamo (ㅅㅣㅂㅏㄹ) don't slip through.
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export const DEFAULT_BANNED = [
  '시발', '씨발', '씨빨', '시바', '씨바', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '개새끼', '개색기', '새끼', 'ㅅㄲ', '좆', 'ㅈㄹ', '지랄', '미친놈', '미친년', '닥쳐', '꺼져', '엠창', '느금', '니애미', '애미', '애비',
  'fuck', 'shit', 'bitch', 'damn',
];

export function decompose(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) {
    const c = ch.charCodeAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) {
      const s = c - 0xac00;
      out += CHO[Math.floor(s / 588)] + JUNG[Math.floor((s % 588) / 28)] + JONG[s % 28];
    } else if ((c >= 0x3131 && c <= 0x318e) || (c >= 97 && c <= 122)) out += ch;
    // everything else (spaces, digits, symbols) is dropped
  }
  return out;
}

export function containsBanned(text: string, words: string[]): boolean {
  const t = decompose(text);
  return words.some((w) => { const d = decompose(w); return d.length > 0 && t.includes(d); });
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
