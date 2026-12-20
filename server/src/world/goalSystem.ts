import { BLOCKS, Block, placeItem } from '../../../shared/src/blocks';
import { C, S } from '../../../shared/src/protocol';
import type { WorldCore, PlayerState } from './WorldCore';

export const GOAL_MAX = 9999;
const SEND_MS = 1000;
/** How close (blocks) counts as arriving for a gather goal. */
export const GATHER_RADIUS = 4;
/**
 * place: put down `block` `need` times; break: dig `block` up; gather: everyone online when it was set
 * (but the owner) comes to `at`. A goal saved before kinds existed has no kind and is a place goal.
 */
export type Goal = { kind?: 'place' | 'break' | 'gather'; block: number; need: number; have: number; at?: [number, number, number]; arrived?: string[] };

/** Finds a block by its Korean name (spaces ignored). */
export function blockByName(name: string): Block | null {
  const want = name.replace(/\s+/g, '');
  for (const [id, def] of Object.entries(BLOCKS)) if (def && def.name.replace(/\s+/g, '') === want && Number(id) !== Block.Air) return Number(id) as Block;
  return null;
}
export function goalText(g: Goal) {
  if (g.kind === 'gather') return `(${g.at!.join(', ')})에 모이기`;
  return `${BLOCKS[g.block as Block]?.name ?? '?'} ${g.need}개 ${g.kind === 'break' ? '캐기' : '놓기'}`;
}
export const GOAL_USAGE = '쓰는 법: /과제 유리 30 (놓기) · /과제 캐기 회암 20 · /과제 모이기 (내 자리로) · /과제 끝';

/**
 * Class goal (학급 공동 과제), set by the owner. Kept in world meta 'goal' (written when the goal changes and with
 * the 30 s flush), sent as S.Goal at most once a second.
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

  function progress() {
    if (!goal) return;
    goal.have = Math.min(goal.need, goal.have + 1); dirty = true;
    if (goal.have < goal.need) { pending = true; if (core.now - lastSent >= SEND_MS) sendAll(); return; }
    core.broadcast({ ...msg() });
    core.broadcast({ t: S.Chat, from: '', text: `학급 과제를 해냈어요! ${goalText(goal)} 완료`, system: true });
    for (const q of core.players.values()) deps.onDone(q);
    goal = null; save(); pending = false; lastSent = core.now;
  }

  function parse(p: PlayerState, arg: string): Goal | string {
    const parts = arg.split(/\s+/).filter(Boolean);
    if (parts[0] === '모이기' || parts[0] === 'gather') {
      const others = [...core.players.values()].filter((q) => q !== p && !q.spectator).length;
      if (!others) return '지금 다른 접속자가 없어서 모이기 과제를 낼 수 없어요.';
      return { kind: 'gather', block: 0, need: others, have: 0, at: p.pos.map(Math.floor) as [number, number, number], arrived: [] };
    }
    const kind = parts[0] === '캐기' || parts[0] === 'break' ? 'break' : 'place';
    if (kind === 'break' || parts[0] === '놓기' || parts[0] === 'place') parts.shift();
    const need = Number(parts.pop());
    const block = blockByName(parts.join(' '));
    if (block == null || block === Block.Water || block === Block.SoulChest || !Number.isInteger(need) || need < 1 || need > GOAL_MAX) return GOAL_USAGE;
    if (kind === 'break' && BLOCKS[block].hardness === Infinity) return '부술 수 없는 블록이에요. 다른 블록을 골라 주세요.';
    return { kind, block, need, have: 0 };
  }

  core.addHooks({
    onJoin: (p) => { if (goal) core.send(p, msg()); },
    onFlush: () => { if (dirty) save(); },
    onPlaced: (_p, block) => { if (goal && (goal.kind ?? 'place') === 'place' && placeItem(block) === goal.block) progress(); },
    onBlockBroken: (_p, _x, _y, _z, block) => { if (goal?.kind === 'break' && block === goal.block) progress(); },
    onMoved: (p) => {
      if (goal?.kind !== 'gather' || p.isOwner || p.spectator || goal.arrived!.includes(p.key)) return;
      const [x, y, z] = goal.at!;
      if (Math.hypot(p.pos[0] - x - 0.5, p.pos[1] - y, p.pos[2] - z - 0.5) > GATHER_RADIUS) return;
      goal.arrived!.push(p.key);
      tell(p, '도착했어요!');
      progress();
    },
    onTick: () => { if (pending && core.now - lastSent >= SEND_MS) sendAll(); },
    onMessage: (p, m) => {
      if (m.t !== C.Owner || m.cmd !== 'goal') return false;
      if (!p.isOwner) { tell(p, '월드 주인만 쓸 수 있는 명령이에요.'); return true; }
      const arg = m.arg.trim();
      if (arg === '끝' || arg === 'end') { set(null); tell(p, '학급 과제를 끝냈어요.'); return true; }
      const g = parse(p, arg);
      if (typeof g === 'string') { tell(p, g); return true; }
      set(g);
      core.broadcast({ t: S.Chat, from: '', text: `새 학급 과제: ${goalText(goal!)}`, system: true });
      return true;
    },
  });

  return { current: () => (goal ? { ...goal } : null) };
}
