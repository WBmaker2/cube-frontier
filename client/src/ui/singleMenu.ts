import { h, clear } from './dom';
import { navEnter } from './nav';
import type { LocalDb, LocalWorldRecord } from '../save/localDb';
import { listWorlds, createWorld, deleteWorld, exportWorld, importWorld, MAX_NAME } from '../local/localWorlds';
import { playLocal } from '../game/playLocal';
import { loadSettings } from './settings';
import { DIAG_HELP } from './diagnostics';

const MODE_NAME = { survival: '생존', creative: '창작' } as const;
const when = (t: number) => {
  if (!t) return '아직 안 해 봄';
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function card(ui: HTMLElement, back: () => void, title: string, ...kids: (Node | string | null)[]) {
  clear(ui);
  navEnter(back);
  ui.append(h('div', { class: 'screen' }, h('div', { class: 'card', role: 'dialog', 'aria-label': title }, h('h2', { class: 'title' }, title), ...kids)));
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Single-player worlds: continue, make, delete, save to a file and bring one back from a file. */
export async function showSingleMenu(ui: HTMLElement, db: LocalDb | null, back: () => void) {
  const again = () => void showSingleMenu(ui, db, back);
  const play = (rec: LocalWorldRecord) => void playLocal(db, rec, again);
  if (!db) {
    // no storage (guest / managed Chromebook): play a world that is not saved
    card(ui, back, '혼자 하기',
      h('p', { class: 'note warn' }, DIAG_HELP.indexedDb),
      h('button', { class: 'btn', onclick: () => showNew(ui, null, back, play) }, '저장 없이 시작하기'),
      h('button', { class: 'btn alt', onclick: back }, '돌아가기'));
    return;
  }
  const worlds = await listWorlds(db);
  const err = h('div', { class: 'err', role: 'alert' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true }) as HTMLInputElement;
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; if (!f) return;
    const rec = await importWorld(db, await f.text()).catch(() => null);
    if (!rec) { err.textContent = '월드 파일이 아니에요. 큐브 프런티어에서 내보낸 .json 파일을 골라 주세요.'; return; }
    again();
  });
  const rows = worlds.map((w) => {
    const del = h('button', { class: 'btn alt small', 'aria-label': `${w.name} 지우기` }, '지우기');
    // two steps instead of a browser dialog: the first click asks, the second deletes
    del.addEventListener('click', async () => {
      if (del.dataset.armed) { await deleteWorld(db, w.id); again(); return; }
      del.dataset.armed = '1'; del.textContent = '정말 지울까요?'; del.classList.add('danger');
    });
    return h('div', { class: 'world-row' },
      h('div', { class: 'grow' },
        h('div', { class: 'world-name' }, w.name),
        h('div', { class: 'note tight' }, `${MODE_NAME[w.mode]}${w.template === 'flat' ? ' · 평평한 땅' : ''} · ${when(w.lastPlayed)}`)),
      h('button', { class: 'btn small', onclick: () => play(w) }, '하기'),
      h('button', { class: 'btn alt small', 'aria-label': `${w.name} 파일로 내보내기`, onclick: () => download(`${w.name}.cube.json`, exportWorld(w)) }, '내보내기'),
      del);
  });
  card(ui, back, '혼자 하기',
    worlds.length ? h('div', { class: 'world-list' }, ...rows) : h('p', { class: 'note' }, '아직 월드가 없어요. 새 월드를 만들어 보세요.'),
    err,
    h('button', { class: 'btn', onclick: () => showNew(ui, db, back, play) }, '새 월드 만들기'),
    h('button', { class: 'btn alt', onclick: () => file.click() }, '파일에서 가져오기'), file,
    h('button', { class: 'btn alt', onclick: back }, '돌아가기'));
}

function showNew(ui: HTMLElement, db: LocalDb | null, back: () => void, play: (r: LocalWorldRecord) => void) {
  const name = h('input', { class: 'field', maxLength: MAX_NAME, placeholder: '예: 나의 섬', 'aria-label': '월드 이름' }) as HTMLInputElement;
  const mode = h('select', { class: 'field', 'aria-label': '게임 방식' }, h('option', { value: 'survival' }, '생존 (재료를 모아 만들기, 생물이 나와요)'), h('option', { value: 'creative' }, '창작 (블록 무한, 비행)')) as HTMLSelectElement;
  const template = h('select', { class: 'field', 'aria-label': '땅 모양' }, h('option', { value: 'natural' }, '땅 모양: 자연 그대로'), h('option', { value: 'flat' }, '땅 모양: 평평한 땅')) as HTMLSelectElement;
  const go = h('button', { class: 'btn', type: 'submit' }, '만들고 시작하기');
  const f = h('form', { class: 'form' }, name, mode, template, go) as HTMLFormElement;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true;
    const o = { name: name.value, mode: mode.value as LocalWorldRecord['mode'], template: template.value as LocalWorldRecord['template'], monsters: loadSettings().monsters };
    if (db) { play(await createWorld(db, o)); return; }
    // unsaved world: same record shape, never written
    const mem = { saveWorld: async () => {} } as unknown as LocalDb;
    play(await createWorld(mem, o));
  });
  card(ui, back, '새 월드', f, h('button', { class: 'btn alt', onclick: () => void showSingleMenu(ui, db, back) }, '돌아가기'));
  name.focus();
}
