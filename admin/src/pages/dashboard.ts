import { h } from '../../../client/src/ui/dom';
import { adminApi, errText, fmtDate } from '../api';

export async function dashboard(root: HTMLElement) {
  const d = await adminApi('/admin/dashboard');
  if (d.error) return root.append(h('p', { class: 'err' }, errText(d.error)));
  const u = d.usage;
  const pct = u.plan === 'free' ? u.todayPct : u.monthPct;
  const card = (label: string, value: string, note = '', cls = '') => h('div', { class: 'stat ' + cls }, h('div', { class: 'num', 'data-stat': label }, value), h('div', { class: 'lbl' }, label), note ? h('div', { class: 'note' }, note) : null);
  const parts: (Node | null)[] = [
    h('div', { class: 'stats' },
      card('지금 접속', `${d.online}명`),
      card('열린 월드', `${d.openWorlds}개`, `전체 ${d.totalWorlds}개 · 보관 ${d.archived}개`),
      card(u.plan === 'free' ? '오늘 사용량' : '이번 달 사용량', `${pct}%`, `${(u.plan === 'free' ? u.today : u.month).toLocaleString()} / ${(u.plan === 'free' ? u.dailyLimit : u.monthlyLimit).toLocaleString()} 요청`, u.status),
      card('열린 신고', `${d.openReports}건`),
      card('플레이어', `${d.players}명`)),
    u.status !== 'ok' ? h('p', { class: 'banner ' + u.status }, u.status === 'block' ? '사용량이 한도의 90%를 넘어 새 접속을 막고 있어요.' : '사용량이 한도의 80%를 넘었어요.') : null,
    d.maintenance ? h('p', { class: 'banner warn' }, '점검 모드: 새 접속이 막혀 있어요.') : null,
    h('h3', {}, `정리 후보 (오래 접속하지 않은 월드) ${d.cleanupCandidates.length}개`),
    d.cleanupCandidates.length ? h('ul', {}, ...d.cleanupCandidates.map((w: any) => h('li', {}, `${w.name} · 마지막 접속 ${fmtDate(w.lastActiveAt)}`))) : h('p', { class: 'note' }, '없어요.'),
  ];
  root.append(...parts.filter((x): x is Node => !!x));
}
