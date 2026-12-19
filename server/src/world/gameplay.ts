import type { WorldCore } from './WorldCore';
import type { Env } from '../env';
import type { SqlPersist } from './persistence';
import { installInventory } from './inventorySystem';
import { installSurvival } from './survivalSystem';
import { installMobs } from './mobSystem';
/** Installs gameplay systems (inventory, survival, mobs, chat) onto a world. */
export function installGameplay(core: WorldCore, _ctx: { env: Env; persist: SqlPersist; worldId: string }) {
  installInventory(core);
  installSurvival(core);
  installMobs(core);
}
