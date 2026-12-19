import * as THREE from 'three';
import { Interp } from '../net/interp';

/** Original avatar: rounded "explorer" built from boxes, with a teal coat and amber scarf; colour varies per player. */
export function makeAvatar(colorSeed: number): THREE.Group {
  const g = new THREE.Group();
  const hue = (colorSeed * 0.137) % 1;
  const coat = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(hue, 0.45, 0.45) });
  const skin = new THREE.MeshLambertMaterial({ color: 0xe9c9a8 });
  const scarf = new THREE.MeshLambertMaterial({ color: 0xf2b84b });
  const dark = new THREE.MeshLambertMaterial({ color: 0x23343a });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  box(0.5, 0.7, 0.32, coat, 0, 0.95, 0);          // body
  box(0.46, 0.42, 0.42, skin, 0, 1.52, 0);        // head
  box(0.5, 0.12, 0.46, dark, 0, 1.76, 0);         // cap
  box(0.54, 0.1, 0.36, scarf, 0, 1.28, 0);        // scarf
  box(0.16, 0.6, 0.16, coat, -0.34, 0.98, 0);     // arms
  box(0.16, 0.6, 0.16, coat, 0.34, 0.98, 0);
  box(0.2, 0.6, 0.22, dark, -0.12, 0.3, 0);       // legs
  box(0.2, 0.6, 0.22, dark, 0.12, 0.3, 0);
  box(0.08, 0.08, 0.02, dark, -0.1, 1.55, -0.215); // eyes
  box(0.08, 0.08, 0.02, dark, 0.1, 1.55, -0.215);
  return g;
}

function nameSprite(name: string): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,28,32,0.65)'; ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = '#e8f1ef'; ctx.font = 'bold 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 12), 128, 25);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(1.4, 0.26, 1); s.position.y = 2.2;
  return s;
}

export class RemotePlayers {
  readonly group = new THREE.Group();
  private players = new Map<number, { obj: THREE.Group; interp: Interp; name: string }>();
  setInfo(id: number, name: string, left: boolean) {
    const ex = this.players.get(id);
    if (left) { if (ex) { this.group.remove(ex.obj); this.players.delete(id); } return; }
    if (ex && ex.name === name) return;
    if (ex) this.group.remove(ex.obj);
    const obj = makeAvatar(id); obj.add(nameSprite(name)); obj.visible = false;
    this.group.add(obj);
    this.players.set(id, { obj, interp: new Interp(), name });
  }
  push(now: number, id: number, p: { x: number; y: number; z: number; yaw: number }) { this.players.get(id)?.interp.push(now, p); }
  update(now: number) {
    for (const { obj, interp } of this.players.values()) {
      const p = interp.at(now);
      if (!p) continue;
      obj.visible = true; obj.position.set(p.x, p.y, p.z); obj.rotation.y = p.yaw;
    }
  }
  names() { return [...this.players.values()].map((p) => p.name); }
}
