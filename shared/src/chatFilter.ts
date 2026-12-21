// Chat & nickname safety (design §7.3, §7.4). Text is reduced to letters only (spacing, symbols and
// digits dropped) and typed-out jamo (ㅅㅣㅂㅏㄹ) is composed back into syllables. Syllable words then match
// whole syllables, and jamo-only words (ㅅㅂ) match only bare jamo, so 갑시다 or 밥상 are never caught.
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

// Default banned words, by kind. Text is matched as letters only with spaces dropped (see normalize), so a
// word is listed only when it does not also turn up inside everyday words or across two of them: 씹다, 보지 마,
// 졸라서, 의자 위(자위), 야 동굴(야동), 강 간다(강간), 한 남자(한남), 무지개 새(개새), 2개 씹어(개씹), 구운 지렁이(운지) and "is exciting"(sex) are why
// those are left out. Everyday words that do contain a listed word are cut out first (DEFAULT_ALLOWED).
export const DEFAULT_BANNED = [
  // 욕설과 그 변형
  '시발', '씨발', '씨빨', '씨바', '씨팔', '시팔', '씨펄', '시펄', '쓰발', '쒸발', '씌발', '싀발', '씨부랄', '시부랄', '씨부럴', '씨블', '시벌탱',
  'ㅅㅂ', 'ㅆㅂ', 'ㅅ발', 'ㅆ발', '시ㅂ', '씨ㅂ', '썅', '쌍놈', '쌍년', '염병', '육시랄', '니기미', '니미럴', '젠장할',
  '병신', '븅신', '빙신', '병싄', '병쉰', '븽신', '등신', 'ㅂㅅ', 'ㅄ', '븅딱', '병딱',
  '새끼', '새꺄', '새퀴', '섀끼', '쌔끼', '쉐끼', '색히', '색꺄', '개새기', '개세끼', '개색기', '개샛기', 'ㅅㄲ',
  '좆', '좃같', '졷같', 'ㅈ같', 'ㅈ밥', 'ㅈ까', '존나', '조낸', 'ㅈㄴ',
  '씹새', '씹창', '씹년', '씹놈', '씹할', '씹덕',
  'ㅈㄹ', '지랄', '미친놈', '미친년', '미친새', '미췬', '미칀', 'ㅁㅊ', '또라이', '정신병자',
  '닥쳐', '닥치라', '닥ㅊ', 'ㄷㅊ', '꺼져', 'ㄲㅈ', '아가리', '대가리', '주둥아리', '엿먹어', '엿이나', 'ㅗ',
  '호로자식', '후레자식', '화냥년', '창녀', '창년', '잡놈', '잡년', 'ㅆㄹㄱ',
  // 패드립(가족 욕)
  '엠창', '앰창', '엄창', '엄준식', '느금', '느개비', '니애미', '애미', '애비', '에미뒤', 'ㄴㄱㅁ',
  // 죽음·자해를 부추기는 말
  '자살해', '자살하라', '자살각', '뒈져', '뒤져라', '뒤져버', '디져라', '죽어버려', '죽여버', '목매달',
  // 사람·집단을 깔보는 말
  '급식충', '잼민이', '틀딱', '틀니딱', '맘충', '한남충', '한녀충', '김치녀', '된장녀', '보슬아치', '꼴페미', '메갈', '일베',
  '짱깨', '짱개', '쪽바리', '쪽발이', '조센징', '깜둥이', '똥남아', '개슬람', '전라디언',
  '찐따', '찐찌버거', '관종', '뚱땡이',
  // 성적인 말
  '섹스', '쎅스', '섹드립', '야짤', '강간범', '기모띠', '꼴리', '빠구리', '보빨', '젖같',
  // 영문 자판으로 친 한글 욕(tlqkf = 시발, qudtls = 병신 …)과 로마자
  'tlqkf', 'qudtls', 'whssk', 'rotorl', 'wlfkf', 'alcls', 'tprtm', 'sibal', 'shibal', 'byungsin', 'byeongsin', 'gaesaekki',
  // 영어
  'fuck', 'fuk', 'fck', 'phuck', 'motherf', 'shit', 'bitch', 'damn', 'asshole', 'bastard', 'dumbass', 'dick', 'pussy', 'cunt', 'slut',
  'nigger', 'nigga', 'retard', 'faggot', 'kys', 'stfu', 'wtf', 'porn', 'hentai',
];

/** Bump when DEFAULT_BANNED grows: the lobby then adds the new defaults to a list the admin already saved. */
export const BANNED_DEFAULTS_REV = 2;
/** Most words the admin's list keeps. */
export const BANNED_WORDS_MAX = 1000;

/** Everyday words that contain a banned word (시발점 = starting point, 새끼손가락 = little finger, 등신대 = life-size). */
export const DEFAULT_ALLOWED = [
  '시발점', '시발역', '새끼손가락', '새끼발가락', '새끼손톱', '새끼발톱', '새끼줄', '새끼고양이', '새끼강아지', '새끼오리', '새끼곰', '새끼양', '새끼돼지', '새끼새',
  '등신대', '등신불', '불이꺼져', '불꺼져', '꺼져있', '꺼져서', '메갈로돈', 'dickens', 'scunthorpe',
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

const ALLOWED_NORM = DEFAULT_ALLOWED.map(normalize);

/** Letters-only text with the everyday words of DEFAULT_ALLOWED cut out, so 시발점 never reads as 시발. */
function screened(text: string): string {
  let t = normalize(text);
  for (const a of ALLOWED_NORM) if (t.includes(a)) t = t.split(a).join('|');
  return t;
}

export function containsBanned(text: string, words: string[]): boolean {
  const t = screened(text);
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
