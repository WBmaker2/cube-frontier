import { h } from '../../../client/src/ui/dom';
import { CHANGELOG, REPO_URL, type ChangeEntry } from '../changelog';

/** Entries grouped by date, newest date first, keeping the file's order inside a day. Pure, for tests. */
export function byDate(list: ChangeEntry[]): [string, ChangeEntry[]][] {
  const m = new Map<string, ChangeEntry[]>();
  for (const e of list) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

const fmt = (d: string) => { const [y, mo, da] = d.split('-').map(Number); return `${y}년 ${mo}월 ${da}일`; };

/** 업데이트 내역: what changed, by date. Static data shipped with the admin page, so it needs no server call. */
export async function changelog(root: HTMLElement) {
  root.append(h('h2', {}, '업데이트 내역'), h('p', { class: 'note' }, '날짜별로 새로 생긴 것(추가), 좋아진 것(개선), 고친 것(고침), 운영 변경을 적어요. 시간은 한국 시간 기준이에요.'));
  for (const [date, entries] of byDate(CHANGELOG)) {
    root.append(h('section', { class: 'cl-day' }, h('h3', {}, fmt(date)),
      ...entries.map((e) => h('div', { class: 'cl-entry' },
        h('div', { class: 'cl-title' }, e.title, e.pr ? h('a', { href: `${REPO_URL}/pull/${e.pr}`, target: '_blank', rel: 'noopener' }, ` #${e.pr}`) : null),
        h('ul', {}, ...e.items.map(([kind, text]) => h('li', {}, h('span', { class: `cl-kind k-${kind}` }, kind), text)))))));
  }
}
