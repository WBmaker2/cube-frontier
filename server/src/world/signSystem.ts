import { Block } from '../../../shared/src/blocks';
import { C, S, SIGN_MAX, type SignInfo } from '../../../shared/src/protocol';
import { filterChat } from '../../../shared/src/chatFilter';
import type { WorldCore, PlayerState } from './WorldCore';

/** A world keeps at most this many signs with words (older ones keep theirs; new words are refused). */
export const MAX_SIGNS = 300;
const REACH = 8;
const EDIT_MS = 1000;

/**
 * Words on sign blocks. Kept in world meta 'signs' ({"x,y,z": text}), written when they change and with the 30 s
 * flush. Banned words are masked and links refused, like chat. Breaking the block removes the words.
 */
export function installSigns(core: WorldCore, deps: { bannedWords: () => string[] }) {
  const signs = new Map<string, string>();
  try { for (const [k, v] of Object.entries(JSON.parse(core.persist.meta('signs') || '{}'))) if (typeof v === 'string') signs.set(k, v); } catch { /* start empty */ }
  let dirty = false;
  const lastEdit = new WeakMap<PlayerState, number>();
  const tell = (p: PlayerState, text: string) => core.send(p, { t: S.Chat, from: '', text, system: true });
  const info = (k: string, text: string): SignInfo => { const [x, y, z] = k.split(',').map(Number); return { x, y, z, text }; };
  const save = () => { core.persist.setMeta('signs', JSON.stringify(Object.fromEntries(signs))); dirty = false; };
  const set = (k: string, text: string) => {
    if (text) signs.set(k, text); else signs.delete(k);
    dirty = true; save();
    core.broadcast({ t: S.Signs, list: [info(k, text)] });
  };

  core.addHooks({
    onJoin: (p) => { if (signs.size) core.send(p, { t: S.Signs, list: [...signs].map(([k, v]) => info(k, v)) }); },
    onFlush: () => { if (dirty) save(); },
    onBlockBroken: (_p, x, y, z, b) => { const k = `${x},${y},${z}`; if (b === Block.Sign && signs.has(k)) set(k, ''); },
    onMessage: (p, m) => {
      if (m.t !== C.SignText) return false;
      const k = `${m.x},${m.y},${m.z}`;
      if (core.blockAt(m.x, m.y, m.z) !== Block.Sign) return true;
      if (Math.hypot(m.x + 0.5 - p.pos[0], m.y + 0.5 - p.pos[1], m.z + 0.5 - p.pos[2]) > REACH) return true;
      if (core.now - (lastEdit.get(p) ?? -Infinity) < EDIT_MS) { tell(p, '표지판은 1초에 한 번만 고칠 수 있어요.'); return true; }
      lastEdit.set(p, core.now);
      const raw = [...m.text.trim()].slice(0, SIGN_MAX).join('');
      if (!raw) { if (signs.has(k)) set(k, ''); return true; }
      if (!signs.has(k) && signs.size >= MAX_SIGNS) { tell(p, `이 월드에는 글이 있는 표지판이 너무 많아요 (최대 ${MAX_SIGNS}개).`); return true; }
      const f = filterChat(raw, deps.bannedWords());
      if (f.blocked) { tell(p, '링크는 표지판에 쓸 수 없어요.'); return true; }
      set(k, f.text);
      return true;
    },
  });

  return { all: () => new Map(signs) };
}
