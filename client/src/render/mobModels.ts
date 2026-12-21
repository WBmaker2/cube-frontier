import * as THREE from 'three';
import { ALL_MOBS, Mob } from '@shared/mobs';

/** Box-built creature models (design §12.4). All original shapes and colours. */
const mats = new Map<number, THREE.MeshLambertMaterial>();
const mat = (c: number, emissive = 0) => {
  const k = c * 2 + (emissive ? 1 : 0);
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: c, emissive: emissive ? c : 0, emissiveIntensity: emissive }));
  return mats.get(k)!;
};

/** Optional 16×16 body textures per creature (Antigravity tiles mob_<kind> in the atlas). */
let textures: Partial<Record<Mob, THREE.Texture>> = {};
const texMats = new Map<THREE.Texture, THREE.MeshLambertMaterial>();
export function setMobTextures(t: Partial<Record<Mob, THREE.Texture>>) { textures = t; }

/** Cuts mob_<kind> tiles out of the atlas into pixel-crisp textures. */
export function mobTexturesFromAtlas(atlas: { meta: { tiles: Record<string, [number, number]> }; image: TexImageSource | ImageData }): Partial<Record<Mob, THREE.Texture>> {
  const out: Partial<Record<Mob, THREE.Texture>> = {};
  if (typeof document === 'undefined') return out;
  for (const kind of ALL_MOBS) {
    const cell = atlas.meta.tiles[`mob_${kind}`]; if (!cell) continue;
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const ctx = c.getContext('2d'); if (!ctx) continue;
    const img = atlas.image;
    if (img instanceof ImageData) {
      const sub = new ImageData(16, 16);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const o = ((cell[1] * 16 + y) * img.width + cell[0] * 16 + x) * 4; sub.data.set(img.data.subarray(o, o + 4), (y * 16 + x) * 4); }
      ctx.putImageData(sub, 0, 0);
    } else ctx.drawImage(img as CanvasImageSource, cell[0] * 16, cell[1] * 16, 16, 16, 0, 0, 16, 16);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    out[kind] = t;
  }
  return out;
}

/** Body material: the creature's texture with a white tint (the texture carries the colour), glowing if asked. */
function skin(kind: Mob, color: number, glow: number) {
  const t = textures[kind];
  if (!t) return mat(color, glow);
  let m = texMats.get(t);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: t, emissive: glow ? 0xffffff : 0, emissiveMap: glow ? t : null, emissiveIntensity: glow }); texMats.set(t, m); }
  return m;
}
const geos = new Map<string, THREE.BoxGeometry>();
/** A moving part: legs swing from their top, wings flap from their inner edge, tails wag from their base. */
export type Part = 'leg' | 'wing' | 'tail';
type PartOpt = [part: Part, phase: 0 | 1];
function box(g: THREE.Group, w: number, h: number, d: number, color: number, x: number, y: number, z: number, glow = 0, body?: Mob, part?: PartOpt) {
  const k = `${w},${h},${d}`;
  if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d));
  const m = new THREE.Mesh(geos.get(k)!, body != null ? skin(body, color, glow) : mat(color, glow));
  if (!part) { m.position.set(x, y, z); g.add(m); return; }
  // the part hangs from a pivot so it turns about its joint
  const pivot = new THREE.Group();
  pivot.userData = { part: part[0], phase: part[1] };
  if (part[0] === 'leg') { pivot.position.set(x, y + h / 2, z); m.position.set(0, -h / 2, 0); }
  else if (part[0] === 'wing') { const side = Math.sign(x) || 1; pivot.position.set(x - side * w / 2, y, z); m.position.set(side * w / 2, 0, 0); pivot.userData.side = side; }
  else { pivot.position.set(x, y, z - d / 2); m.position.set(0, 0, d / 2); }
  pivot.add(m); g.add(pivot);
}
const LEG = (phase: 0 | 1): PartOpt => ['leg', phase];
/** Diagonal pairs move together: front-left with back-right. */
const legPhase = (x: number, z: number): 0 | 1 => ((x < 0) === (z < 0) ? 0 : 1);

