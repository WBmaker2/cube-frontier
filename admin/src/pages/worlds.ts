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
          h('button', { onclick: () => where(w) }, '위치'),
          h('button', { onclick: () => announce(w, msg) }, '공지'),
          h('button', { onclick: () => backup(w.id, w.name, msg) }, '백업'),
          h('button', { onclick: () => restore(w, msg) }, '복원'),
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

function modal(title: string, ...body: (Node | string)[]) {
  const box = h('div', { class: 'modal' });
  box.append(h('div', { class: 'card' }, h('h3', {}, title), ...body, h('button', { onclick: () => box.remove() }, '닫기')));
  document.body.append(box);
  return box;
}

/** Where everyone in the world is right now (block coordinates). */
async function where(w: { id: string; name: string }) {
  const r = await adminApi(`/admin/worlds/${w.id}/players`);
  if (r.error) { modal(`${w.name} 접속자 위치`, h('p', { class: 'err' }, errText(r.error))); return; }
  const list = (r.players ?? []) as { name: string; x: number; y: number; z: number; spectator: boolean }[];
  const goal = r.goal as { text: string; have: number; need: number } | null | undefined;
  modal(`${w.name} 접속자 위치`, h('p', {}, goal ? `학급 과제: ${goal.text} (${goal.have}/${goal.need})` : '학급 과제: 없음'), list.length
    ? h('table', {}, h('tr', {}, ...['이름', 'X', 'Y(높이)', 'Z', ''].map((t) => h('th', {}, t))),
      ...list.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, String(p.x)), h('td', {}, String(p.y)), h('td', {}, String(p.z)), h('td', {}, p.spectator ? '관전 중' : ''))))
    : h('p', {}, '지금 접속한 사람이 없어요.'));
}

/** A banner on everyone's screen in this world (up to 100 characters, banned words masked). */
function announce(w: { id: string; name: string }, msg: HTMLElement) {
  const input = h('input', { class: 'field', maxLength: 100, placeholder: '예: 10분 뒤에 끝나요' }) as HTMLInputElement;
  const box = modal(`${w.name}에 공지`, input, h('button', { onclick: async () => {
    const r = await adminApi(`/admin/worlds/${w.id}/announce`, { body: { text: input.value } });
    msg.textContent = r.error ? errText(r.error) : `'${w.name}'에 공지를 보냈어요.`;
    box.remove();
  } }, '보내기'));
  input.focus();
}

/** Upload a backup file of this same world: everyone is sent out and the world goes back to the file. */
function restore(w: { id: string; name: string }, msg: HTMLElement) {
  const file = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
  const status = h('p', { class: 'note' });
  const box = modal(`${w.name} 복원`,
    h('p', {}, '백업 파일로 월드를 되돌려요. 지금 접속한 사람은 모두 나가게 되고, 백업 뒤에 바뀐 블록과 가방은 사라져요. 같은 월드의 백업 파일만 쓸 수 있어요.'),
    file, status,
    h('button', { class: 'danger', onclick: async () => {
      const f = file.files?.[0];
      if (!f) { status.textContent = '백업 파일을 골라 주세요.'; return; }
      let backup: unknown;
      try { backup = JSON.parse(await f.text()); } catch { status.textContent = '백업 파일을 읽을 수 없어요.'; return; }
      status.textContent = '복원하는 중…';
      const r = await adminApi(`/admin/worlds/${w.id}/restore`, { body: { backup } });
      if (r.error) { status.textContent = errText(r.error); return; }
      msg.textContent = `'${w.name}' 월드를 백업으로 되돌렸어요.`;
      box.remove();
    } }, '복원하기'));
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
