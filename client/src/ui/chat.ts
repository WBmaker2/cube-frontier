import { h } from './dom';

export type ChatInput =
  | { kind: 'none' } | { kind: 'help' }
  | { kind: 'chat'; text: string }
  | { kind: 'owner'; cmd: OwnerCmd; arg: string }
  | { kind: 'report'; name: string; reason: string };

export type OwnerCmd = 'pvp' | 'monsters' | 'chat' | 'kick' | 'ban' | 'invite' | 'spectate' | 'pause' | 'resume' | 'where' | 'notice' | 'goal' | 'spawn';
const NO_ARG = new Set<string>(['invite', 'spectate', 'pause', 'resume', 'where', 'spawn']);
const ONOFF: Record<string, string> = { 켜기: 'on', on: 'on', 끄기: 'off', off: 'off' };
const CMDS: Record<string, OwnerCmd | 'report'> = {
  pvp: 'pvp', 몬스터: 'monsters', monsters: 'monsters', 채팅: 'chat', chat: 'chat', 내보내기: 'kick', kick: 'kick', 차단: 'ban', ban: 'ban', 초대코드: 'invite', invite: 'invite', 신고: 'report', report: 'report',
  관전: 'spectate', 멈춤: 'pause', 재개: 'resume', 위치: 'where', 공지: 'notice', 과제: 'goal', 시작점: 'spawn',
};
export const CHAT_HELP = '명령: /신고 이름 사유 · 월드 주인: /pvp 켜기|끄기, /몬스터 켜기|끄기, /채팅 켜기|끄기, /내보내기 이름, /차단 이름, /초대코드, /관전, /멈춤, /재개, /공지 내용, /위치, /시작점, /과제 블록이름 개수, /과제 캐기 블록이름 개수, /과제 모이기, /과제 끝 · J: 탐험 기록 · P: 스크린샷';

export function parseChatInput(raw: string): ChatInput {
  const s = raw.trim();
  if (!s) return { kind: 'none' };
  if (!s.startsWith('/')) return { kind: 'chat', text: [...s].slice(0, 200).join('') };
  const [head, ...rest] = s.slice(1).split(/\s+/);
  const cmd = CMDS[head.toLowerCase()];
  if (!cmd) return { kind: 'help' };
  if (cmd === 'report') { const [name, ...why] = rest; return name ? { kind: 'report', name, reason: why.join(' ') } : { kind: 'help' }; }
  if (cmd === 'pvp' || cmd === 'chat' || cmd === 'monsters') { const v = ONOFF[rest[0]?.toLowerCase() ?? '']; return v ? { kind: 'owner', cmd, arg: v } : { kind: 'help' }; }
  if (NO_ARG.has(cmd)) return { kind: 'owner', cmd, arg: '' };
  return rest[0] ? { kind: 'owner', cmd, arg: rest.join(' ') } : { kind: 'help' };
}

const VISIBLE = 8;

/** Chat lines (bottom right) + an input opened with Enter. Text is always set with textContent. */
export class ChatBox {
  readonly el = h('div', { class: 'chat' });
  private list = h('div', { class: 'chatlist' });
  private input = h('input', { class: 'chatin field', maxLength: 200, placeholder: '메시지 (Enter로 보내기, /도움)', enterKeyHint: 'send', autocomplete: 'off', style: { display: 'none' } }) as HTMLInputElement;
  constructor(parent: HTMLElement, private onSubmit: (text: string) => void, private onOpenChange: (open: boolean) => void = () => {}) {
    this.el.append(this.list, this.input);
    parent.append(this.el);
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = this.input.value; this.input.value = ''; this.close(); if (v.trim()) this.onSubmit(v); }
      else if (e.key === 'Escape') this.close();
    });
    // tapping away (or the phone keyboard's hide key) closes the box so the game gets its input back
    this.input.addEventListener('blur', () => { if (this.open) this.close(); });
  }
  get open() { return this.input.style.display !== 'none'; }
  openInput() { this.input.style.display = ''; this.input.focus(); this.onOpenChange(true); }
  close() { this.input.style.display = 'none'; this.input.blur(); this.onOpenChange(false); }
  add(from: string, text: string, system: boolean) {
    const line = h('div', { class: 'chatline' + (system ? ' sys' : '') });
    if (!system) line.append(h('span', { class: 'from' }), document.createTextNode(text));
    else line.textContent = text;
    const b = line.querySelector('span.from'); if (b) b.textContent = `${from}: `;
    this.list.append(line);
    while (this.list.children.length > VISIBLE) this.list.firstChild!.remove();
  }
}
