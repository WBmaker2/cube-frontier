import type { WorldCore } from './WorldCore';
import type { Env } from '../env';
import type { SqlPersist } from './persistence';
/** Installs gameplay systems (inventory, survival, mobs, chat) onto a world. Filled in by later tasks. */
export function installGameplay(_core: WorldCore, _ctx: { env: Env; persist: SqlPersist; worldId: string }) {}
