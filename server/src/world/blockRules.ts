import { Block, BLOCKS, isReplaceable, plantSoil } from '../../../shared/src/blocks';
import { inWorld } from '../../../shared/src/coords';

export const REACH = 6;
export type BlockReject = 'OUT_OF_WORLD' | 'TOO_FAR' | 'NO_ITEM' | 'PROTECTED' | 'OCCUPIED' | 'BAD_BLOCK' | 'TOO_FAST' | 'PAUSED';

export function validateBlockReq(
  req: { op: 0 | 1; x: number; y: number; z: number; block: number },
  eye: [number, number, number],
  current: Block,
  below?: Block,
): { ok: true } | { ok: false; reason: BlockReject } {
  if (!inWorld(req.x, req.y, req.z)) return { ok: false, reason: 'OUT_OF_WORLD' };
  const d = Math.hypot(req.x + 0.5 - eye[0], req.y + 0.5 - eye[1], req.z + 0.5 - eye[2]);
  if (d > REACH) return { ok: false, reason: 'TOO_FAR' };
  if (req.op === 0) {
    if (current === Block.Air || current === Block.Water) return { ok: false, reason: 'OCCUPIED' };
    if (BLOCKS[current]?.hardness === Infinity) return { ok: false, reason: 'PROTECTED' };
  } else {
    if (!isReplaceable(current) && current !== Block.LanternShroom) return { ok: false, reason: 'OCCUPIED' };
    if (!BLOCKS[req.block as Block] || req.block === Block.Air || BLOCKS[req.block as Block].hardness === Infinity && req.block !== Block.Water) return { ok: false, reason: 'BAD_BLOCK' };
    const soil = plantSoil(req.block);
    if (soil && (below == null || !soil.includes(below))) return { ok: false, reason: 'BAD_BLOCK' };
  }
  return { ok: true };
}
