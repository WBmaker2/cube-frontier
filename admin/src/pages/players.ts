import { h, clear } from '../../../client/src/ui/dom';
import { adminApi, errText, fmtDate } from '../api';

export async function players(root: HTMLElement) {
  const q = h('input', { class: 'field inline', placeholder: '닉네임 또는 ID' }) as HTMLInputElement;
  const list = h('div'); const msg = h('div', { class: 'msg' });
  const load = async () => {
    const r = await adminApi(`/admin/players?q=${encodeURIComponent(q.value)}`);
    clear(list);
    if (r.error) { list.append(h('p', { class: 'err' }, errText(r.error))); return; }
    const act = async (id: string, action: string, extra: object = {}) => { const x = await adminApi('/admin/players', { body: { id, action, ...extra } }); msg.textContent = x.error ? errText(x.error) : '처리했어요.'; void load(); };
    list.append(h('table', {},
      h('tr', {}, ...['닉네임', '가입', '마지막 접속', '상태', ''].map((t) => h('th', {}, t))),
      ...r.players.map((p: any) => h('tr', {},
        h('td', {}, p.nickname), h('td', {}, fmtDate(p.createdAt)), h('td', {}, fmtDate(p.lastSeen)),
        h('td', {}, [p.banned ? '차단됨' : '', p.mutedUntil > Date.now() ? `채팅 금지 ~${fmtDate(p.mutedUntil)}` : ''].filter(Boolean).join(' · ') || '정상'),
        h('td', { class: 'acts' },
          h('button', { onclick: () => act(p.id, 'kick') }, '내보내기'),
          p.banned ? h('button', { onclick: () => act(p.id, 'unban') }, '차단 해제') : h('button', { class: 'danger', onclick: () => act(p.id, 'ban') }, '차단'),
          p.mutedUntil > Date.now() ? h('button', { onclick: () => act(p.id, 'unmute') }, '채팅 허용') : null,
          h('button', { onclick: () => { const n = prompt('새 닉네임', p.nickname); if (n) void act(p.id, 'rename', { nickname: n }); } }, '닉네임 변경'))))));
  };
  root.append(h('div', { class: 'bar' }, q, h('button', { onclick: load }, '검색')), msg, list);
  await load();
}
