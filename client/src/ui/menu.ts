import { h, clear } from './dom';
import { api, loadAccount, saveAccount, errorText, type Account } from '../net/api';

type WorldRow = { worldId: string; name: string; online: number; mine: boolean; inviteCode?: string; archived: boolean; locked: boolean };
interface Opts { atlasBase: string; back: () => void }

function screen(ui: HTMLElement, ...kids: (Node | string | null)[]) {
  clear(ui);
  const card = h('div', { class: 'card' }, ...kids);
  ui.append(h('div', { class: 'screen' }, card));
  return card;
}

export function showMultiMenu(ui: HTMLElement, o: Opts) {
  const acc = loadAccount();
  if (!acc) return showSignup(ui, o);
  return showWorlds(ui, o, acc);
}

function showSignup(ui: HTMLElement, o: Opts) {
  const nick = h('input', { class: 'field', maxLength: 12, placeholder: '예: 바위토끼', autocomplete: 'off' });
  const err = h('div', { class: 'err' });
  const go = h('button', { class: 'btn', onclick: async () => {
    go.disabled = true; err.textContent = '';
    const r = await api<{ token: string; recoveryWords: string[]; nickname: string; warning?: string }>('/api/players', { body: { nickname: nick.value } });
    go.disabled = false;
    if (r.error) { err.textContent = errorText(r.error); return; }
    saveAccount({ token: r.token, nickname: r.nickname });
    showRecoveryWords(ui, o, r.recoveryWords, r.warning === 'REALNAME_LIKE');
  } }, '시작하기');
  screen(ui,
    h('h2', { class: 'title' }, '함께 하기'),
    h('p', { class: 'note' }, '친구들에게 보일 닉네임을 정해 주세요. 진짜 이름은 쓰지 마세요.'),
    nick, err, go,
    h('button', { class: 'btn alt', onclick: () => showRecover(ui, o) }, '복구 단어로 계정 되찾기'),
    h('button', { class: 'btn alt', onclick: o.back }, '돌아가기'));
  nick.focus();
}

function showRecoveryWords(ui: HTMLElement, o: Opts, words: string[], realNameWarn: boolean) {
  screen(ui,
    h('h2', { class: 'title' }, '복구 단어'),
    h('p', {}, '기기를 바꾸거나 기록이 지워지면 이 네 단어로 계정을 되찾을 수 있어요. 꼭 적어 두세요.'),
    h('p', { style: { fontSize: '24px', fontWeight: '800', color: 'var(--amber)', textAlign: 'center' } }, words.join(' · ')),
    realNameWarn ? h('p', { class: 'note bad' }, '진짜 이름처럼 보여요. 다른 친구들이 볼 수 있으니 별명을 쓰는 게 좋아요.') : null,
    h('button', { class: 'btn', onclick: () => showMultiMenu(ui, o) }, '적어 뒀어요'));
}

function showRecover(ui: HTMLElement, o: Opts) {
  const inputs = [0, 1, 2, 3].map((i) => h('input', { class: 'field', placeholder: `${i + 1}번째 단어`, style: { display: 'inline-block', width: '48%', marginRight: i % 2 ? '0' : '4%' } }));
  const err = h('div', { class: 'err' });
  screen(ui, h('h2', { class: 'title' }, '계정 되찾기'), ...inputs, err,
    h('button', { class: 'btn', onclick: async () => {
      const r = await api<{ token: string; nickname: string }>('/api/recover', { body: { words: inputs.map((i) => i.value.trim()) } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      saveAccount({ token: r.token, nickname: r.nickname });
      showMultiMenu(ui, o);
    } }, '되찾기'),
    h('button', { class: 'btn alt', onclick: () => showSignup(ui, o) }, '돌아가기'));
}

async function showWorlds(ui: HTMLElement, o: Opts, acc: Account) {
  const list = h('div', {}, h('p', { class: 'note' }, '월드 목록을 불러오는 중…'));
  const err = h('div', { class: 'err' });
  screen(ui,
    h('h2', { class: 'title' }, '함께 하기'),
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
    list.append(h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', margin: '8px 0', padding: '10px 12px', borderRadius: '12px', background: 'rgba(0,0,0,.2)' } },
      h('div', { style: { flex: '1' } },
        h('div', { style: { fontWeight: '700' } }, w.name),
        h('div', { class: 'note', style: { margin: '2px 0 0' } }, `${w.online}/15명`, w.mine && w.inviteCode ? ` · 초대 코드 ${w.inviteCode}` : '', w.archived ? ' · 보관됨' : '', w.locked ? ' · 잠김' : '')),
      h('button', { class: 'btn', style: { width: 'auto', margin: '0' }, disabled: w.archived || w.locked, onclick: () => import('../game/startMulti').then((m) => m.startMulti(w.worldId, acc, () => showMultiMenu(ui, o))) }, '들어가기')));
  }
}

function showCreate(ui: HTMLElement, o: Opts, acc: Account) {
  const name = h('input', { class: 'field', maxLength: 24, placeholder: '예: 우리 반 마을' });
  const mode = h('select', { class: 'field' }, h('option', { value: 'survival' }, '생존 (재료를 모아 만들기)'), h('option', { value: 'creative' }, '창작 (블록 무한, 비행)'));
  const err = h('div', { class: 'err' });
  screen(ui, h('h2', { class: 'title' }, '새 월드'), name, mode, err,
    h('button', { class: 'btn', onclick: async () => {
      const r = await api<{ worldId: string; inviteCode: string }>('/api/worlds', { token: acc.token, body: { name: name.value, mode: (mode as HTMLSelectElement).value } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      showWorlds(ui, o, acc);
    } }, '만들기'),
    h('button', { class: 'btn alt', onclick: () => showWorlds(ui, o, acc) }, '돌아가기'));
}

function showJoin(ui: HTMLElement, o: Opts, acc: Account) {
  const code = h('input', { class: 'field', maxLength: 6, placeholder: '6자리 초대 코드', style: { textTransform: 'uppercase', letterSpacing: '.2em' } });
  const err = h('div', { class: 'err' });
  screen(ui, h('h2', { class: 'title' }, '초대 코드'), code, err,
    h('button', { class: 'btn', onclick: async () => {
      const r = await api<{ worldId: string }>('/api/worlds/join', { token: acc.token, body: { inviteCode: code.value } });
      if (r.error) { err.textContent = errorText(r.error); return; }
      showWorlds(ui, o, acc);
    } }, '들어가기'),
    h('button', { class: 'btn alt', onclick: () => showWorlds(ui, o, acc) }, '돌아가기'));
}
