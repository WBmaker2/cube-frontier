import { h, clear } from '../../../client/src/ui/dom';
import { adminApi, errText, fmtDate } from '../api';

export async function reports(root: HTMLElement) {
  const status = h('select', { class: 'field inline' }, h('option', { value: 'open' }, '열린 신고'), h('option', { value: '' }, '전체')) as HTMLSelectElement;
  const list = h('div'); const msg = h('div', { class: 'msg' });
  const load = async () => {
    const r = await adminApi(`/admin/reports?status=${status.value}`);
    clear(list);
    if (r.error) { list.append(h('p', { class: 'err' }, errText(r.error))); return; }
    if (!r.reports.length) list.append(h('p', { class: 'note' }, '신고가 없어요.'));
    const act = async (id: number, action: string, minutes?: number) => { const x = await adminApi(`/admin/reports/${id}`, { body: { action, minutes } }); msg.textContent = x.error ? errText(x.error) : '처리했어요.'; void load(); };
    for (const rep of r.reports) {
      const mins = h('select', { class: 'field inline' }, ...[[30, '30분'], [180, '3시간'], [1440, '1일'], [10080, '7일']].map(([v, t]) => h('option', { value: String(v) }, String(t)))) as HTMLSelectElement;
      list.append(h('div', { class: 'report', 'data-report': String(rep.id) },
        h('div', { class: 'rhead' }, `#${rep.id} · ${fmtDate(rep.createdAt)} · 월드 '${rep.worldName}' · ${rep.reporterName} → ${rep.targetName} · ${rep.status === 'open' ? '열림' : rep.status === 'done' ? '처리됨' : '기각'}`),
        rep.reason ? h('div', {}, `사유: ${rep.reason}`) : null,
        h('details', {}, h('summary', {}, `채팅 ${rep.lines.length}줄 보기`), h('div', { class: 'lines' }, ...rep.lines.map((l: any) => h('div', {}, `[${fmtDate(l.at)}] ${l.from}: ${l.text}`)))),
        rep.status === 'open' ? h('div', { class: 'acts' },
          h('button', { onclick: () => act(rep.id, 'warn') }, '경고'),
          mins, h('button', { onclick: () => act(rep.id, 'mute', Number(mins.value)) }, '채팅 금지'),
          h('button', { class: 'danger', onclick: () => act(rep.id, 'ban') }, '차단'),
          h('button', { onclick: () => act(rep.id, 'dismiss') }, '기각')) : null));
    }
  };
  status.addEventListener('change', load);
  root.append(h('div', { class: 'bar' }, status), msg, list);
  await load();
}
