import * as THREE from 'three';
import type { MeshData } from './mesher';
import type { AtlasMeta } from './atlas';

const vert = /* glsl */ `
attribute vec2 tileCell;
attribute float light;
attribute float ao;
varying vec2 vUv; varying vec2 vTile; varying float vSky; varying float vBlock; varying float vFog; varying vec3 vLocal; varying float vAo;
uniform float fogFar;
void main(){
  vUv = uv; vAo = ao / 3.0; vTile = tileCell; vLocal = position;
  vSky = floor(light / 16.0) / 15.0; vBlock = mod(light, 16.0) / 15.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // soft haze that starts early and thickens slowly: distant hills fade instead of ending in a hard line
  float d = length(mv.xyz) / fogFar;
  vFog = clamp(smoothstep(0.45, 1.0, d) * 0.85 + smoothstep(0.85, 1.0, d) * 0.15, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
// Eye comfort (2026-12-20): far texels fade to each tile's average colour (no shimmer), texture contrast and
// saturation are toned down a little, and faces get gentle sun shading so shapes read without harsh contrast.
const frag = /* glsl */ `
precision highp float;
uniform sampler2D atlas; uniform sampler2D atlasAvg; uniform float tiles; uniform float tilePx;
uniform float daylight; uniform vec3 fogColor; uniform float alphaCut; uniform float hasAvg;
varying vec2 vUv; varying vec2 vTile; varying float vSky; varying float vBlock; varying float vFog; varying vec3 vLocal; varying float vAo;
void main(){
  vec2 uv = (vTile + fract(vUv)) / tiles;
  vec4 c = texture2D(atlas, uv); // textures are uploaded with flipY=false: row 0 = top tile row
  vec4 avg = mix(c, texture2D(atlasAvg, (vTile + 0.5) / tiles), hasAvg);
  // texels per screen pixel: above ~1 the 16x16 pattern turns into flicker, so blend toward the average
  vec2 dUv = fwidth(vUv) * tilePx;
  float far = smoothstep(0.55, 1.6, max(dUv.x, dUv.y));
  c.rgb = mix(c.rgb, avg.rgb, far);
  c.a = mix(c.a, 1.0, far * avg.a);                      // mostly-filled cut-outs (leaves) close up far away
  c.rgb = mix(avg.rgb, c.rgb, 0.85);                       // softer texture contrast
  float g = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  c.rgb = mix(vec3(g), c.rgb, 0.9);                        // slightly calmer colours
  if (c.a < alphaCut) discard;
  vec3 n = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
  float shade = n.y > 0.5 ? 1.0 : (n.y < -0.5 ? 0.62 : (abs(n.x) > 0.5 ? 0.84 : 0.74));
  float sun = vSky * daylight;
  float l = max(max(sun * mix(1.0, shade, daylight * 0.9 + 0.1), vBlock * mix(1.0, shade, 0.5)), 0.12);
  l *= mix(mix(0.7, 0.55, daylight), 1.0, vAo);              // corners and creases are a little darker (softer at night)
  gl_FragColor = vec4(mix(c.rgb * l * 0.94, fogColor, vFog), c.a);
}`;

export class ChunkMeshes {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.Mesh[]>();
  readonly opaqueMat: THREE.ShaderMaterial;
  readonly transMat: THREE.ShaderMaterial;

  constructor(texture: THREE.Texture, meta: AtlasMeta, tileAverages?: Uint8Array | null) {
    texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter; texture.generateMipmaps = false;
    const n = meta.size / meta.tile;
    // without averages (no 2D canvas) a 1×1 stand-in is bound and hasAvg = 0 makes the shader use each texel as its own average
    const avg = tileAverages ? new THREE.DataTexture(tileAverages, n, n, THREE.RGBAFormat) : new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
    avg.magFilter = THREE.NearestFilter; avg.minFilter = THREE.NearestFilter; avg.generateMipmaps = false; avg.flipY = false; avg.needsUpdate = true;
    const uniforms = () => ({
      atlas: { value: texture }, atlasAvg: { value: avg }, tiles: { value: n }, tilePx: { value: meta.tile }, hasAvg: { value: tileAverages ? 1 : 0 }, daylight: { value: 1 },
      fogColor: { value: new THREE.Color(0xa3c1d4) }, fogFar: { value: 64 }, alphaCut: { value: 0.5 },
    });
    this.opaqueMat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: uniforms() });
    this.transMat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: uniforms(), transparent: true, depthWrite: false });
    this.transMat.uniforms.alphaCut.value = 0.02;
  }

  setEnvironment(daylight: number, fog: THREE.Color, fogFar: number) {
    for (const m of [this.opaqueMat, this.transMat]) {
      m.uniforms.daylight.value = daylight; m.uniforms.fogColor.value.copy(fog); m.uniforms.fogFar.value = fogFar;
    }
  }

  set(key: string, cx: number, cy: number, cz: number, opaque: MeshData, transparent: MeshData) {
    this.remove(key);
    const list: THREE.Mesh[] = [];
    for (const [md, mat] of [[opaque, this.opaqueMat], [transparent, this.transMat]] as const) {
      if (!md.indices.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(md.positions, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(md.uvs, 2));
      g.setAttribute('tileCell', new THREE.BufferAttribute(md.tiles, 2));
      g.setAttribute('light', new THREE.BufferAttribute(md.light, 1));
      g.setAttribute('ao', new THREE.BufferAttribute(md.ao, 1));
      g.setIndex(new THREE.BufferAttribute(md.indices, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(cx * 16, cy * 16, cz * 16);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      if (mat === this.transMat) mesh.renderOrder = 1;
      this.group.add(mesh); list.push(mesh);
    }
    this.meshes.set(key, list);
  }

  remove(key: string) {
    const list = this.meshes.get(key);
    if (!list) return;
    for (const m of list) { this.group.remove(m); m.geometry.dispose(); }
    this.meshes.delete(key);
  }

  get count() { return this.meshes.size; }

  /** Frees every mesh, both materials and their textures. */
  dispose() {
    for (const k of [...this.meshes.keys()]) this.remove(k);
    for (const m of [this.opaqueMat, this.transMat]) {
      for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
      m.dispose();
    }
  }
}
