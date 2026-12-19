import { BLOCKS, Block } from '../../../shared/src/blocks';
import { C, S } from '../../../shared/src/protocol';
import type { WorldCore, PlayerState } from './WorldCore';

export const GOAL_MAX = 9999;
const SEND_MS = 1000;
export type Goal = { block: number; need: number; have: number };

/** Finds a block by its Korean name (spaces ignored). */
export function blockByName(name: string): Block | null {
  const want = name.replace(/\s+/g, '');
  for (const [id, def] of Object.entries(BLOCKS)) if (def && def.name.replace(/\s+/g, '') === want && Number(id) !== Block.Air) return Number(id) as Block;
  return null;
}
const goalText = (g: Goal) => `${BLOCKS[g.block as Block]?.name ?? '?'} ${g.need}개 놓기`;

/**
 * Class goal (학급 공동 과제): the owner names a block and a count; every placement of that block by anyone counts.
 * Kept in world meta 'goal' (written on change of goal and with the 30 s flush), sent as S.Goal at most once a second.
 */
export function installGoal(core: WorldCore, deps: { onDone: (p: PlayerState) => void }) {
  let goal: Goal | null = null;
  try { const raw = core.persist.meta('goal'); goal = raw ? JSON.parse(raw) : null; } catch { goal = null; }
  let dirty = false, pending = false, lastSent = -Infinity;
  const tell = (p: PlayerState, text: string) => core.send(p, { t: S.Chat, from: '', text, system: true });
  const msg = () => (goal ? { t: S.Goal as const, text: goalText(goal), have: goal.have, need: goal.need } : { t: S.Goal as const, text: '', have: 0, need: 0 });
  const save = () => { core.persist.setMeta('goal', goal ? JSON.stringify(goal) : ''); dirty = false; };
  const sendAll = () => { core.broadcast(msg()); lastSent = core.now; pending = false; };

  function set(g: Goal | null) { goal = g; save(); sendAll(); }

  core.addHooks({
    onJoin: (p) => { if (goal) core.send(p, msg()); },
    onFlush: () => { if (dirty) save(); },
    onPlaced: (_p, block) => {
      if (!goal || block !== goal.block) return;
      goal.have = Math.min(goal.need, goal.have + 1); dirty = true;
      if (goal.have < goal.need) { pending = true; if (core.now - lastSent >= SEND_MS) sendAll(); return; }
      core.broadcast({ ...msg() });
      core.broadcast({ t: S.Chat, from: '', text: `학급 과제를 해냈어요! ${goalText(goal)} 완료`, system: true });
      for (const q of core.players.values()) deps.onDone(q);
      goal = null; save(); pending = false; lastSent = core.now;
    },
    onTick: () => { if (pending && core.now - lastSent >= SEND_MS) sendAll(); },
    onMessage: (p, m) => {
      if (m.t !== C.Owner || m.cmd !== 'goal') return false;
      if (!p.isOwner) { tell(p, '월드 주인만 쓸 수 있는 명령이에요.'); return true; }
      const arg = m.arg.trim();
      if (arg === '끝' || arg === 'end') { set(null); tell(p, '학급 과제를 끝냈어요.'); return true; }
      const parts = arg.split(/\s+/);
      const need = Number(parts.pop());
      const block = blockByName(parts.join(' '));
      if (block == null || block === Block.Water || block === Block.SoulChest || !Number.isInteger(need) || need < 1 || need > GOAL_MAX) {
        tell(p, `쓰는 법: /과제 블록이름 개수 (예: /과제 유리 30), 끝내기: /과제 끝`);
        return true;
      }
      set({ block, need, have: 0 });
      core.broadcast({ t: S.Chat, from: '', text: `새 학급 과제: ${goalText(goal!)}`, system: true });
      return true;
    },
  });

  return { current: () => (goal ? { ...goal } : null) };
}
