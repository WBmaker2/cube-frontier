import * as THREE from 'three';
import { BLOCKS } from '@shared/blocks';
import { ITEMS } from '@shared/items';
import { iconTile, tileName } from './tiles';
import type { AtlasMeta } from './atlas';

/** A tile's pixels (16×16 RGBA) cut out of the atlas. */
export type TilePixels = (name: string) => Uint8ClampedArray | null;

export function tilePixelsFrom(px: ArrayLike<number> | null, meta: AtlasMeta): TilePixels {
  const cache = new Map<string, Uint8ClampedArray | null>();
  return (name) => {
    if (cache.has(name)) return cache.get(name)!;
    const cell = meta.tiles[name];
    let out: Uint8ClampedArray | null = null;
    if (px && cell) {
      const T = meta.tile; out = new Uint8ClampedArray(T * T * 4);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const o = ((cell[1] * T + y) * meta.size + cell[0] * T + x) * 4;
        for (let k = 0; k < 4; k++) out[(y * T + x) * 4 + k] = px[o + k];
      }
    }
    cache.set(name, out);
    return out;
  };
}

/**
 * A flat item picture turned into a thin solid: one little box per visible pixel, coloured like the
 * pixel, with only the faces that can be seen. `size` is the side of the whole picture.
 */
export function extrudeIcon(pixels: Uint8ClampedArray, tile: number, size: number, depth = 1 / 16): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < tile && y < tile && pixels[(y * tile + x) * 4 + 3] > 127;
  const s = size / tile, half = (depth * size) / 2;
  const quad = (c: number[][], r: number, g: number, b: number, shade: number) => {
    const base = pos.length / 3;
    for (const p of c) { pos.push(p[0], p[1], p[2]); col.push((r / 255) * shade, (g / 255) * shade, (b / 255) * shade); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    if (!solid(x, y)) continue;
    const o = (y * tile + x) * 4, r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
    // picture x → +x, picture y (down) → -y, centred
    const x0 = (x - tile / 2) * s, x1 = x0 + s, y1 = (tile / 2 - y) * s, y0 = y1 - s;
    quad([[x0, y0, half], [x1, y0, half], [x1, y1, half], [x0, y1, half]], r, g, b, 1);
    quad([[x1, y0, -half], [x0, y0, -half], [x0, y1, -half], [x1, y1, -half]], r, g, b, 0.7);
    if (!solid(x - 1, y)) quad([[x0, y0, -half], [x0, y0, half], [x0, y1, half], [x0, y1, -half]], r, g, b, 0.8);
    if (!solid(x + 1, y)) quad([[x1, y0, half], [x1, y0, -half], [x1, y1, -half], [x1, y1, half]], r, g, b, 0.8);
    if (!solid(x, y - 1)) quad([[x0, y1, half], [x1, y1, half], [x1, y1, -half], [x0, y1, -half]], r, g, b, 0.9);
    if (!solid(x, y + 1)) quad([[x0, y0, -half], [x1, y0, -half], [x1, y0, half], [x0, y0, half]], r, g, b, 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** 0..1 swing curve: a quick strike forward and down, then an easier return. */
export function swingPose(t: number): { pitch: number; forward: number; down: number } {
  if (t <= 0 || t >= 1) return { pitch: 0, forward: 0, down: 0 };
  const k = t < 0.35 ? Math.sin((t / 0.35) * (Math.PI / 2)) : Math.cos(((t - 0.35) / 0.65) * (Math.PI / 2));
  return { pitch: -1.1 * k, forward: 0.12 * k, down: 0.08 * k };
}

export const SWING_SECONDS = 0.28;
const EQUIP_SECONDS = 0.18;
const SKIN = 0xd8a47f, SLEEVE = 0x2f7f7a;

/**
 * What the player holds, drawn in the lower right corner over the world: an empty hand,
 * the held tool or item as a little solid picture, or a small block. It swings while digging,
 * hitting or placing, sways while walking and dips when the held thing changes.
 */
export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
  private holder = new THREE.Group();
  private current: THREE.Object3D | null = null;
  private item: number | null | undefined = undefined;
  private built = new Map<string, THREE.Object3D>();
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private swingT = 1;
  private equipT = 1;
  private pending: number | null | undefined = undefined;
  private bobPhase = 0;
  private bobAmount = 0;
  visible = true;

  constructor(private tiles: TilePixels, private tileSize = 16) {
    this.scene.add(this.holder);
  }

  /** Starts a swing; while one is past its strike, a new click starts the next at once. */
  swing() { if (this.swingT >= 0.45) this.swingT = 0; }
  get swinging() { return this.swingT < 1; }

  setAspect(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }

  /** Each frame: what is held, whether digging goes on, walking speed (blocks/s) and brightness 0..1. */
  update(dt: number, held: number | null, o: { digging: boolean; speed: number; light: number }) {
    if (held !== this.item && held !== this.pending) { this.pending = held; this.equipT = 0; }
    if (this.equipT < 1) {
      this.equipT = Math.min(1, this.equipT + dt / EQUIP_SECONDS);
      if (this.equipT >= 0.5 && this.pending !== undefined) { this.show(this.pending); this.pending = undefined; }
    }
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / SWING_SECONDS);
    else if (o.digging) this.swingT = 0; // keep swinging while digging
    this.bobAmount += ((o.speed > 0.5 ? 1 : 0) - this.bobAmount) * Math.min(1, dt * 8);
    this.bobPhase += dt * Math.max(o.speed, 1) * 2.2;
    const s = swingPose(this.swingT);
    const dip = Math.sin(this.equipT * Math.PI) * 0.35; // lowered while changing what is held
    const bx = Math.sin(this.bobPhase) * 0.012 * this.bobAmount, by = -Math.abs(Math.cos(this.bobPhase)) * 0.016 * this.bobAmount;
    this.holder.position.set(0.4 + bx, -0.36 + by - s.down - dip, -0.58 - s.forward);
    this.holder.rotation.set(s.pitch, 0, 0);
    const l = Math.max(0.3, Math.min(1, o.light));
    for (const m of this.materials) (m as THREE.MeshBasicMaterial).color.copy(m.userData.base).multiplyScalar(l);
    this.holder.visible = this.visible;
  }

  private show(item: number | null) {
    this.item = item;
    if (this.current) this.holder.remove(this.current);
    const key = item == null ? 'hand' : String(item);
    let obj = this.built.get(key);
    if (!obj) { obj = this.build(item); this.built.set(key, obj); }
    this.current = obj;
    this.holder.add(obj);
  }

  private mat(opts: THREE.MeshBasicMaterialParameters) {
    const m = new THREE.MeshBasicMaterial(opts);
    m.userData.base = new THREE.Color(opts.color ?? 0xffffff); // shaded by the light each frame
    this.materials.push(m);
    return m;
  }

  private build(item: number | null): THREE.Object3D {
    const g = new THREE.Group();
    if (item == null || !ITEMS[item]) {
      // an empty hand: a sleeve and a hand, pointing forward and a little in
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.32), this.mat({ color: SLEEVE }));
      sleeve.position.set(0.04, -0.06, 0.16);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.16), this.mat({ color: SKIN }));
      hand.position.set(0, 0, -0.08);
      const arm = new THREE.Group(); arm.add(sleeve, hand);
      arm.rotation.set(0.35, 0.25, -0.1);
      arm.scale.setScalar(0.85);
      g.add(arm);
      return g;
    }
    if (item < 256 && BLOCKS[item]) {
      // a small block, its faces from the block's own tiles
      const faces = [0, 1, 2, 3, 4, 5].map((f) => this.mat({ map: this.texture(tileName(item, f)) }));
      const shape = BLOCKS[item].shape;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, shape === 'slab' ? 0.1 : 0.2, 0.2), faces);
      box.rotation.set(0.15, 0.75, 0);
      box.position.set(0.04, 0.04, -0.08);
      g.add(box);
      return g;
    }
    const px = this.tiles(iconTile(item));
    if (!px) return this.build(null);
    const mesh = new THREE.Mesh(extrudeIcon(px, this.tileSize, 0.42), this.mat({ vertexColors: true, side: THREE.DoubleSide }));
    // held like a tool: picture upright, turned to show its face, head up and forward
    mesh.rotation.set(0, -1.35, 0.35);
    mesh.position.set(0.02, 0.1, -0.1);
    g.add(mesh);
    return g;
  }

  private texture(name: string): THREE.Texture | null {
    const px = this.tiles(name); if (!px) return null;
    // rows bottom-up, as textures read them
    const T = this.tileSize, data = new Uint8Array(T * T * 4);
    for (let y = 0; y < T; y++) data.set(px.subarray(y * T * 4, (y + 1) * T * 4), (T - 1 - y) * T * 4);
    const t = new THREE.DataTexture(data, T, T, THREE.RGBAFormat);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
    t.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(t);
    return t;
  }

  dispose() {
    for (const o of this.built.values()) o.traverse((c) => (c as THREE.Mesh).geometry?.dispose?.());
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.built.clear();
  }
}
