import * as THREE from 'three';

const LIFE_MS = 600;
const GRAVITY = 14; // blocks/s²
const SIZE = 0.12;

/** The average colour of one atlas cell from the RGBA averages (row-major, `perRow` cells a row); grey without averages. */
export function cellColor(avg: Uint8Array | null, perRow: number, cell: readonly [number, number]): THREE.Color {
  if (!avg) return new THREE.Color(0x808080);
  const o = (cell[1] * perRow + cell[0]) * 4;
  return new THREE.Color().setRGB(avg[o] / 255, avg[o + 1] / 255, avg[o + 2] / 255, THREE.SRGBColorSpace);
}

type Crumb = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number };

/** Little cubes that jump out and fall: breaking blocks, eating, hitting. One instanced mesh, a fixed pool. */
export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private crumbs: Crumb[] = [];
  private next = 0;
  private enabled = true;
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private q = new THREE.Quaternion();

  constructor(private max = 160) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(SIZE, SIZE, SIZE), new THREE.MeshBasicMaterial({ color: 0xffffff }), max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
  }

  setEnabled(on: boolean) { this.enabled = on; if (!on) { this.crumbs = []; this.mesh.count = 0; } }
  alive() { return this.crumbs.length; }

  burst(pos: readonly [number, number, number], color: THREE.Color, count: number) {
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.5;
      const c: Crumb = { x: pos[0] + (Math.random() - 0.5) * 0.4, y: pos[1] + (Math.random() - 0.5) * 0.4, z: pos[2] + (Math.random() - 0.5) * 0.4, vx: Math.cos(a) * r, vy: 2 + Math.random() * 2.5, vz: Math.sin(a) * r, age: 0 };
      // full pool: the oldest crumb (next in the ring) is reused
      let slot: number;
      if (this.crumbs.length < this.max) { slot = this.crumbs.length; this.crumbs.push(c); }
      else { slot = this.next; this.crumbs[slot] = c; this.next = (this.next + 1) % this.max; }
      const shade = 0.8 + Math.random() * 0.25;
      this.mesh.instanceColor!.setXYZ(slot, color.r * shade, color.g * shade, color.b * shade);
    }
    this.mesh.instanceColor!.needsUpdate = true;
    this.update(0);
  }

  update(dtMs: number) {
    const dt = dtMs / 1000;
    let w = 0;
    for (let i = 0; i < this.crumbs.length; i++) {
      const c = this.crumbs[i];
      c.age += dtMs;
      if (c.age >= LIFE_MS) continue;
      c.vy -= GRAVITY * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (w !== i) {
        this.crumbs[w] = c;
        this.mesh.instanceColor!.setXYZ(w, this.mesh.instanceColor!.getX(i), this.mesh.instanceColor!.getY(i), this.mesh.instanceColor!.getZ(i));
      }
      const k = 1 - (c.age / LIFE_MS) * 0.6; // shrink a little before vanishing
      this.m.compose(this.v.set(c.x, c.y, c.z), this.q, this.s.set(k, k, k));
      this.mesh.setMatrixAt(w++, this.m);
    }
    if (w !== this.crumbs.length) { this.crumbs.length = w; this.next = 0; this.mesh.instanceColor!.needsUpdate = true; }
    this.mesh.count = w;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
