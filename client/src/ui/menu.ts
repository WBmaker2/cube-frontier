import { h, clear } from './dom';
import { api, loadAccount, saveAccount, saveRecoveryWords, errorText, type Account } from '../net/api';
import { navEnter } from './nav';

type WorldRow = { worldId: string; name: string; online: number; mine: boolean; inviteCode?: string; archived: boolean; locked: boolean };
interface Opts { atlasBase: string; back: () => void }

function screen(ui: HTMLElement, o: Opts, title: string, ...kids: (Node | string | null)[]) {
  clear(ui);
  navEnter(o.back);
  const card = h('div', { class: 'card', role: 'dialog', 'aria-label': title }, h('h2', { class: 'title' }, title), ...kids);
  ui.append(h('div', { class: 'screen' }, card));
  return card;
}

/**
 * A form whose submit button is disabled while its request runs (no double worlds from a double click)
 * and which also submits with Enter.
 */
function form(label: string, fields: HTMLElement[], err: HTMLElement, run: () => Promise<void>) {
  const go = h('button', { class: 'btn', type: 'submit' }, label);
  const f = h('form', { class: 'form' }, ...fields, err, go) as HTMLFormElement;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true; err.textContent = '';
    try { await run(); } finally { go.disabled = false; }
  });
  return f;
}

export function showMultiMenu(ui: HTMLElement, o: Opts) {
  const acc = loadAccount();
  if (!acc) return showSignup(ui, o);
  return showWorlds(ui, o, acc);
}

