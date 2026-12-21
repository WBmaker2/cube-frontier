import { h } from '../../../client/src/ui/dom';
import { adminApi, errText, fmtDate } from '../api';
import { BANNED_WORDS_MAX, DEFAULT_BANNED } from '../../../shared/src/chatFilter';

export async function settings(root: HTMLElement) {
  const s = await adminApi('/admin/settings');
  if (s.error) return root.append(h('p', { class: 'err' }, errText(s.error)));
  const num = (k: string, label: string) => { const i = h('input', { class: 'field inline', type: 'number', min: '1', value: String(s[k] ?? '') }) as HTMLInputElement; return { k, el: h('label', { class: 'row' }, h('span', {}, label), i), get: () => Number(i.value) }; };
  const chk = (k: string, label: string) => { const i = h('input', { type: 'checkbox', checked: !!s[k] }) as HTMLInputElement; return { k, el: h('label', { class: 'row' }, i, h('span', {}, label)), get: () => i.checked }; };
  const plan = h('select', { class: 'field inline' }, h('option', { value: 'free', selected: s.plan !== 'paid' }, '무료 플랜'), h('option', { value: 'paid', selected: s.plan === 'paid' }, '유료 플랜($5)')) as HTMLSelectElement;
  const words = h('textarea', { class: 'field', rows: 12, value: (s.bannedWords ?? []).join('\n') }) as HTMLTextAreaElement;
  const wordList = () => words.value.split('\n').map((x) => x.trim()).filter(Boolean);
  const wordCount = h('span', {});
  const countWords = () => { wordCount.textContent = ` ${wordList().length}개 (최대 ${BANNED_WORDS_MAX}개)`; };
  words.addEventListener('input', countWords); countWords();
  // puts back any default word that is missing (e.g. removed by mistake); saved only with 저장
  const addDefaults = () => { const have = new Set(wordList()); const missing = DEFAULT_BANNED.filter((w) => !have.has(w)); if (missing.length) words.value = [...wordList(), ...missing].join('\n'); countWords(); msg.textContent = missing.length ? `기본 금칙어 ${missing.length}개를 넣었어요. 저장을 눌러 주세요.` : '기본 금칙어가 모두 들어 있어요.'; };
  const fields = [
    num('maxPerPlayer', '학생당 월드 개수'), num('maxWorlds', '전체 월드 개수'), chk('chatEnabled', '전체 채팅 켜기'), chk('maintenance', '점검 모드 (새 접속 막기)'),
    num('dailyFree', '무료 플랜 하루 요청 한도'), num('monthlyPaid', '유료 플랜 월 요청 한도'), num('warnPct', '경고 %'), num('blockPct', '새 접속 차단 %'),
    num('candidateDays', '정리 후보 기준(일)'), num('archiveDays', '자동 보관 기준(일)'),
  ];
  const msg = h('div', { class: 'msg' });
  const save = async () => {
    const body: Record<string, unknown> = { plan: plan.value, bannedWords: wordList() };
    for (const f of fields) body[f.k] = f.get();
    const r = await adminApi('/admin/settings', { method: 'PUT', body });
    msg.textContent = r.error ? errText(r.error) : '저장했어요.';
  };
  const audit = h('div');
  root.append(h('div', { class: 'settings' }, h('label', { class: 'row' }, h('span', {}, '요금제'), plan), ...fields.map((f) => f.el),
    h('label', {}, '금칙어 (한 줄에 하나)', wordCount), words, h('button', { onclick: addDefaults }, '빠진 기본 금칙어 넣기'), h('button', { onclick: save }, '저장'), msg),
    h('h3', {}, '감사 기록'), audit);
  const a = await adminApi('/admin/audit');
  if (!a.error) audit.append(h('div', { class: 'lines' }, ...a.entries.slice(0, 100).map((e: any) => h('div', {}, `${fmtDate(e.at)} · ${e.action} · ${e.target ?? ''} · ${e.ip ?? ''}`))));
}
