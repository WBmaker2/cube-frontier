import { h, clear } from './dom';
import { DEFAULT_KEYS, type Action, type InputMode } from '../player/input';
import type { Game } from '../game/game';
import { sfx } from '../audio';
import { loadRecoveryWords } from '../net/api';

export type ColorBlind = 'off' | 'deut' | 'prot' | 'trit';
export type Settings = {
  viewDist: number; renderScale: number; sensitivity: number; inputMode: InputMode;
  colorBlind: ColorBlind; shake: boolean; keys: Record<Action, string>;
  touchControls: 'auto' | 'on' | 'off'; volume: number;
  /** Corner text: nothing, position (handy in class), or position + frame rate. */
  info: InfoMode;
  /** Night monsters in new single-player survival worlds (the open world's own setting is changed in game). */
  monsters: boolean;
  /** Clouds and crumbs (off for slow computers). */
  effects: boolean;
};
export type InfoMode = 'off' | 'coords' | 'full';
export const DEFAULT_SETTINGS: Settings = {
  viewDist: 4, renderScale: 1, sensitivity: 0.0025, inputMode: 'mouse', colorBlind: 'off', shake: true, keys: { ...DEFAULT_KEYS }, touchControls: 'auto', volume: 0.6, info: 'coords', monsters: true, effects: true,
};
const KEY = 'cf-settings';
const MODES: InputMode[] = ['mouse', 'touchpad', 'drag'];
const CB: ColorBlind[] = ['off', 'deut', 'prot', 'trit'];

/** Colour-vision filters (applied to the game canvas with an SVG feColorMatrix). */
export const COLOR_FILTERS: Record<Exclude<ColorBlind, 'off'>, string> = {
  deut: '0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0',
  prot: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0',
  trit: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0',
};

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Reads settings; anything broken or out of range falls back to its default. */
export function loadSettings(): Settings {
  let raw: any = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}; } catch { raw = {}; }
  if (typeof raw !== 'object') raw = {};
  const d = DEFAULT_SETTINGS;
  const keys = { ...DEFAULT_KEYS };
  if (raw.keys && typeof raw.keys === 'object') for (const a of Object.keys(DEFAULT_KEYS) as Action[]) if (typeof raw.keys[a] === 'string') keys[a] = raw.keys[a];
  return {
    viewDist: Math.round(clamp(raw.viewDist, 2, 8, d.viewDist)),
    renderScale: clamp(raw.renderScale, 0.5, 1, d.renderScale),
    sensitivity: clamp(raw.sensitivity, 0.0005, 0.01, d.sensitivity),
    inputMode: MODES.includes(raw.inputMode) ? raw.inputMode : d.inputMode,
    colorBlind: CB.includes(raw.colorBlind) ? raw.colorBlind : d.colorBlind,
    shake: typeof raw.shake === 'boolean' ? raw.shake : d.shake,
    keys,
    touchControls: ['auto', 'on', 'off'].includes(raw.touchControls) ? raw.touchControls : d.touchControls,
    volume: clamp(raw.volume, 0, 1, d.volume),
    info: ['off', 'coords', 'full'].includes(raw.info) ? raw.info : d.info,
    monsters: typeof raw.monsters === 'boolean' ? raw.monsters : d.monsters,
    effects: typeof raw.effects === 'boolean' ? raw.effects : d.effects,
  };
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ } }

/** Binds `code` to `action`; any other action that used the same key is left unbound. */
export function rebindKey(keys: Record<Action, string>, action: Action, code: string): Record<Action, string> {
  const out = { ...keys };
  for (const a of Object.keys(out) as Action[]) if (a !== action && out[a] === code) out[a] = '';
  out[action] = code;
  return out;
}

/** Corner lines for the HUD. */
export function infoLines(mode: InfoMode, g: { fps: number; viewDist: number; pos: readonly number[]; online?: number }): string[] {
  if (mode === 'off') return [];
  const where = `위치 ${g.pos.map(Math.floor).join(', ')}`;
  const who = g.online != null ? `접속 ${g.online}명` : null;
  if (mode === 'coords') return [where, ...(who ? [who] : [])];
  return [`${Math.round(g.fps)} fps · 시야 ${g.viewDist}`, where, ...(who ? [who] : [])];
}

/** View distance in words; the number is chunks of 16 blocks. */
export function viewDistLabel(v: number) { return v <= 2 ? '아주 가까이' : v <= 3 ? '가까이' : v <= 5 ? '보통' : v <= 6 ? '멀리' : '아주 멀리'; }