function showSignup(ui: HTMLElement, o: Opts) {
  const nick = h('input', { class: 'field', maxLength: 12, placeholder: '예: 바위토끼', autocomplete: 'off', 'aria-label': '닉네임' });
  const err = h('div', { class: 'err', role: 'alert' });
  screen(ui, o, '함께 하기',
    h('p', { class: 'note' }, '친구들에게 보일 닉네임을 정해 주세요. 진짜 이름은 쓰지 마세요.'),
    form('시작하기', [nick], err, async () => {
      const r = await api<{ token: string; recoveryWords: string[]; nickname: string; warning?: string }>('/api/players', { body: { nickname: nick.value } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      saveAccount({ token: r.token, nickname: r.nickname });
      saveRecoveryWords(r.recoveryWords);
      showRecoveryWords(ui, o, r.recoveryWords, r.warning === 'REALNAME_LIKE');
    }),
    h('button', { class: 'btn alt', onclick: () => showRecover(ui, o) }, '복구 단어로 계정 되찾기'),
    h('button', { class: 'btn alt', onclick: o.back }, '돌아가기'));
  nick.focus();
}

function showRecoveryWords(ui: HTMLElement, o: Opts, words: string[], realNameWarn: boolean) {
  const copy = h('button', { class: 'btn alt', onclick: () => {
    void navigator.clipboard?.writeText(words.join(' ')).then(() => { copy.textContent = '복사했어요'; }, () => { copy.textContent = '복사할 수 없어요. 직접 적어 주세요'; });
  } }, '복사하기');
  screen(ui, o, '복구 단어',
    h('p', {}, '기기를 바꾸거나 기록이 지워지면 이 네 단어로 계정을 되찾을 수 있어요. 꼭 적어 두세요. 설정에서 다시 볼 수도 있어요.'),
    h('p', { class: 'recovery-words big' }, words.join(' · ')),
    realNameWarn ? h('p', { class: 'note bad' }, '진짜 이름처럼 보여요. 다른 친구들이 볼 수 있으니 별명을 쓰는 게 좋아요.') : null,
    copy,
    h('button', { class: 'btn', onclick: () => showMultiMenu(ui, o) }, '적어 뒀어요'));
}

function showRecover(ui: HTMLElement, o: Opts) {
  const inputs = [0, 1, 2, 3].map((i) => h('input', { class: 'field', placeholder: `${i + 1}번째 단어`, autocomplete: 'off', 'aria-label': `${i + 1}번째 단어` }));
  const err = h('div', { class: 'err', role: 'alert' });
  screen(ui, o, '계정 되찾기',
    form('되찾기', [h('div', { class: 'word-grid' }, ...inputs)], err, async () => {
      const words = inputs.map((i) => i.value.trim());
      const r = await api<{ token: string; nickname: string }>('/api/recover', { body: { words } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      saveAccount({ token: r.token, nickname: r.nickname });
      saveRecoveryWords(words);
      showMultiMenu(ui, o);
    }),
    h('button', { class: 'btn alt', onclick: () => showSignup(ui, o) }, '돌아가기'));
  inputs[0].focus();
}

const enter = (ui: HTMLElement, o: Opts, worldId: string, acc: Account) =>
  import('../game/startMulti').then((m) => m.startMulti(worldId, acc, () => showMultiMenu(ui, o)));

async function showWorlds(ui: HTMLElement, o: Opts, acc: Account) {
  const list = h('div', { class: 'world-list', 'aria-live': 'polite' }, h('p', { class: 'note' }, '월드 목록을 불러오는 중…'));
  const err = h('div', { class: 'err', role: 'alert' });
  screen(ui, o, '함께 하기',
    h('p', { class: 'note' }, `${acc.nickname} 님으로 접속했어요.`),
    list, err,
    h('button', { class: 'btn', onclick: () => showCreate(ui, o, acc) }, '새 월드 만들기'),
    h('button', { class: 'btn alt', onclick: () => showJoin(ui, o, acc) }, '초대 코드로 들어가기'),
    h('button', { class: 'btn alt', onclick: o.back }, '돌아가기'));
  const r = await api<{ worlds: WorldRow[] }>('/api/worlds', { token: acc.token });
  clear(list);
  if (r.error) { err.textContent = errorText(r.error); if (r.error === 'BAD_TOKEN') { saveAccount(null); } return; }
  if (!r.worlds.length) list.append(h('p', { class: 'note' }, '아직 월드가 없어요. 새로 만들거나 친구에게 초대 코드를 받아 보세요.'));
  for (const w of r.worlds) {
    const go = h('button', { class: 'btn small', disabled: w.archived || w.locked, onclick: () => { go.disabled = true; void enter(ui, o, w.worldId, acc); } }, '들어가기');
    list.append(h('div', { class: 'world-row' },
      h('div', { class: 'grow' },
        h('div', { class: 'world-name' }, w.name),
        h('div', { class: 'note tight' }, `${w.online}/15명`, w.mine && w.inviteCode ? ` · 초대 코드 ${w.inviteCode}` : '', w.archived ? ' · 보관됨' : '', w.locked ? ' · 잠김' : '')),
      go));
  }
}

function showCreate(ui: HTMLElement, o: Opts, acc: Account) {
  const name = h('input', { class: 'field', maxLength: 24, placeholder: '예: 우리 반 마을', 'aria-label': '월드 이름' });
  const mode = h('select', { class: 'field', 'aria-label': '게임 방식' }, h('option', { value: 'survival' }, '생존 (재료를 모아 만들기)'), h('option', { value: 'creative' }, '창작 (블록 무한, 비행)')) as HTMLSelectElement;
  const template = h('select', { class: 'field', 'aria-label': '땅 모양' }, h('option', { value: 'natural' }, '땅 모양: 자연 그대로'), h('option', { value: 'flat' }, '땅 모양: 평평한 땅 (수업용)')) as HTMLSelectElement;
  const err = h('div', { class: 'err', role: 'alert' });
  screen(ui, o, '새 월드',
    form('만들기', [name, mode, template], err, async () => {
      const r = await api<{ worldId: string; inviteCode: string }>('/api/worlds', { token: acc.token, body: { name: name.value, mode: mode.value, template: template.value } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      void showWorlds(ui, o, acc);
    }),
    h('button', { class: 'btn alt', onclick: () => showWorlds(ui, o, acc) }, '돌아가기'));
  name.focus();
}

function showJoin(ui: HTMLElement, o: Opts, acc: Account) {
  const code = h('input', { class: 'field code', maxLength: 6, placeholder: '6자리 초대 코드', autocomplete: 'off', 'aria-label': '초대 코드' });
  const err = h('div', { class: 'err', role: 'alert' });
  screen(ui, o, '초대 코드',
    form('들어가기', [code], err, async () => {
      const r = await api<{ worldId: string }>('/api/worlds/join', { token: acc.token, body: { inviteCode: code.value } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      await enter(ui, o, r.worldId, acc); // straight in: no second "들어가기" on the list
    }),
    h('button', { class: 'btn alt', onclick: () => showWorlds(ui, o, acc) }, '돌아가기'));
  code.focus();
}
