import type { WorldCore } from './WorldCore';
import type { Env } from '../env';
import type { SqlPersist } from './persistence';
import { installInventory } from './inventorySystem';
import { installSurvival } from './survivalSystem';
import { installMobs } from './mobSystem';
import { installChat } from './chatSystem';
import { installClassroom } from './classroomSystem';
import { installJournal } from './journalSystem';
import { installGoal } from './goalSystem';
import { DEFAULT_BANNED } from '../../../shared/src/chatFilter';

const SETTINGS_REFRESH_MS = 5 * 60_000;

/** Installs gameplay systems (inventory, survival, mobs, chat) onto a world. */
export function installGameplay(core: WorldCore, ctx: { env: Env; persist: SqlPersist; worldId: string; countCall?: () => void }) {
  installInventory(core);
  installSurvival(core);
  const mobs = installMobs(core);
  const journal = installJournal(core, mobs);
  const goal = installGoal(core, { onDone: (p) => journal.unlock(p, 'together') });
  const lobby = () => { ctx.countCall?.(); return lobbyStub(); };
  const lobbyStub = () => ctx.env.LOBBY.get(ctx.env.LOBBY.idFromName('lobby')) as unknown as {
    bannedWords(): Promise<string[]>; chatEnabled(): Promise<boolean>; resetInvite(w: string): Promise<string>; banFromWorld(w: string, k: string): Promise<void>;
  };
  let banned = DEFAULT_BANNED, enabled = true, fetchedAt = 0;
  const refresh = () => {
    if (Date.now() - fetchedAt < SETTINGS_REFRESH_MS) return;
    fetchedAt = Date.now();
    const l = lobby(); ctx.countCall?.();
    void Promise.all([l.bannedWords(), l.chatEnabled()]).then(([b, e]) => { banned = b; enabled = e; }).catch(() => {});
  };
  refresh();
  core.addHooks({ onJoin: refresh });
  const room = installClassroom(core, { bannedWords: () => banned });
  const chat = installChat(core, {
    worldId: ctx.worldId,
    bannedWords: () => banned,
    globalChatEnabled: () => enabled,
    resetInvite: () => lobby().resetInvite(ctx.worldId),
    banFromWorld: (key) => lobby().banFromWorld(ctx.worldId, key),
  });
  return { chat, room, journal, goal };
}