export const TOUCH_HINT = '왼쪽을 끌어 이동(끝까지 밀면 달리기) · 오른쪽을 끌어 둘러보기 · 짧게 톡 놓기 · 꾹 누르면 부수기';

export function touchWanted(s: Settings) {
  return s.touchControls === 'on' || (s.touchControls === 'auto' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
}

/** Applies settings to a running game (keys, sensitivity, view distance, colour filter, volume). */
export function applySettings(game: Game, s: Settings) {
  game.input.keys = { ...s.keys };
  game.input.sensitivity = s.sensitivity;
  game.input.mode = s.inputMode;
  game.viewTarget = s.viewDist;
  game.world.manager.setViewDistance(s.viewDist);
  game.setRenderScale(s.renderScale);
  game.shakeEnabled = s.shake;
  game.setEffects(s.effects);
  game.infoMode = s.info;
  sfx.volume = s.volume;
  applyColorFilter(game.canvas, s.colorBlind);
}

export function applyColorFilter(el: HTMLElement, mode: ColorBlind) {
  if (mode === 'off') { el.style.filter = ''; return; }
  if (!document.getElementById('cf-cb-filters')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'cf-cb-filters'; svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    for (const [k, m] of Object.entries(COLOR_FILTERS)) {
      const f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = `cf-cb-${k}`;
      const cm = document.createElementNS('http://www.w3.org/2000/svg', 'feColorMatrix'); cm.setAttribute('type', 'matrix'); cm.setAttribute('values', m);
      f.append(cm); svg.append(f);
    }
    document.body.append(svg);
  }
  el.style.filter = `url(#cf-cb-${mode})`;
}

const ACTION_NAMES: Record<Action, string> = {
  forward: '앞으로', back: '뒤로', left: '왼쪽', right: '오른쪽', jump: '점프', sprint: '달리기', down: '내려가기(비행)', inventory: '가방·제작', chat: '채팅', fly: '비행(창작)', menu: '메뉴·닫기', journal: '탐험 기록', screenshot: '스크린샷', help: '도움말', map: '미니맵 크기',
};
export const keyLabel = (c: string) => (c ? c.replace(/^Key/, '').replace(/^Digit/, '').replace('Control', 'Ctrl').replace('Escape', 'Esc').replace('Left', ' 왼쪽').replace('Right', ' 오른쪽') : '(없음)');

export function showSettings(ui: HTMLElement, back: () => void, game?: Game) {
  let s = loadSettings();
  const save = () => { saveSettings(s); if (game) applySettings(game, s); };
  const row = (label: string, ctl: HTMLElement) => h('label', { class: 'setrow' }, h('span', {}, label), ctl);
  const range = (min: number, max: number, step: number, val: number, on: (v: number) => void, fmt: (v: number) => string) => {
    const out = h('b', {}, fmt(val));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val) }) as HTMLInputElement;
    r.addEventListener('input', () => { on(Number(r.value)); out.textContent = fmt(Number(r.value)); save(); });
    return h('span', { class: 'setctl' }, r, out);
  };
  const select = <T extends string>(opts: [T, string][], val: T, on: (v: T) => void) => {
    const el = h('select', { class: 'field inline' }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === val }, t))) as HTMLSelectElement;
    el.addEventListener('change', () => { on(el.value as T); save(); });
    return el;
  };
  const keyList = h('div', { class: 'keys' });
  const drawKeys = () => {
    clear(keyList);
    for (const a of Object.keys(ACTION_NAMES) as Action[]) {
      const b = h('button', { class: 'btn alt keybtn' }, keyLabel(s.keys[a]));
      b.addEventListener('click', () => {
        b.textContent = '키를 누르세요…';
        const grab = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); window.removeEventListener('keydown', grab, true); s = { ...s, keys: rebindKey(s.keys, a, e.code) }; save(); drawKeys(); };
        window.addEventListener('keydown', grab, true);
      });
      keyList.append(h('div', { class: 'setrow' }, h('span', {}, ACTION_NAMES[a]), b));
    }
  };
  drawKeys();
  /**
   * Night monsters: in a survival world you own, this changes that world now (and is remembered for new worlds);
   * elsewhere it is the choice for new single-player survival worlds.
   */
  const monsterRow = () => {
    const w = game?.backend.monsterSetting?.();
    const opts: ['1' | '0', string][] = [['1', '나와요'], ['0', '안 나와요']];
    if (w?.survival && !w.canChange) {
      const el = select(opts, w.on ? '1' : '0', () => {}); el.disabled = true;
      return h('div', {}, row('밤 몬스터', el), h('p', { class: 'note' }, '이 월드는 월드 주인이 정해요.'));
    }
    const val = w?.survival ? w.on : s.monsters;
    const el = select(opts, val ? '1' : '0', (v) => { s.monsters = v === '1'; if (w?.survival) game!.backend.setMonsters?.(v === '1'); });
    return h('div', {}, row('밤 몬스터', el), h('p', { class: 'note' }, w?.survival ? '이 월드에 바로 적용돼요. 새로 만드는 혼자 하기 월드도 이 설정을 따라요.' : '새로 만드는 생존 월드에 적용돼요. 들어가 있는 월드는 게임 안 설정에서 바꿔요.'));
  };
  clear(ui);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card settings-card', role: 'dialog', 'aria-label': '설정' },
    h('h2', { class: 'title' }, '설정'),
    row('시야 거리', range(2, 8, 1, s.viewDist, (v) => { s.viewDist = v; }, viewDistLabel)),
    row('화면 선명도', range(0.5, 1, 0.05, s.renderScale, (v) => { s.renderScale = v; }, (v) => `${Math.round(v * 100)}%`)),
    row('시점 감도', range(0.0005, 0.01, 0.0005, s.sensitivity, (v) => { s.sensitivity = v; }, (v) => `${Math.round(v * 10000)}`)),
    row('조작 방식', select<InputMode>([['mouse', '마우스'], ['touchpad', '터치패드'], ['drag', '끌어서 보기']], s.inputMode, (v) => { s.inputMode = v; })),
    row('화면 조이스틱', select<'auto' | 'on' | 'off'>([['auto', '터치 화면이면 켜기'], ['on', '항상 켜기'], ['off', '끄기']], s.touchControls, (v) => { s.touchControls = v; })),
    row('색 보정', select<ColorBlind>([['off', '끄기'], ['deut', '적록(녹색약)'], ['prot', '적록(적색약)'], ['trit', '청황']], s.colorBlind, (v) => { s.colorBlind = v; })),
    row('맞을 때 화면 흔들림', select<'1' | '0'>([['1', '켜기'], ['0', '끄기']], s.shake ? '1' : '0', (v) => { s.shake = v === '1'; })),
    row('구름·부스러기 효과', select<'1' | '0'>([['1', '켜기'], ['0', '끄기 (느린 컴퓨터)']], s.effects ? '1' : '0', (v) => { s.effects = v === '1'; })),
    row('화면 정보', select<InfoMode>([['coords', '위치만'], ['full', '위치와 fps'], ['off', '끄기']], s.info, (v) => { s.info = v; })),
    monsterRow(),
    row('효과음 크기', range(0, 1, 0.1, s.volume, (v) => { s.volume = v; }, (v) => `${Math.round(v * 100)}%`)),
    h('h3', {}, '키 설정'), keyList,
    recoveryRow(),
    h('button', { class: 'btn alt', onclick: () => { s = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } }; save(); showSettings(ui, back, game); } }, '기본값으로'),
    h('button', { class: 'btn', onclick: back }, '돌아가기'))));
}

/** Recovery words saved on this device at sign-up: show them again with a copy button. */
function recoveryRow(): HTMLElement | null {
  const words = loadRecoveryWords();
  if (!words) return null;
  const box = h('p', { class: 'recovery-words', hidden: true }, words.join(' · '));
  const copy = h('button', { class: 'btn alt small', hidden: true, onclick: () => { void navigator.clipboard?.writeText(words.join(' ')).then(() => { copy.textContent = '복사했어요'; }, () => { copy.textContent = '복사할 수 없어요. 직접 적어 주세요'; }); } }, '복사');
  const show = h('button', { class: 'btn alt small', onclick: () => { box.hidden = !box.hidden; copy.hidden = box.hidden; show.textContent = box.hidden ? '보기' : '숨기기'; } }, '보기');
  return h('div', {}, h('h3', {}, '계정 복구 단어'), h('div', { class: 'setrow' }, h('span', {}, '다른 기기에서 계정을 되찾을 때 써요'), show, copy), box);
}
