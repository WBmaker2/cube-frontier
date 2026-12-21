import * as THREE from 'three';
import { Block, BLOCKS, isReplaceable } from '@shared/blocks';
import { inWorld } from '@shared/coords';
import { mineTimeMs } from '@shared/items';
import { newBody, stepPhysics, type PlayerBody, type MoveInput } from './physics';
import { raycast, type RayHit } from './raycast';
import { pickBoxes, placedBlock, shapeBoxes } from '@shared/shapes';

export interface BlockWorld { get(x: number, y: number, z: number): Block }
export interface BlockActions {
  breakBlock(x: number, y: number, z: number): void;
  /** `block` is what the held item becomes there (a top slab, a turned step), or the item itself. */
  placeBlock(x: number, y: number, z: number, face: [number, number, number], block: number): void;
  heldItem(): number | null;
  /** Right-click on a block before placing (open a soul chest, eat). Return true when handled. */
  use?(x: number, y: number, z: number): boolean;
}

export const EYE = 1.62;
/** Seconds digging continues after a click is released. */
export const SWING = 0.3;
/** Seconds a half-dug block keeps its progress without being hit. */
export const KEEP_PROGRESS = 2;

export class PlayerController {
  body: PlayerBody;
  fly = false;
  /** Spectating: no collisions, no block targeting. */
  ghost = false;
  /** Teacher pause: the body does not move. */
  frozen = false;
  target: RayHit | null = null;
  /** Facing used to turn steps when placing them. */
  yaw = 0;
  private mining: { key: string; t: number; need: number; idle: number } | null = null;
  /** The break button is down (held, or a click being handled). */
  breaking = false;
  /** Digging goes on for a moment after each click, so clicking again and again works like holding. */
  private swing = 0;
  sprintAllowed = true;
  sprinting = false;
  onLand: (fall: number) => void = () => {};

  constructor(pos: [number, number, number], readonly camera: THREE.PerspectiveCamera, private world: BlockWorld, private actions: BlockActions) {
    this.body = newBody(pos);
  }

  solid = (x: number, y: number, z: number) => {
    if (this.ghost) return false;
    if (!inWorld(x, y, z)) return y < 0;
    return shapeBoxes(this.world.get(x, y, z));
  };

  update(dt: number, inp: MoveInput, pitch: number, loaded: boolean) {
    if (loaded && !this.frozen) {
      const sprint = inp.sprint && this.sprintAllowed && (inp.forward !== 0 || inp.strafe !== 0);
      this.sprinting = sprint && !this.fly;
      this.body = stepPhysics(this.body, { ...inp, sprint, fly: this.fly }, Math.min(dt, 0.05), this.solid);
      if (this.body.landedFrom > 0) this.onLand(this.body.landedFrom);
    }
    const [x, y, z] = this.body.pos;
    this.camera.position.set(x, y + EYE, z);
    this.camera.rotation.set(pitch, inp.yaw, 0, 'YXZ');
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    this.yaw = inp.yaw;
    this.target = raycast([x, y + EYE, z], [dir.x, dir.y, dir.z], 5, (bx, by, bz) => {
      const b = this.world.get(bx, by, bz);
      if (b === Block.Air || b === Block.Water) return false;
      return BLOCKS[b]?.shape ? pickBoxes(b) : true; // half blocks, steps and plants are aimed at by their real shape
    });
    if (this.ghost) this.target = null;
    this.updateMining(dt);
  }

  /** 0..1 progress of the block being mined, for the crack overlay. */
  get mineProgress() { return this.mining ? Math.min(1, this.mining.t / this.mining.need) : 0; }
  /** Digging right now (held, or just clicked). */
  get digging() { return this.breaking || this.swing > 0; }

  private updateMining(dt: number) {
    this.swing = this.breaking ? SWING : Math.max(0, this.swing - dt);
    if (!this.target) { this.mining = null; return; }
    const [x, y, z] = this.target.hit;
    const key = `${x},${y},${z}`;
    if (!this.digging) {
      // between clicks the crack stays a little while, so the next click carries on
      if (this.mining) { this.mining.idle += dt; if (this.mining.idle > KEEP_PROGRESS || this.mining.key !== key) this.mining = null; }
      return;
    }
    if (!this.mining || this.mining.key !== key) {
      const need = mineTimeMs(this.world.get(x, y, z), this.actions.heldItem()) / 1000;
      this.mining = { key, t: 0, need, idle: 0 };
    }
    // never faster than real time: the server checks the time between breaks
    this.mining.idle = 0;
    this.mining.t += dt;
    if (this.mining.t >= this.mining.need) {
      this.actions.breakBlock(x, y, z);
      this.mining = null;
    }
  }

  place() {
    if (!this.target) return;
    const [x, y, z] = this.target.hit, [fx, fy, fz] = this.target.face;
    if (this.actions.use?.(x, y, z)) return;
    // a grass tuft gives way: the block goes where the tuft was
    const into = isReplaceable(this.world.get(x, y, z));
    const px = into ? x : x + fx, py = into ? y : y + fy, pz = into ? z : z + fz;
    if (!inWorld(px, py, pz)) return;
    const held = this.actions.heldItem();
    const block = held != null && held < 256 ? placedBlock(held, this.target.face, this.target.point[1] - py, this.yaw) : held ?? 0;
    // don't place inside our own body
    const [bx, by, bz] = this.body.pos;
    const boxes = shapeBoxes(block) ?? [];
    if (boxes.some((q) => px + q[3] > bx - 0.3 && px + q[0] < bx + 0.3 && pz + q[5] > bz - 0.3 && pz + q[2] < bz + 0.3 && py + q[4] > by + 1e-3 && py + q[1] < by + 1.8)) return;
    this.actions.placeBlock(px, py, pz, this.target.face, block);
  }
}
