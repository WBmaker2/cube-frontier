import { serverHttpUrl, ENV } from '../../client/src/config';

const KEY = 'cf-admin-token';
export const adminToken = { get: () => sessionStorage.getItem(KEY) ?? '', set: (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY)) };
export let onLoggedOut: () => void = () => {};
export function setLoggedOutHandler(f: () => void) { onLoggedOut = f; }

const TEXT: Record<string, string> = {
  BAD_PASSWORD: '비밀번호가 맞지 않아요.', LOCKED: '실패가 많아 15분 동안 잠겼어요.', NOT_CONFIGURED: '서버에 관리자 비밀번호가 아직 설정되지 않았어요 (docs/admin.md 참고).',
  BAD_TOKEN: '로그인이 만료됐어요. 다시 로그인해 주세요.', CONFIRM_NAME: '월드 이름이 정확히 같아야 삭제돼요.', NOT_FOUND: '찾을 수 없어요.', BAD_SETTING: '설정값이 올바르지 않아요.',
  LENGTH: '닉네임은 2~12자예요.', BANNED_WORD: '금칙어가 들어 있어요.', CHARS: '쓸 수 없는 글자가 있어요.', NETWORK: '서버에 연결할 수 없어요.',
  WRONG_WORLD: '다른 월드의 백업 파일이에요. 같은 월드의 파일만 복원할 수 있어요.', BAD_BACKUP: '백업 파일 형식이 올바르지 않아요.', EMPTY: '내용을 입력해 주세요.', TOO_LARGE: '파일이 너무 커요 (16MB까지).',
};
export const errText = (e: string) => TEXT[e] ?? `오류 (${e})`;

/** Calls the Worker's /admin API with the session token. A 401 sends the user back to the login screen. */
export async function adminApi<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T & { error?: string }> {
  try {
    const res = await fetch(serverHttpUrl(ENV) + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(adminToken.get() ? { Authorization: `Bearer ${adminToken.get()}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({ error: `HTTP_${res.status}` }));
    if (res.status === 401 && path !== '/admin/login') { adminToken.set(null); onLoggedOut(); }
    return data;
  } catch { return { error: 'NETWORK' } as T & { error: string }; }
}

export const fmtDate = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '-');
export const daysAgo = (ms: number) => (ms ? `${Math.floor((Date.now() - ms) / 86_400_000)}일 전` : '-');
