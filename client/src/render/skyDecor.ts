import * as THREE from 'three';
import { celestialAngle } from './sky';

export const CLOUD_Y = 118;
export const MAX_CLOUDS = 48;
const SKY_R = 300;          // inside the camera's far plane (400)
const CELL = 48, GRID = 8;  // clouds sit in a 384×384 patch that wraps around the camera
const SPAN = CELL * GRID;
const WIND = 0.6;           // blocks per second, toward +x (east)

const hash = (x: number, z: number, k: number) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/** A soft round disc drawn on a small canvas (no image files); a plain colour when there is no canvas (tests). */
function discTexture(core: string, edge: string, spots: [number, number, number][] = []): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const ctx = c.getContext('2d'); if (!ctx) return null;
  const g = ctx.createRadialGradient(16, 16, 4, 16, 16, 16);
  g.addColorStop(0, core); g.addColorStop(0.6, core); g.addColorStop(1, edge);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(16, 16, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(120,140,170,0.45)';
  for (const [x, y, r] of spots) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sun, moon and drifting box clouds. Drawn behind the world, untouched by the terrain fog. */
export class SkyDecor {
  readonly group = new THREE.Group();
  readonly sun: THREE.Sprite;
  readonly moon: THREE.Sprite;
  readonly clouds: THREE.InstancedMesh;
  private cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
  private textures: THREE.Texture[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    // the sun is a warm soft disc, the moon a pale blue one with two grey spots (both our own simple shapes)
    const sunTex = discTexture('#fff3c4', 'rgba(255,214,120,0)');
    const moonTex = discTexture('#e6eefc', 'rgba(200,215,240,0)', [[12, 13, 3], [20, 19, 2]]);
    for (const t of [sunTex, moonTex]) if (t) this.textures.push(t);
    const sprite = (tex: THREE.Texture | null, color: number, size: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tex ? 0xffffff : color, fog: false, depthWrite: false, transparent: true }));
      sp.scale.set(size, size, 1); sp.renderOrder = -1; return sp;
    };
    this.sun = sprite(sunTex, 0xfff0b0, 40);
    this.moon = sprite(moonTex, 0xe6eefc, 26);
    this.clouds = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.cloudMat, MAX_CLOUDS);
    this.clouds.frustumCulled = false; this.clouds.renderOrder = 0; // before see-through chunks (1): leaves and water draw over far clouds
    this.group.add(this.sun, this.moon, this.clouds);
  }

  update(cam: THREE.Vector3, phase: 'day' | 'night', t: number, nowMs: number, skyColor: THREE.Color, daylight: number) {
    // by night the sun is below (angle past π) and the moon rides the same arc opposite it
    const a = celestialAngle(phase, t) - (phase === 'night' ? Math.PI : 0);
    // the arc leans a little south so it is not straight up at noon
    this.v.set(Math.cos(a), Math.sin(a), 0.3).normalize();
    const body = phase === 'day' ? this.sun : this.moon, other = phase === 'day' ? this.moon : this.sun;
    body.position.copy(cam).addScaledVector(this.v, SKY_R); body.visible = this.v.y > -0.08;
    other.visible = false;
    if (!this.clouds.visible) return;
    this.cloudMat.color.copy(skyColor).lerp(new THREE.Color(0xffffff), Math.min(1, 0.35 + daylight * 0.65));
    const drift = (nowMs / 1000) * WIND;
    let n = 0;
    for (let gz = 0; gz < GRID && n < MAX_CLOUDS; gz++) for (let gx = 0; gx < GRID && n < MAX_CLOUDS; gx++) {
      if (hash(gx, gz, 1) > 0.65) continue;
      const w = 10 + hash(gx, gz, 2) * 14, d = 6 + hash(gx, gz, 3) * 10;
      // a fixed spot in the drifting patch, wrapped so the patch always surrounds the camera
      const wx = gx * CELL + hash(gx, gz, 4) * (CELL - w) + drift, wz = gz * CELL + hash(gx, gz, 5) * (CELL - d);
      const x = cam.x + (((wx - cam.x) % SPAN) + SPAN * 1.5) % SPAN - SPAN / 2;
      const z = cam.z + (((wz - cam.z) % SPAN) + SPAN * 1.5) % SPAN - SPAN / 2;
      this.m.compose(this.v.set(x, CLOUD_Y, z), this.q, this.s.set(w, 3, d));
      this.clouds.setMatrixAt(n++, this.m);
    }
    this.clouds.count = n;
    this.clouds.instanceMatrix.needsUpdate = true;
  }

  setClouds(on: boolean) { this.clouds.visible = on; }

  dispose() {
    this.clouds.geometry.dispose(); this.cloudMat.dispose();
    (this.sun.material as THREE.SpriteMaterial).dispose(); (this.moon.material as THREE.SpriteMaterial).dispose();
    for (const t of this.textures) t.dispose();
  }
}
