import { C, S } from '../../../shared/src/protocol';
import { filterChat } from '../../../shared/src/chatFilter';
import type { WorldCore, PlayerState } from './WorldCore';

export const NOTICE_MAX = 100;

export interface ClassroomDeps { bannedWords: () => string[] }

/**
 * Classroom tools for the world owner (a teacher): spectate, pause/resume, announcements, player positions.
 * Owner commands arrive as C.Owner; anything not listed here falls through to the chat system's commands.
 */
export function installClassroom(core: WorldCore, deps: ClassroomDeps) {
  const tell = (p: PlayerState, text: string) => core.send(p, { t: S.Chat, from: '', text, system: true });
  const announce = (text: string) => core.broadcast({ t: S.Chat, from: '', text, system: true });

  /** Sends a banner to everyone. Returns false when the text is empty or holds a link. */
  function notice(raw: string): boolean {
    const text = [...raw.trim()].slice(0, NOTICE_MAX).join('');
    if (!text) return false;
    const f = filterChat(text, deps.bannedWords());
    if (f.blocked) return false;
    core.broadcast({ t: S.Notice, text: f.text });
    return true;
  }

  function positions() {
    return [...core.players.values()].map((p) => ({ name: p.nickname, x: Math.floor(p.pos[0]), y: Math.floor(p.pos[1]), z: Math.floor(p.pos[2]), spectator: p.spectator }));
  }

  const COMMANDS = new Set(['spectate', 'pause', 'resume', 'notice', 'where', 'spawn']);

  core.addHooks({
    onMessage: (p, m) => {
      if (m.t !== C.Owner || !COMMANDS.has(m.cmd)) return false;
      if (!p.isOwner) { tell(p, '월드 주인만 쓸 수 있는 명령이에요.'); return true; }
      const arg = m.arg.trim();
      switch (m.cmd) {
        case 'spectate':
          core.setSpectator(p, !p.spectator);
          tell(p, p.spectator ? '관전 중이에요. 다른 사람에게 보이지 않아요. /관전 을 다시 쓰면 돌아와요.' : '관전을 끝냈어요.');
          break;
        case 'pause':
          if (!core.paused) { core.setPaused(true); announce('선생님이 잠시 멈췄어요.'); }
          break;
        case 'resume':
          if (core.paused) { core.setPaused(false); announce('다시 움직일 수 있어요.'); }
          break;
        case 'notice':
          if (!notice(arg)) tell(p, '공지 내용이 비었거나 링크가 있어서 보내지 못했어요.');
          break;
        case 'spawn': {
          // where new players and respawns begin: the owner's feet, so a lesson starts in one place
          const at: [number, number, number] = [Math.floor(p.pos[0]) + 0.5, Math.floor(p.pos[1]), Math.floor(p.pos[2]) + 0.5];
          core.spawn = at;
          core.persist.setMeta('spawn', JSON.stringify(at));
          tell(p, `시작 지점을 여기로 바꿨어요 (${at.map(Math.floor).join(', ')}). 새로 들어오거나 다시 일어나는 사람은 여기서 시작해요.`);
          break;
        }
        case 'where': {
          const list = positions().filter((q) => q.name !== p.nickname);
          tell(p, list.length ? '접속자 위치: ' + list.map((q) => `${q.name} (${q.x}, ${q.y}, ${q.z})`).join(', ') : '지금 다른 접속자가 없어요.');
          break;
        }
      }
      return true;
    },
  });

  return { notice, positions };
}
