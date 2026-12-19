import * as THREE from 'three';
import type { MeshData } from './mesher';
import type { AtlasMeta } from './atlas';

const vert = /* glsl */ `
attribute vec2 tileCell;
attribute float light;
varying vec2 vUv; varying vec2 vTile; varying float vSky; varying float vBlock; varying float vFog;
uniform float fogFar;
void main(){
  vUv = uv; vTile = tileCell;
  vSky = floor(light / 16.0) / 15.0; vBlock = mod(light, 16.0) / 15.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFog = smoothstep(fogFar * 0.65, fogFar, length(mv.xyz));
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
precision mediump float;
uniform sampler2D atlas; uniform float tiles; uniform float daylight; uniform vec3 fogColor; uniform float alphaCut;
varying vec2 vUv; varying vec2 vTile; varying float vSky; varying float vBlock; varying float vFog;
void main(){
  vec2 uv = (vTile + fract(vUv)) / tiles;
  vec4 c = texture2D(atlas, uv); // textures are uploaded with flipY=false: row 0 = top tile row
  if (c.a < alphaCut) discard;
  float l = max(max(vSky * daylight, vBlock), 0.12);
  gl_FragColor = vec4(mix(c.rgb * l, fogColor, vFog), c.a);
}`;

export class ChunkMeshes {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.Mesh[]>();
  readonly opaqueMat: THREE.ShaderMaterial;
  readonly transMat: THREE.ShaderMaterial;

  constructor(texture: THREE.Texture, meta: AtlasMeta) {
    texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter; texture.generateMipmaps = false;
    const uniforms = () => ({
      atlas: { value: texture }, tiles: { value: meta.size / meta.tile }, daylight: { value: 1 },
      fogColor: { value: new THREE.Color(0x9fd3d8) }, fogFar: { value: 64 }, alphaCut: { value: 0.5 },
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
}
