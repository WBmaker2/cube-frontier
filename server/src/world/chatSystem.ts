import { C, S, MAX_CHAT } from '../../../shared/src/protocol';
import { filterChat } from '../../../shared/src/chatFilter';
import type { WorldCore, PlayerState } from './WorldCore';

export const CHAT_INTERVAL_MS = 3000;
export const CHAT_KEEP_MS = 7 * 24 * 3600_000;
export const CHAT_LINES = 50;
export type ChatLine = { at: number; from: string; key?: string; text: string };
export interface ChatDeps {
  worldId: string;
  bannedWords: () => string[];
  globalChatEnabled: () => boolean;
  resetInvite: () => Promise<string>;
  banFromWorld: (playerKey: string) => Promise<void>;
}

/** Drops chat lines older than 7 days from storage. Returns the time of the oldest kept line, or null when empty. */
export function purgeChatLog(persist: { meta(k: string): string | null; setMeta(k: string, v: string): void }, now: number): number | null {
  let log: ChatLine[] = [];
  try { log = JSON.parse(persist.meta('chatLog') ?? '[]'); } catch { log = []; }
  const kept = log.filter((l) => l.at > now - CHAT_KEEP_MS);
  if (kept.length !== log.length) persist.setMeta('chatLog', JSON.stringify(kept));
  return kept[0]?.at ?? null;
}

export function allowChat(lastAt: number, now: number): boolean { return now - lastAt >= CHAT_INTERVAL_MS; }

/** World chat (design §7.2): 1 message / 3 s, no links, banned-word masking, last 50 lines kept 7 days for reports; owner commands. */
export function installChat(core: WorldCore, deps: ChatDeps) {
  let log: ChatLine[] = [];
  try { log = JSON.parse(core.persist.meta('chatLog') ?? '[]'); } catch { log = []; }
  let dirty = false;
  const save = () => { core.persist.setMeta('chatLog', JSON.stringify(log)); dirty = false; };
  const tell = (p: PlayerState, text: string) => core.send(p, { t: S.Chat, from: '', text, system: true });
  const announce = (text: string) => core.broadcast({ t: S.Chat, from: '', text, system: true });
  const byName = (name: string) => [...core.players.entries()].find(([, q]) => q.nickname === name || q.key === name);
  const purge = () => { const cut = core.now - CHAT_KEEP_MS; const n = log.length; log = log.filter((l) => l.at > cut); if (log.length !== n) save(); };

  function owner(p: PlayerState, cmd: string, arg: string) {
    if (!p.isOwner) return tell(p, '월드 주인만 쓸 수 있는 명령이에요.');
    const on = arg === 'on' || arg === '켜기';
    switch (cmd) {
      case 'pvp': core.pvp = on; core.persist.setMeta('pvp', on ? '1' : '0'); return announce(on ? '월드 주인이 PvP를 켰어요.' : '월드 주인이 PvP를 껐어요.');
      case 'monsters': core.monsters = on; core.persist.setMeta('monsters', on ? '1' : '0'); return announce(on ? '월드 주인이 밤 몬스터를 켰어요.' : '월드 주인이 밤 몬스터를 껐어요. 이제 나타나지 않아요.');
      case 'chat': core.persist.setMeta('chatOff', on ? '0' : '1'); return announce(on ? '채팅이 켜졌어요.' : '월드 주인이 채팅을 껐어요.');
      case 'kick': case 'ban': {
        const t = byName(arg);
        if (!t || t[1] === p) return tell(p, `'${arg}' 님을 찾을 수 없어요.`);
        const [cid, q] = t;
        if (cmd === 'ban') { void deps.banFromWorld(q.key).catch(() => {}); core.kick(cid, 'BANNED'); return announce(`${q.nickname} 님이 이 월드에서 차단됐어요.`); }
        core.kick(cid, 'KICKED'); return announce(`${q.nickname} 님이 내보내졌어요.`);
      }
      case 'invite': void deps.resetInvite().then((code) => tell(p, `새 초대 코드: ${code} (예전 코드는 더 이상 쓸 수 없어요)`)).catch(() => tell(p, '초대 코드를 바꾸지 못했어요.')); return;
      default: return tell(p, '모르는 명령이에요.');
    }
  }

  core.addHooks({
    onFlush: () => { if (dirty) save(); },
    onMessage: (p, m) => {
      if (m.t === C.Owner) { owner(p, m.cmd, m.arg.trim()); return true; }
      if (m.t !== C.Chat) return false;
      const text = m.text.trim().slice(0, MAX_CHAT);
      if (!text) return true;
      if (!deps.globalChatEnabled() || core.persist.meta('chatOff') === '1') { tell(p, '지금은 채팅이 꺼져 있어요.'); return true; }
      if (p.mutedUntil > core.now) { tell(p, '관리자가 잠시 채팅을 막았어요.'); return true; }
      if (!allowChat(p.lastChatAt, core.now)) { tell(p, '채팅은 3초에 한 번 보낼 수 있어요.'); return true; }
      const f = filterChat(text, deps.bannedWords());
      if (f.blocked) { tell(p, '링크는 보낼 수 없어요.'); return true; }
      p.lastChatAt = core.now;
      log.push({ at: core.now, from: p.nickname, key: p.key, text });
      if (log.length > CHAT_LINES) log = log.slice(-CHAT_LINES);
      dirty = true; // written with the 30 s flush
      core.broadcast({ t: S.Chat, from: p.nickname, text: f.text, system: false });
      return true;
    },
  });

  return {
    purge,
    lines: () => log.slice(),
    oldest: () => log[0]?.at ?? null,
    /** Context for a report about the player in this world slot: their key/name and the last 50 lines (original text). */
    reportContext(slot: number) {
      const t = [...core.players.values()].find((q) => q.slot === slot);
      if (!t) return null;
      return { targetKey: t.key, targetName: t.nickname, lines: log.slice(-CHAT_LINES).map(({ at, from, text }) => ({ at, from, text })) };
    },
  };
}
