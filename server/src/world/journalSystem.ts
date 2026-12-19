import { Block } from '../../../shared/src/blocks';
import { S } from '../../../shared/src/protocol';
import { ITEMS } from '../../../shared/src/items';
import { Mob } from '../../../shared/src/mobs';
import { recipeById } from '../../../shared/src/recipes';
import { timeOfDay } from '../../../shared/src/survival';
import { JOURNAL_IDS, BUILDER_COUNT, DEEP_Y, FRIEND_RANGE, journalTitle } from '../../../shared/src/journal';
import type { MobSystem } from './mobs';
import type { WorldCore, PlayerState } from './WorldCore';

const CHECK_MS = 1000;

/** Explorer journal (탐험 기록): watches play through hooks and unlocks each entry once per player. */
export function installJournal(core: WorldCore, mobs?: Pick<MobSystem, 'near'>) {
  const send = (p: PlayerState, fresh: string[]) => core.send(p, { t: S.Journal, ids: p.journal, fresh });
  const sawNight = new WeakSet<PlayerState>();
  let acc = 0, last = core.now;

  function unlock(p: PlayerState, id: string) {
    if (!JOURNAL_IDS.has(id) || p.journal.includes(id) || p.spectator) return;
    p.journal = [...p.journal, id];
    send(p, [id]);
    core.send(p, { t: S.Chat, from: '', text: `탐험 기록: ${journalTitle(id)}`, system: true });
  }

  core.addHooks({
    onJoin: (p) => send(p, []),
    onBlockBroken: (p, _x, _y, _z, b) => {
      unlock(p, 'first_break');
      if (b === Block.Glowstone) unlock(p, 'crystal_cave');
    },
    onPlaced: (p) => { p.placed++; if (p.placed >= BUILDER_COUNT) unlock(p, 'builder'); },
    onMoved: (p) => { if (p.pos[1] < DEEP_Y) unlock(p, 'deep'); },
    onCrafted: (p, id) => {
      const r = recipeById(id); if (!r) return;
      if (ITEMS[r.out.item]?.tool) unlock(p, 'first_tool');
      if (r.station === 'smelter') unlock(p, 'fire_hands');
      if (r.out.item === Block.CrystalAltar) unlock(p, 'altar_light');
    },
    onTick: () => {
      acc += core.now - last; last = core.now;
      if (acc < CHECK_MS) return;
      acc = 0;
      const phase = timeOfDay(core.now, core.epoch).phase;
      for (const p of core.players.values()) {
        if (p.dead || p.spectator) continue;
        if (phase === 'night') sawNight.add(p);
        else if (sawNight.has(p)) { sawNight.delete(p); unlock(p, 'night_owl'); }
        if (mobs && !p.journal.includes('friend') && mobs.near(p.pos, FRIEND_RANGE, Mob.FluffSheep).length) unlock(p, 'friend');
      }
    },
  });

  return { unlock };
}
