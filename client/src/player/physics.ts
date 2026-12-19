import { WORLD_X, WORLD_Z } from '@shared/coords';

export const WALK = 4.3, SPRINT = 5.6, GRAVITY = -28, FLY = 10;
export const JUMP_V = Math.sqrt(2 * 28 * 1.25);
const HALF = 0.3, HEIGHT = 1.8, EPS = 1e-4;

export type MoveInput = { forward: number; strafe: number; jump: boolean; sprint: boolean; yaw: number; fly: boolean; up: number };
export type PlayerBody = { pos: [number, number, number]; vel: [number, number, number]; onGround: boolean; fallStart: number | null; fallDistance: number; landedFrom: number };
export type Solid = (x: number, y: number, z: number) => boolean;

export function newBody(pos: [number, number, number]): PlayerBody {
  return { pos: [...pos], vel: [0, 0, 0], onGround: false, fallStart: null, fallDistance: 0, landedFrom: 0 };
}

function collides(p: number[], solid: Solid): boolean {
  const x0 = Math.floor(p[0] - HALF + EPS), x1 = Math.floor(p[0] + HALF - EPS);
  const y0 = Math.floor(p[1] + EPS), y1 = Math.floor(p[1] + HEIGHT - EPS);
  const z0 = Math.floor(p[2] - HALF + EPS), z1 = Math.floor(p[2] + HALF - EPS);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (solid(x, y, z)) return true;
  return false;
}

/** Moves along one axis, stopping flush against the first blocking voxel. Returns true if blocked. */
function moveAxis(p: number[], axis: number, d: number, solid: Solid): boolean {
  if (!d) return false;
  const steps = Math.ceil(Math.abs(d) / 0.4);
  const s = d / steps;
  for (let i = 0; i < steps; i++) {
    const before = p[axis];
    p[axis] += s;
    if (collides(p, solid)) {
      // snap to the voxel boundary
      if (axis === 1) p[axis] = s > 0 ? Math.floor(p[1] + HEIGHT) - HEIGHT - EPS : Math.floor(p[1]) + 1;
      else p[axis] = s > 0 ? Math.floor(p[axis] + HALF) - HALF - EPS : Math.floor(p[axis] - HALF) + 1 + HALF + EPS;
      if (collides(p, solid)) p[axis] = before;
      return true;
    }
  }
  return false;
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
  moveAxis(pos, 0, vel[0] * dt, solid);
  moveAxis(pos, 2, vel[2] * dt, solid);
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
