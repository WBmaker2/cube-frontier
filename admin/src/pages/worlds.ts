import { h, clear } from '../../../client/src/ui/dom';
import { adminApi, errText, fmtDate, daysAgo } from '../api';

export async function worlds(root: HTMLElement) {
  const q = h('input', { class: 'field inline', placeholder: '월드 이름·주인 검색' }) as HTMLInputElement;
  const sort = h('select', { class: 'field inline' }, ...[['lastActive', '최근 접속순'], ['name', '이름순'], ['online', '인원순'], ['created', '만든 순']].map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
  const msg = h('div', { class: 'msg' });
  const table = h('div');
  const load = async () => {
    const r = await adminApi(`/admin/worlds?q=${encodeURIComponent(q.value)}&sort=${sort.value}`);
    clear(table);
    if (r.error) { table.append(h('p', { class: 'err' }, errText(r.error))); return; }
    const act = async (id: string, op: string, label: string) => { const x = await adminApi(`/admin/worlds/${id}/${op}`, { body: {} }); msg.textContent = x.error ? errText(x.error) : x.inviteCode ? `새 초대 코드: ${x.inviteCode}` : `${label} 완료`; void load(); };
    table.append(h('table', {},
      h('tr', {}, ...['이름', '주인', '인원', '마지막 접속', '상태', ''].map((t) => h('th', {}, t))),
      ...r.worlds.map((w: any) => h('tr', { 'data-world': w.id },
        h('td', {}, w.name), h('td', {}, w.owner), h('td', {}, `${w.online} / 멤버 ${w.members}`),
        h('td', {}, `${fmtDate(w.lastActiveAt)} (${daysAgo(w.lastActiveAt)})`),
        h('td', {}, [w.locked ? '잠김' : '', w.archived ? `보관(${daysAgo(w.archivedAt)})` : '', w.candidate ? '정리 후보' : ''].filter(Boolean).join(' · ') || '정상'),
        h('td', { class: 'acts' },
          w.locked ? h('button', { onclick: () => act(w.id, 'unlock', '잠금 해제') }, '열기') : h('button', { onclick: () => act(w.id, 'lock', '잠금') }, '잠금'),
          w.archived ? h('button', { onclick: () => act(w.id, 'unarchive', '보관 해제') }, '보관 해제') : h('button', { onclick: () => act(w.id, 'archive', '보관') }, '보관'),
          h('button', { onclick: () => act(w.id, 'reset-invite', '초대 코드 재발급') }, '초대 코드'),
          h('button', { onclick: () => backup(w.id, w.name, msg) }, '백업'),
          h('button', { class: 'danger', onclick: () => del(w, msg, load) }, '삭제'))))));
  };
  root.append(h('div', { class: 'bar' }, q, sort, h('button', { onclick: load }, '검색'),
    h('button', { onclick: async () => { const x = await adminApi('/admin/worlds/archive-old', { body: {} }); msg.textContent = x.error ? errText(x.error) : `오래된 월드 ${x.archived}개를 보관했어요.`; void load(); } }, '오래된 월드 일괄 보관')), msg, table);
  sort.addEventListener('change', load);
  await load();
}

async function backup(id: string, name: string, msg: HTMLElement) {
  const data = await adminApi(`/admin/worlds/${id}/backup`);
  if (data.error) { msg.textContent = errText(data.error); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `${name.replace(/[^\w가-힣-]+/g, '_')}-${id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  msg.textContent = '백업 파일을 내려받았어요.';
}

function del(w: { id: string; name: string }, msg: HTMLElement, reload: () => void) {
  const input = h('input', { class: 'field', placeholder: w.name }) as HTMLInputElement;
  const box = h('div', { class: 'modal' }, h('div', { class: 'card' },
    h('h3', {}, '월드 삭제'),
    h('p', {}, '삭제하면 되돌릴 수 없어요. 먼저 백업을 받아 두는 것을 권해요. 확인하려면 월드 이름을 똑같이 입력하세요.'),
    h('p', { class: 'note' }, w.name), input,
    h('button', { class: 'danger', onclick: async () => { const r = await adminApi(`/admin/worlds/${w.id}`, { method: 'DELETE', body: { confirmName: input.value } }); msg.textContent = r.error ? errText(r.error) : `'${w.name}' 월드를 삭제했어요.`; box.remove(); reload(); } }, '삭제'),
    h('button', { onclick: () => box.remove() }, '취소')));
  document.body.append(box);
  input.focus();
}
