import { h, clear } from '../../client/src/ui/dom';
import { adminApi, adminToken, errText, setLoggedOutHandler } from './api';
import { dashboard } from './pages/dashboard';
import { worlds } from './pages/worlds';
import { reports } from './pages/reports';
import { players } from './pages/players';
import { settings } from './pages/settings';
import { changelog } from './pages/changelog';
import './admin.css';

const PAGES: [string, string, (root: HTMLElement) => Promise<unknown>][] = [
  ['dashboard', '대시보드', dashboard], ['worlds', '월드 관리', worlds], ['reports', '신고함', reports], ['players', '플레이어', players], ['settings', '설정', settings], ['changelog', '업데이트 내역', changelog],
];
const app = document.getElementById('app')!;
setLoggedOutHandler(() => login());

function login() {
  clear(app);
  const pw = h('input', { class: 'field', type: 'password', placeholder: '관리자 비밀번호', autocomplete: 'current-password' }) as HTMLInputElement;
  const err = h('div', { class: 'err' });
  const go = async () => {
    const r = await adminApi<{ token: string }>('/admin/login', { body: { password: pw.value } });
    pw.value = '';
    if (r.error) { err.textContent = errText(r.error); return; }
    adminToken.set(r.token); show('dashboard');
  };
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); });
  app.append(h('div', { class: 'login card' }, h('h1', {}, '큐브 프런티어 관리자'), pw, err, h('button', { onclick: go }, '로그인')));
  pw.focus();
}

function show(page: string) {
  clear(app);
  const main = h('main');
  const nav = h('nav', {}, ...PAGES.map(([id, label]) => h('button', { class: id === page ? 'on' : '', 'data-page': id, onclick: () => show(id) }, label)),
    h('button', { class: 'out', onclick: async () => { await adminApi('/admin/logout', { body: {} }); adminToken.set(null); login(); } }, '로그아웃'));
  app.append(nav, main);
  const p = PAGES.find(([id]) => id === page)!;
  void p[2](main);
}

if (adminToken.get()) show('dashboard'); else login();
