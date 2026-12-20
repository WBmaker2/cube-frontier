import { ENV, serverHttpUrl } from '../config';

export type Account = { token: string; nickname: string };
const KEY = 'cf-account';

export function loadAccount(): Account | null {
  try { const a = JSON.parse(localStorage.getItem(KEY) || 'null'); return a?.token ? a : null; } catch { return null; }
}
export function saveAccount(a: Account | null) { try { a ? localStorage.setItem(KEY, JSON.stringify(a)) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } }

const WORDS_KEY = 'cf-recovery';
/**
 * Recovery words kept on this device so they can be shown again (settings). The token that already sits in the
 * same storage gives the same access, so keeping the words here adds little risk; they matter when storage is wiped.
 */
export function saveRecoveryWords(words: string[] | null) { try { words ? localStorage.setItem(WORDS_KEY, JSON.stringify(words)) : localStorage.removeItem(WORDS_KEY); } catch { /* storage blocked */ } }
export function loadRecoveryWords(): string[] | null {
  try { const w = JSON.parse(localStorage.getItem(WORDS_KEY) || 'null'); return Array.isArray(w) && w.length === 4 && w.every((x) => typeof x === 'string') ? w : null; } catch { return null; }
}

export const ERROR_TEXT: Record<string, string> = {
  LENGTH: '닉네임은 2~12자로 지어 주세요.', BANNED_WORD: '쓸 수 없는 낱말이 들어 있어요.', CHARS: '한글, 영어, 숫자만 쓸 수 있어요.',
  LIMIT_PER_PLAYER: '월드는 한 사람당 3개까지 만들 수 있어요.', LIMIT_TOTAL: '서버에 월드가 가득 찼어요. 관리자에게 문의하세요.',
  BAD_INVITE: '초대 코드가 맞지 않아요.', BAD_TOKEN: '계정 정보가 맞지 않아요. 복구 단어로 되찾아 주세요.', NOT_FOUND: '그 복구 단어로 된 계정이 없어요.',
  REPLACED: '다른 탭이나 기기에서 같은 계정으로 들어왔어요. 이 화면은 연결을 끊었어요.',
  OUTDATED: '게임이 새 버전으로 바뀌었어요. 페이지를 새로고침해 주세요.',
  RESTORED: '관리자가 월드를 백업으로 되돌렸어요. 다시 들어와 주세요.',
  WORLD_FULL: '월드가 가득 찼어요 (최대 15명). 잠시 뒤에 다시 들어와 주세요.', BANNED: '이 계정은 이용이 제한되었어요.', MAINTENANCE: '지금은 점검 중이에요.',
  NOT_MEMBER: '이 월드의 멤버가 아니에요.', TARGET_GONE: '그 친구가 지금 월드에 없어서 신고할 수 없어요.',
  QUOTA: '이번 기간의 플레이 시간을 다 썼어요. 관리자에게 문의하세요.', ARCHIVED: '오래 쓰지 않아 보관된 월드예요.', LOCKED: '관리자가 잠근 월드예요.', KICKED: '월드에서 내보내졌어요.',
  RATE_LIMIT: '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.', TOO_LARGE: '보낸 내용이 너무 길어요.', CREATE_FAILED: '월드를 만들지 못했어요. 잠시 뒤에 다시 해 주세요.', BAD_JSON: '요청 형식이 맞지 않아요.', NAME: '월드 이름을 입력해 주세요.', NETWORK: '서버에 연결할 수 없어요.',
};
export const errorText = (c: string) => ERROR_TEXT[c] ?? `문제가 생겼어요 (${c})`;

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string } = {}): Promise<T & { error?: string }> {
  try {
    const res = await fetch(serverHttpUrl(ENV) + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    return (await res.json().catch(() => ({ error: `HTTP_${res.status}` }))) as T & { error?: string };
  } catch { return { error: 'NETWORK' } as T & { error?: string }; }
}