export function makeMobModel(kind: Mob): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case Mob.FluffSheep: // round cloud body, lilac fleece, dark short legs, no horns
      box(g, 0.9, 0.7, 1.0, 0xd9cfe8, 0, 0.65, 0, 0, kind);
      box(g, 1.0, 0.35, 0.8, 0xe6ddf2, 0, 0.95, 0, 0, kind);
      box(g, 0.42, 0.4, 0.36, 0x5b4a64, 0, 0.8, -0.62);
      box(g, 0.06, 0.06, 0.02, 0xffffff, -0.1, 0.86, -0.81); box(g, 0.06, 0.06, 0.02, 0xffffff, 0.1, 0.86, -0.81);
      for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) box(g, 0.16, 0.3, 0.16, 0x3d3342, x, 0.15, z, 0, undefined, LEG(legPhase(x, z)));
      break;
    case Mob.HopRabbit: // sand-coloured, very long single folded ear, big back feet
      box(g, 0.4, 0.34, 0.55, 0xd8b98a, 0, 0.3, 0, 0, kind);
      box(g, 0.3, 0.28, 0.3, 0xe2c79c, 0, 0.5, -0.3, 0, kind);
      box(g, 0.1, 0.42, 0.08, 0xc49c6c, 0.06, 0.82, -0.25);
      box(g, 0.1, 0.08, 0.3, 0xc49c6c, 0.06, 1.0, -0.1);
      box(g, 0.14, 0.1, 0.32, 0xc49c6c, -0.14, 0.05, 0.12, 0, undefined, LEG(0)); box(g, 0.14, 0.1, 0.32, 0xc49c6c, 0.14, 0.05, 0.12, 0, undefined, LEG(0)); // hops: both feet together
      box(g, 0.05, 0.05, 0.02, 0x222222, -0.07, 0.55, -0.46); box(g, 0.05, 0.05, 0.02, 0x222222, 0.07, 0.55, -0.46);
      break;
    case Mob.ShadowMossling: // hunched mossy lump with glowing teal eyes and drooping moss strands
      box(g, 0.7, 0.9, 0.6, 0x23362a, 0, 0.75, 0, 0, kind);
      box(g, 0.8, 0.25, 0.7, 0x2f4a31, 0, 1.25, 0, 0, kind);
      for (const x of [-0.3, 0, 0.3]) box(g, 0.1, 0.5, 0.1, 0x3d5c3a, x, 1.0, -0.32);
      box(g, 0.12, 0.08, 0.02, 0x5ff2d6, -0.15, 1.05, -0.38, 0.9); box(g, 0.12, 0.08, 0.02, 0x5ff2d6, 0.15, 1.05, -0.38, 0.9);
      box(g, 0.18, 0.35, 0.18, 0x1a2a20, -0.2, 0.17, 0, 0, undefined, LEG(0)); box(g, 0.18, 0.35, 0.18, 0x1a2a20, 0.2, 0.17, 0, 0, undefined, LEG(1));
      break;
    case Mob.StoneShell: // flat grey dome shell with copper-flecked plates, tiny head
      box(g, 1.0, 0.45, 1.1, 0x6c6f73, 0, 0.45, 0, 0, kind);
      box(g, 0.7, 0.2, 0.8, 0x82868b, 0, 0.75, 0, 0, kind);
      box(g, 0.14, 0.1, 0.14, 0xc07a43, 0.2, 0.86, 0.1); box(g, 0.12, 0.1, 0.12, 0xc07a43, -0.25, 0.86, -0.15);
      box(g, 0.3, 0.22, 0.25, 0x4b4f52, 0, 0.3, -0.62);
      for (const [x, z] of [[-0.42, -0.35], [0.42, -0.35], [-0.42, 0.35], [0.42, 0.35]]) box(g, 0.2, 0.2, 0.2, 0x4b4f52, x, 0.1, z, 0, undefined, LEG(legPhase(x, z)));
      break;
    case Mob.FireflySpirit: // small glowing lantern-shaped spirit with two leaf wings
      box(g, 0.26, 0.3, 0.26, 0xffd970, 0, 0, 0, 1, kind);
      box(g, 0.16, 0.08, 0.16, 0xfff1b8, 0, 0.19, 0, 1, kind);
      box(g, 0.3, 0.04, 0.14, 0x9fe3c4, -0.24, 0.06, 0, 0, undefined, ['wing', 0]); box(g, 0.3, 0.04, 0.14, 0x9fe3c4, 0.24, 0.06, 0, 0, undefined, ['wing', 0]);
      break;
    case Mob.FrostPuff: // round white puff with an ice-blue crest, short legs and two small wings
      box(g, 0.42, 0.38, 0.46, 0xf2f6fa, 0, 0.42, 0, 0, kind);
      box(g, 0.08, 0.14, 0.22, 0x8fd3f0, 0, 0.67, -0.05);
      box(g, 0.08, 0.06, 0.1, 0xf0b35a, 0, 0.42, -0.27);
      box(g, 0.05, 0.05, 0.02, 0x22303a, -0.1, 0.5, -0.24); box(g, 0.05, 0.05, 0.02, 0x22303a, 0.1, 0.5, -0.24);
      box(g, 0.24, 0.04, 0.22, 0xdce8f2, -0.32, 0.46, 0.02, 0, undefined, ['wing', 0]); box(g, 0.24, 0.04, 0.22, 0xdce8f2, 0.32, 0.46, 0.02, 0, undefined, ['wing', 0]);
      box(g, 0.06, 0.24, 0.06, 0xf0b35a, -0.1, 0.12, 0, 0, undefined, LEG(0)); box(g, 0.06, 0.24, 0.06, 0xf0b35a, 0.1, 0.12, 0, 0, undefined, LEG(1));
      break;
    case Mob.CanyonGecko: // long flat sunset-orange body with a yellow back stripe and a long tail
      box(g, 0.34, 0.16, 0.6, 0xd9733f, 0, 0.18, 0, 0, kind);
      box(g, 0.1, 0.03, 0.56, 0xf2c14e, 0, 0.275, 0);
      box(g, 0.26, 0.14, 0.22, 0xe08850, 0, 0.2, -0.4);
      box(g, 0.05, 0.05, 0.02, 0x1f1a16, -0.09, 0.24, -0.52); box(g, 0.05, 0.05, 0.02, 0x1f1a16, 0.09, 0.24, -0.52);
      box(g, 0.1, 0.08, 0.45, 0xc4622f, 0, 0.16, 0.52, 0, undefined, ['tail', 0]);
      for (const [x, z] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]]) box(g, 0.12, 0.12, 0.1, 0xb85a2c, x, 0.06, z, 0, undefined, LEG(legPhase(x, z)));
      break;
    case Mob.MarshToad: // round dark-green toad with a small glowing lantern bud on its head and wide back feet
      box(g, 0.5, 0.32, 0.5, 0x3f6b3a, 0, 0.24, 0, 0, kind);
      box(g, 0.44, 0.08, 0.3, 0x9cc48a, 0, 0.1, -0.1);
      box(g, 0.08, 0.1, 0.08, 0x2f4f2b, 0, 0.45, -0.05);
      box(g, 0.14, 0.12, 0.14, 0xffc861, 0, 0.56, -0.05, 0.8);
      box(g, 0.08, 0.08, 0.04, 0xe7f0a0, -0.13, 0.36, -0.25, 0.4); box(g, 0.08, 0.08, 0.04, 0xe7f0a0, 0.13, 0.36, -0.25, 0.4);
      box(g, 0.18, 0.08, 0.26, 0x335a2f, -0.26, 0.04, 0.16, 0, undefined, LEG(0)); box(g, 0.18, 0.08, 0.26, 0x335a2f, 0.26, 0.04, 0.16, 0, undefined, LEG(0));
      break;
  }
  return g;
}
