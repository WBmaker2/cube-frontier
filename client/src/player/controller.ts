import * as THREE from 'three';
import { Block, BLOCKS } from '@shared/blocks';
import { inWorld } from '@shared/coords';
import { mineTimeMs } from '@shared/items';
import { newBody, stepPhysics, type PlayerBody, type MoveInput } from './physics';
import { raycast } from './raycast';

export interface BlockWorld { get(x: number, y: number, z: number): Block }
export interface BlockActions {
  breakBlock(x: number, y: number, z: number): void;
  placeBlock(x: number, y: number, z: number, face: [number, number, number]): void;
  heldItem(): number | null;
  /** Right-click on a block before placing (open a soul chest, eat). Return true when handled. */
  use?(x: number, y: number, z: number): boolean;
}

export const EYE = 1.62;

export class PlayerController {
  body: PlayerBody;
  fly = false;
  /** Spectating: no collisions, no block targeting. */
  ghost = false;
  /** Teacher pause: the body does not move. */
  frozen = false;
  target: { hit: [number, number, number]; face: [number, number, number] } | null = null;
  private mining: { key: string; t: number; need: number } | null = null;
  breaking = false;
  sprintAllowed = true;
  sprinting = false;
  onLand: (fall: number) => void = () => {};

  constructor(pos: [number, number, number], readonly camera: THREE.PerspectiveCamera, private world: BlockWorld, private actions: BlockActions) {
    this.body = newBody(pos);
  }

  solid = (x: number, y: number, z: number) => {
    if (this.ghost) return false;
    if (!inWorld(x, y, z)) return y < 0;
    return BLOCKS[this.world.get(x, y, z)]?.solid ?? false;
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
    this.target = raycast([x, y + EYE, z], [dir.x, dir.y, dir.z], 5, (bx, by, bz) => {
      const b = this.world.get(bx, by, bz);
      return b !== Block.Air && b !== Block.Water;
    });
    if (this.ghost) this.target = null;
    this.updateMining(dt);
  }

  /** 0..1 progress of the block being mined, for the crack overlay. */
  get mineProgress() { return this.mining ? Math.min(1, this.mining.t / this.mining.need) : 0; }

  private updateMining(dt: number) {
    if (!this.breaking || !this.target) { this.mining = null; return; }
    const [x, y, z] = this.target.hit;
    const key = `${x},${y},${z}`;
    if (!this.mining || this.mining.key !== key) {
      const need = mineTimeMs(this.world.get(x, y, z), this.actions.heldItem()) / 1000;
      this.mining = { key, t: 0, need };
    }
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
    const px = x + fx, py = y + fy, pz = z + fz;
    if (!inWorld(px, py, pz)) return;
    // don't place inside our own body
    const [bx, by, bz] = this.body.pos;
    if (px + 1 > bx - 0.3 && px < bx + 0.3 && pz + 1 > bz - 0.3 && pz < bz + 0.3 && py + 1 > by && py < by + 1.8) return;
    this.actions.placeBlock(px, py, pz, this.target.face);
  }
}
