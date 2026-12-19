export type DiagResult = { webgl2: boolean; websocket: 'ok' | 'blocked' | 'timeout'; indexedDb: boolean; pointerLock: boolean };

type SocketLike = { onopen?: (() => void) | null; onerror?: (() => void) | null; close(): void };
export interface DiagProbes {
  getWebGL2(): unknown | null;
  openSocket(url: string): SocketLike;
  openIdb(): Promise<boolean>;
  pointerLockSupported(): boolean;
}

export const browserProbes: DiagProbes = {
  getWebGL2: () => document.createElement('canvas').getContext('webgl2'),
  openSocket: (url) => new WebSocket(url) as unknown as SocketLike,
  openIdb: () =>
    new Promise<boolean>((resolve) => {
      try {
        const req = indexedDB.open('cf-diag');
        req.onsuccess = () => { req.result.close(); resolve(true); };
        req.onerror = () => resolve(false);
      } catch { resolve(false); }
    }),
  pointerLockSupported: () => 'requestPointerLock' in HTMLElement.prototype,
};

function probeSocket(url: string, p: DiagProbes): Promise<DiagResult['websocket']> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: DiagResult['websocket'], ws?: SocketLike) => {
      if (done) return; done = true;
      try { ws?.close(); } catch { /* ignore */ }
      resolve(r);
    };
    let ws: SocketLike;
    try { ws = p.openSocket(url); } catch { return finish('blocked'); }
    ws.onopen = () => finish('ok', ws);
    ws.onerror = () => finish('blocked', ws);
    setTimeout(() => finish('timeout', ws), 5000);
  });
}

export async function runDiagnostics(env: { serverUrl: string }, p: DiagProbes = browserProbes): Promise<DiagResult> {
  let webgl2 = false;
  try { webgl2 = !!p.getWebGL2(); } catch { /* false */ }
  let indexedDb = false;
  try { indexedDb = await p.openIdb(); } catch { /* false */ }
  let pointerLock = false;
  try { pointerLock = p.pointerLockSupported(); } catch { /* false */ }
  const websocket = await probeSocket(env.serverUrl + '/echo', p);
  return { webgl2, websocket, indexedDb, pointerLock };
}

export const DIAG_HELP: Record<keyof DiagResult, string> = {
  webgl2: '3D 그래픽(WebGL2)을 쓸 수 없어요. 크롬 설정에서 하드웨어 가속을 켜거나 학교 관리자에게 문의하세요.',
  websocket: '게임 서버에 연결할 수 없어요. 학교 네트워크에서 서버 주소가 막혔는지 확인하세요.',
  indexedDb: '이 기기에서는 싱글 월드를 저장할 수 없어요. 멀티 월드는 서버에 저장돼요.',
  pointerLock: '마우스 잠금을 쓸 수 없어요. 드래그로 시점을 움직이는 방식으로 바뀌어요.',
};
