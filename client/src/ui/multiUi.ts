import type { Game } from '../game/game';
import type { MultiBackend } from '../game/multiBackend';
import type { Hud } from './hud';
import { InventoryPanel } from './inventoryPanel';
import { h } from './dom';
import { sfx } from '../audio';
import { installIngameUi } from './ingame';
import { infoLines } from './settings';
import { ChatBox, parseChatInput, CHAT_HELP } from './chat';
import { api, errorText } from '../net/api';
import { stationsNear } from '@shared/recipes';
import { journalTitle, nextJournal } from '@shared/journal';
import { SIGN_MAX } from '@shared/protocol';
import { ClassroomUi } from './classroomUi';

/** In-game multiplayer UI: hotbar, stats, status, inventory + crafting (E). Chat is added in a later task. */
export function installMultiUi(ui: HTMLElement, game: Game, b: MultiBackend, hud: Hud, _leave: () => void, ctx: { worldId: string; token: string; local?: boolean } = { worldId: '', token: '' }) {
  const chat = new ChatBox(ui, (raw) => {
    const c = parseChatInput(raw);
    if (c.kind === 'chat') b.chat(c.text);
    else if (c.kind === 'owner') b.owner(c.cmd, c.arg);
    else if (c.kind === 'help') chat.add('', CHAT_HELP, true);
    else if (c.kind === 'report') {
      if (ctx.local) { chat.add('', '혼자 하는 월드에는 신고할 사람이 없어요.', true); return; }
      const id = b.remotes.idByName(c.name);
      if (id == null) { chat.add('', `'${c.name}' 님을 찾을 수 없어요.`, true); return; }
      void api('/api/reports', { token: ctx.token, body: { worldId: ctx.worldId, targetPlayerId: id, reason: c.reason } })
        .then((r) => chat.add('', r.error ? `신고하지 못했어요: ${errorText(r.error)}` : '신고가 관리자에게 전달됐어요. 고마워요.', true));
    }
  }, (open) => { game.input.enabled = !open; if (open) document.exitPointerLock?.(); });
  b.listeners.chat = (from, text, system) => chat.add(from, text, system);
  const near = () => {
    const [x, y, z] = game.player.body.pos;
    return stationsNear((bx, by, bz) => game.world.store.get(bx, by, bz), Math.floor(x), Math.floor(y), Math.floor(z));
  };
  const panel = new InventoryPanel(ui, {
    icon: (item) => hud.icon(item),
    onMove: (f, t) => b.moveSlot(f, t),
    onCraft: (id) => { b.craft(id); sfx.play('craft'); },
    onClose: () => toggle(false),
  });
  const toggle = (open = !panel.open) => {
    if (open === panel.open) return;
    sfx.play('open', 0.7);
    if (open) { panel.update(b.inventory, near()); panel.show(); game.input.enabled = false; document.exitPointerLock?.(); }
    else { panel.hide(); game.input.enabled = true; }
  };
  const refresh = () => { hud.setHotbar(b.inventory.slice(0, 8), b.selected); panel.update(b.inventory, near()); };
  b.listeners.inv = refresh;
  let deathEl: HTMLElement | null = null;
  let lastHp = b.stats.hp;
  b.listeners.stats = () => {
    if (b.stats.hp < lastHp) { sfx.play('hurt'); game.shake(); }
    lastHp = b.stats.hp;
    hud.setStats(b.stats.hp, b.stats.stamina, b.stats.air);
    if (b.stats.hp <= 0 && !b.creative && !deathEl) {
      game.input.enabled = false; document.exitPointerLock?.();
      deathEl = h('div', { class: 'screen death' }, h('div', { class: 'card' },
        h('h2', { class: 'title' }, '쓰러졌어요'),
        h('p', {}, '가진 물건의 절반이 그 자리의 영혼 상자에 남았어요. 10분 안에 찾아가면 되찾을 수 있어요.'),
        h('button', { class: 'btn', onclick: () => { b.respawn(); deathEl?.remove(); deathEl = null; game.input.enabled = true; } }, '다시 일어나기')));
      ui.append(deathEl);
    }
  };
  b.listeners.status = (s) => { if (s) hud.toast(s, 4000); };
  // writing on a sign: a small card with one line; Enter saves, Esc or 닫기 keeps the old words
  let signCard: HTMLElement | null = null;
  const closeSign = () => { signCard?.remove(); signCard = null; game.input.enabled = true; };
  b.listeners.signEdit = (x, y, z, text) => {
    if (signCard) return;
    game.input.enabled = false; document.exitPointerLock?.();
    const input = h('input', { class: 'field', maxLength: SIGN_MAX, value: text, placeholder: '표지판에 쓸 말 (40자까지)', 'aria-label': '표지판 글', enterKeyHint: 'done' }) as HTMLInputElement;
    const f = h('form', { class: 'form' }, input, h('button', { class: 'btn', type: 'submit' }, '쓰기')) as HTMLFormElement;
    f.addEventListener('submit', (e) => { e.preventDefault(); b.writeSign(x, y, z, input.value); closeSign(); });
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeSign(); });
    signCard = h('div', { class: 'screen pause' }, h('div', { class: 'card', role: 'dialog', 'aria-label': '표지판' },
      h('h2', { class: 'title' }, '표지판'), f, h('button', { class: 'btn alt', onclick: closeSign }, '닫기')));
    ui.append(signCard);
    input.focus();
  };
  const room = new ClassroomUi(ui, (open) => { game.input.enabled = !open; if (open) document.exitPointerLock?.(); });
  let goalDone = b.goal.need > 0 && b.goal.have >= b.goal.need;
  b.listeners.goal = () => {
    room.setGoal(b.goal);
    const done = b.goal.need > 0 && b.goal.have >= b.goal.need;
    if (done && !goalDone) sfx.play('fanfare'); // the class finished its goal together
    goalDone = done;
  };
  b.listeners.notice = (text) => { room.notice(text); sfx.play('craft'); };
  b.listeners.mode = () => { room.setPaused(b.paused); hud.setPlayVisible(!b.spectator); };
  b.listeners.journal = (fresh) => {
    room.setJournal(b.journal);
    if (!fresh.length) return;
    sfx.play('chime');
    const next = nextJournal(b.journal);
    hud.toast(`탐험 기록: ${fresh.map(journalTitle).join(', ')}${next ? ` · 다음: ${next.hint}` : ' · 모두 찾았어요!'}`, 5000);
  };
  b.actionHook = (a) => {
    if (chat.open) return;
    if (room.journalOpen) { if (a === 'journal' || a === 'menu') room.toggleJournal(false); return; }
    if (a === 'journal' && !panel.open) room.toggleJournal(true);
    else if (a === 'inventory') toggle();
    else if (a === 'chat' && !panel.open) chat.openInput();
    else if (a === 'menu' && panel.open) toggle(false);
  };
  hud.setBarsWanted(!b.creative);
  installIngameUi(ui, game, { leave: _leave, hud, touchButtons: ['inventory', 'chat', 'journal'], canFly: () => b.creative && !b.spectator, creative: b.creative });
  refresh();
  game.onFrame = () => hud.setInfo(infoLines(game.infoMode, { fps: game.fps, viewDist: game.world.manager.viewDist, pos: game.player.body.pos, online: ctx.local ? undefined : b.remotes.names().length + 1 }));
}
