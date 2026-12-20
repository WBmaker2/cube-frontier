import * as THREE from 'three';
import type { SignInfo } from '@shared/protocol';

/** Signs further than this (blocks) hide their words. */
export const SIGN_VIEW = 12;

function texture(text: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(22,32,34,0.78)';
    ctx.beginPath(); ctx.roundRect?.(2, 2, 252, 60, 12); ctx.fill();
    ctx.fillStyle = '#f1ead8';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // two lines at most: split near the middle space when the text is wide
    const words = text.split(' ');
    let lines = [text];
    if (ctx.measureText(text).width > 236 && words.length > 1) {
      const half = Math.ceil(words.length / 2);
      lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')];
      ctx.font = 'bold 20px system-ui, sans-serif';
    }
    lines.forEach((l, i) => ctx.fillText(l, 128, lines.length === 1 ? 33 : 20 + i * 24, 240));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Words floating just above sign blocks, facing the camera, shown only nearby. */
export class SignLabels {
  readonly group = new THREE.Group();
  private sprites = new Map<string, THREE.Sprite>();
  readonly texts = new Map<string, string>();

  apply(list: SignInfo[]) {
    for (const s of list) {
      const k = `${s.x},${s.y},${s.z}`;
      this.drop(k);
      if (!s.text) { this.texts.delete(k); continue; }
      this.texts.set(k, s.text);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(s.text), depthWrite: false }));
      sp.scale.set(2, 0.5, 1);
      sp.position.set(s.x + 0.5, s.y + 1.45, s.z + 0.5);
      sp.visible = false;
      this.sprites.set(k, sp);
      this.group.add(sp);
    }
  }
  textAt(x: number, y: number, z: number) { return this.texts.get(`${x},${y},${z}`) ?? ''; }

  private drop(k: string) {
    const sp = this.sprites.get(k);
    if (!sp) return;
    this.group.remove(sp); sp.material.map?.dispose(); sp.material.dispose();
    this.sprites.delete(k);
  }

  /** Call every frame with the player's eye position. */
  private eye = new THREE.Vector3();
  update(eye: readonly number[]) {
    this.eye.set(eye[0], eye[1], eye[2]);
    for (const sp of this.sprites.values()) sp.visible = sp.position.distanceTo(this.eye) <= SIGN_VIEW;
  }

  dispose() { for (const k of [...this.sprites.keys()]) this.drop(k); }
}
