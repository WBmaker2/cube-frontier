import { WORLD_X, WORLD_Z } from '@shared/coords';
import { FULL, type Box } from '@shared/shapes';

export const WALK = 4.3, SPRINT = 5.6, GRAVITY = -28, FLY = 10;
export const JUMP_V = Math.sqrt(2 * 28 * 1.25);
const HALF = 0.3, HEIGHT = 1.8, EPS = 1e-4;

export type MoveInput = { forward: number; strafe: number; jump: boolean; sprint: boolean; yaw: number; fly: boolean; up: number };
export type PlayerBody = { pos: [number, number, number]; vel: [number, number, number]; onGround: boolean; fallStart: number | null; fallDistance: number; landedFrom: number };
/** What is in a block cell: true for a full cube, boxes for half blocks and steps, false/null for nothing. */
export type Solid = (x: number, y: number, z: number) => boolean | readonly Box[] | null;
/** Height a walking player climbs without jumping: half blocks and steps, never a full block. */
export const STEP = 0.55;

export function newBody(pos: [number, number, number]): PlayerBody {
  return { pos: [...pos], vel: [0, 0, 0], onGround: false, fallStart: null, fallDistance: 0, landedFrom: 0 };
}

/**
 * Moves along one axis and stops flush against the first box in the way (boxes the body already
 * overlaps are ignored, so it can always step out). Returns true if blocked.
 */
function moveAxis(p: number[], axis: number, d: number, solid: Solid): boolean {
  if (!d) return false;
  const lo = [p[0] - HALF, p[1], p[2] - HALF], hi = [p[0] + HALF, p[1] + HEIGHT, p[2] + HALF];
  const slo = [...lo], shi = [...hi];
  if (d > 0) shi[axis] += d; else slo[axis] += d;
  let allowed = d;
  for (let y = Math.floor(slo[1] - EPS); y <= Math.floor(shi[1] + EPS); y++)
    for (let z = Math.floor(slo[2] - EPS); z <= Math.floor(shi[2] + EPS); z++)
      for (let x = Math.floor(slo[0] - EPS); x <= Math.floor(shi[0] + EPS); x++) {
        const c = solid(x, y, z);
        if (!c) continue;
        for (const q of c === true ? FULL : c) {
          const bmin = [x + q[0], y + q[1], z + q[2]], bmax = [x + q[3], y + q[4], z + q[5]];
          let overlap = true;
          for (let o = 0; o < 3; o++) if (o !== axis && (bmin[o] >= hi[o] - EPS || bmax[o] <= lo[o] + EPS)) { overlap = false; break; }
          if (!overlap) continue;
          if (d > 0 && bmin[axis] >= hi[axis] - EPS) allowed = Math.min(allowed, Math.max(0, bmin[axis] - hi[axis]));
          else if (d < 0 && bmax[axis] <= lo[axis] + EPS) allowed = Math.max(allowed, Math.min(0, bmax[axis] - lo[axis]));
        }
      }
  p[axis] += allowed;
  return allowed !== d;
}

export function stepPhysics(b: PlayerBody, inp: MoveInput, dt: number, solid: Solid): PlayerBody {
  const pos = [...b.pos] as [number, number, number];
  const vel = [...b.vel] as [number, number, number];
  const speed = inp.fly ? FLY : inp.sprint ? SPRINT : WALK;
  const fx = -Math.sin(inp.yaw), fz = -Math.cos(inp.yaw);
  const rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw);
  let mx = fx * inp.forward + rx * inp.strafe, mz = fz * inp.forward + rz * inp.strafe;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  vel[0] = mx * speed; vel[2] = mz * speed;
  if (inp.fly) vel[1] = inp.up * FLY;
  else {
    if (inp.jump && b.onGround) vel[1] = JUMP_V;
    vel[1] = Math.max(vel[1] + GRAVITY * dt, -60);
  }
  const start = [...pos];
  const bx = moveAxis(pos, 0, vel[0] * dt, solid);
  const bz = moveAxis(pos, 2, vel[2] * dt, solid);
  if ((bx || bz) && b.onGround && !inp.fly) {
    // walk up a half block or a step: lift, move, settle back down; keep it only if it got further
    const q = [...start];
    if (!moveAxis(q, 1, STEP, solid)) {
      moveAxis(q, 0, vel[0] * dt, solid); moveAxis(q, 2, vel[2] * dt, solid); moveAxis(q, 1, -STEP, solid);
      if (Math.hypot(q[0] - start[0], q[2] - start[2]) > Math.hypot(pos[0] - start[0], pos[2] - start[2]) + 1e-6) { pos[0] = q[0]; pos[1] = q[1]; pos[2] = q[2]; }
    }
  }
  const blockedY = moveAxis(pos, 1, vel[1] * dt, solid);
  const onGround = blockedY && vel[1] <= 0;
  if (blockedY) vel[1] = 0;
  pos[0] = Math.min(WORLD_X - HALF, Math.max(HALF, pos[0]));
  pos[2] = Math.min(WORLD_Z - HALF, Math.max(HALF, pos[2]));
  if (pos[1] < 0) { pos[1] = 0; vel[1] = 0; }

  let fallStart = b.fallStart, landedFrom = 0;
  if (inp.fly || onGround) {
    if (onGround && fallStart != null) landedFrom = Math.max(0, fallStart - pos[1]);
    fallStart = null;
  } else if (fallStart == null || pos[1] > fallStart) fallStart = Math.max(pos[1], fallStart ?? -Infinity);
  return { pos, vel, onGround, fallStart, fallDistance: fallStart == null ? 0 : fallStart - pos[1], landedFrom };
}
