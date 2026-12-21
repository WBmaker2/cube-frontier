import type { WorldCore } from './WorldCore';
import { installInventory } from './inventorySystem';
import { installSurvival } from './survivalSystem';
import { installMobs } from './mobSystem';
import { installChat } from './chatSystem';
import { installClassroom } from './classroomSystem';
import { installJournal } from './journalSystem';
import { installGoal } from './goalSystem';
import { installSigns } from './signSystem';
import { installGrowth } from './growthSystem';
import { DEFAULT_BANNED } from '../../../shared/src/chatFilter';

const SETTINGS_REFRESH_MS = 5 * 60_000;

/** What a world needs from outside itself: the lobby on the server, simple local answers in single player. */
export interface WorldServices {
  bannedWords(): Promise<string[]>;
  chatEnabled(): Promise<boolean>;
  resetInvite(worldId: string): Promise<string>;
  banFromWorld(worldId: string, key: string): Promise<void>;
}

/** Installs gameplay systems (inventory, survival, mobs, chat, classroom). No Cloudflare types here: the browser runs this too. */
export function installGameplay(core: WorldCore, ctx: { services: () => WorldServices; worldId: string }) {
  installInventory(core);
  installSurvival(core);
  installGrowth(core);
  const mobs = installMobs(core);
  const journal = installJournal(core, mobs);
  const goal = installGoal(core, { onDone: (p) => journal.unlock(p, 'together') });
  const lobby = ctx.services;
  let banned = DEFAULT_BANNED, enabled = true, fetchedAt = 0;
  const refresh = () => {
    if (Date.now() - fetchedAt < SETTINGS_REFRESH_MS) return;
    fetchedAt = Date.now();
    const l = lobby();
    void Promise.all([l.bannedWords(), l.chatEnabled()]).then(([b, e]) => { banned = b; enabled = e; }).catch(() => {});
  };
  refresh();
  core.addHooks({ onJoin: refresh });
  const room = installClassroom(core, { bannedWords: () => banned });
  const signs = installSigns(core, { bannedWords: () => banned });
  const chat = installChat(core, {
    worldId: ctx.worldId,
    bannedWords: () => banned,
    globalChatEnabled: () => enabled,
    resetInvite: () => lobby().resetInvite(ctx.worldId),
    banFromWorld: (key) => lobby().banFromWorld(ctx.worldId, key),
  });
  return { chat, room, journal, goal, signs };
}
