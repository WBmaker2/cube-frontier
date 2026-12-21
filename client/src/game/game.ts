import { sfx } from '../audio';
import * as THREE from 'three';
import { Block, BLOCKS, materialOf } from '@shared/blocks';
import { WorldView } from './worldView';
import { ViewModel, tilePixelsFrom } from '../render/viewModel';
import { PlayerController, EYE } from '../player/controller';
import { Input, type InputMode, type Action } from '../player/input';
import { skyFor } from '../render/sky';
import { SkyDecor } from '../render/skyDecor';
import { Particles, cellColor } from '../render/particles';
import { averageTiles, atlasPixels, makeTileLookup, type AtlasMeta } from '../render/atlas';

export interface GameBackend {
  /** Called when the player finishes mining a block. */
  breakBlock(x: number, y: number, z: number): void;
  placeBlock(x: number, y: number, z: number, face: [number, number, number], block: number): void;
  heldItem(): number | null;
  /** Called every frame (send movement, process timers). */
  tick(game: Game, dt: number): void;
  onAction?(game: Game, a: Action): void;
  onHotbar?(i: number): void;
  use?(x: number, y: number, z: number): boolean;
  /** Left click on a creature or player: attack instead of mining. */
  tryAttack?(game: Game): boolean;
  onHotbarScroll?(dir: 1 | -1): void;
  timeOfDay(): { phase: 'day' | 'night'; t: number };
  dispose?(): void;
  /** This world's night-monster setting, and whether this player may change it (the world owner, in survival). */
  monsterSetting?(): { on: boolean; canChange: boolean; survival: boolean };
  setMonsters?(on: boolean): void;
}

/** Pure rule for automatic view distance (min 2). `goodFor` = seconds in a row at 50+ fps. */
export function nextViewDist(fps: number, view: number, target: number, goodFor: number, window: number): { view: number; goodFor: number } {
  if (fps < 25) return { view: Math.max(2, Math.min(view, view - 1)), goodFor: 0 };
  if (fps < 50 || view >= target) return { view: Math.min(view, Math.max(target, 2)), goodFor: 0 };
  const g = goodFor + window;
  return g >= 10 ? { view: view + 1, goodFor: 0 } : { view, goodFor: g };
}

/** File name for a screenshot taken now (local time), e.g. 큐브프런티어-2026-12-20-1530.png */
export function screenshotName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `큐브프런티어-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}

/** Saves the next frame to the device's downloads. Nothing is uploaded. */
export async function saveScreenshot(game: Game) {
  const blob = await game.screenshot();
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = screenshotName();
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  game.onScreenshot?.();
  return true;
}

export interface GameOptions { template?: 'natural' | 'flat'; seed: number; spawn: [number, number, number]; viewDist: number; renderScale: number; inputMode: InputMode; sensitivity: number; atlas: { meta: AtlasMeta; image: TexImageSource | ImageData } }

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.1, 400);
  readonly world: WorldView;
  readonly player: PlayerController;
  readonly input: Input;
  readonly overlay = new THREE.Group();
  private highlight: THREE.LineSegments;
  /** The hand or held thing in the corner, drawn over the world. */
  readonly viewModel: ViewModel;
  private last = performance.now();
  private fpsAcc = { t: 0, frames: 0, lowFor: 0 };
  fps = 60;
  running = false;
  private raf = 0;
  onFrame: (dt: number) => void = () => {};
  /** Called after a screenshot was saved (the HUD shows a note). */
  onScreenshot: (() => void) | null = null;
  /** Corner text setting (settings → 화면 정보). */
  infoMode: 'off' | 'coords' | 'full' = 'coords';
  /** Menu key (Esc by default); `free` is false when a panel or the pause card already had the keyboard. */
  onMenu: ((free: boolean) => void) | null = null;
  /** Help key (H by default). */
  onHelp: ((free: boolean) => void) | null = null;
  /** Average colour of each atlas tile (RGBA, n×n tiles), for the minimap. Null where no 2D canvas exists. */
  readonly tileAvg: Uint8Array | null;
  get atlasMeta(): AtlasMeta { return this.opts.atlas.meta; }

  constructor(readonly canvas: HTMLCanvasElement, public backend: GameBackend, private opts: GameOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(1, devicePixelRatio) * opts.renderScale);
    const tex = opts.atlas.image instanceof ImageData
      ? new THREE.DataTexture(new Uint8Array(opts.atlas.image.data.buffer), opts.atlas.image.width, opts.atlas.image.height, THREE.RGBAFormat)
      : new THREE.Texture(opts.atlas.image as HTMLImageElement);
    tex.flipY = false;
    tex.needsUpdate = true;
    const px = atlasPixels(opts.atlas.image, opts.atlas.meta.size);
    const avg = px ? averageTiles(px, opts.atlas.meta.size, opts.atlas.meta.tile) : null;
    this.tileAvg = avg;
    this.world = new WorldView(opts.seed, tex, opts.atlas.meta, opts.viewDist, avg, opts.template);
    this.viewModel = new ViewModel(tilePixelsFrom(px, opts.atlas.meta), opts.atlas.meta.tile);
    this.viewTarget = opts.viewDist;
    this.scene.add(this.world.meshes.group, this.overlay, this.skyDecor.group, this.particles.mesh);
    this.highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)), new THREE.LineBasicMaterial({ color: 0xece3c8, transparent: true, opacity: 0.7 }));
    this.highlight.visible = false;
    this.scene.add(this.highlight);
    this.player = new PlayerController(opts.spawn, this.camera, this.world.store, {
      breakBlock: (x, y, z) => { const was = this.world.store.get(x, y, z); this.backend.breakBlock(x, y, z); sfx.block('break', was); this.crumbs([x + 0.5, y + 0.5, z + 0.5], materialOf(was), 8); },
      placeBlock: (x, y, z, f, b) => { this.backend.placeBlock(x, y, z, f, b); sfx.block('place', b); },
      heldItem: () => this.backend.heldItem(),
      use: (x, y, z) => this.backend.use?.(x, y, z) ?? false,
    });
    this.input = new Input(canvas, opts.inputMode, {
      onBreakStart: () => { this.viewModel.swing(); if (this.backend.tryAttack?.(this)) return; this.player.breaking = true; },
      onBreakEnd: () => { this.player.breaking = false; },
      onPlace: () => { this.viewModel.swing(); this.player.place(); },
      onAction: (a) => {
        // free = nothing (panel, chat, pause) had the keyboard before this key
        const free = this.input.enabled;
        this.backend.onAction?.(this, a);
        if (a === 'menu') this.onMenu?.(free);
        if (a === 'screenshot' && free) void saveScreenshot(this);
        if (a === 'help') this.onHelp?.(free);
      },
      onHotbar: (i) => this.backend.onHotbar?.(i),
      onHotbarScroll: (d) => this.backend.onHotbarScroll?.(d),
    });
    this.input.sensitivity = opts.sensitivity;
    this.resize();
    window.addEventListener('resize', this.onResize);
  }

  private onResize = () => this.resize();
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.viewModel.setAspect(w / h);
  }

  setRenderScale(s: number) { this.renderer.setPixelRatio(Math.min(1, devicePixelRatio) * s); this.resize(); }

  /** Is the sub-chunk the player stands in (and the one below) loaded? Freeze physics until then. */
  private loadedAtPlayer() {
    const [x, y, z] = this.player.body.pos;
    const cy = Math.floor(y / 16);
    return this.world.store.hasSub(x >> 4, Math.max(0, cy), z >> 4) && (cy <= 0 || this.world.store.hasSub(x >> 4, cy - 1, z >> 4));
  }

  start() {
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt);
    };
    this.last = performance.now();
    loop();
  }

  shakeEnabled = true;
  /** Clouds and crumbs; turned off in settings on slow computers. */
  effects = true;
  readonly skyDecor = new SkyDecor();
  readonly particles = new Particles();
  private daylight = 1;
  setEffects(on: boolean) { this.effects = on; this.skyDecor.setClouds(on); this.particles.setEnabled(on); }
  /** Crumbs in the colour of a block (its top tile) or an item (its icon), dimmed at night. */
  crumbs(pos: readonly [number, number, number], thing: number | THREE.Color, count: number) {
    const meta = this.opts.atlas.meta;
    const color = typeof thing !== 'number' ? thing.clone()
      : cellColor(this.tileAvg, meta.size / meta.tile, thing < 256 ? makeTileLookup(meta)(thing as Block, 2) : meta.tiles[`item_${thing}`] ?? meta.tiles['missing'] ?? [0, 0]);
    this.particles.burst(pos, color.multiplyScalar(Math.max(0.35, this.daylight)), count);
  }
  private shakeT = 0;
  /** Short camera shake when hurt (can be turned off in settings). */
  shake() { if (this.shakeEnabled) this.shakeT = 0.25; }

  private shotWaiters: ((b: Blob | null) => void)[] = [];
  /** A PNG of the next rendered frame (read right after drawing, so the canvas needs no preserved buffer). */
  screenshot(): Promise<Blob | null> { return new Promise((r) => this.shotWaiters.push(r)); }

  private disposed = false;
  /** Ends this game for good: loop, backend, input listeners, workers and GPU memory. Safe to call twice. */
  stop() {
    this.running = false; cancelAnimationFrame(this.raf);
    if (this.disposed) return;
    this.disposed = true;
    this.backend.dispose?.();
    this.input.destroy();
    window.removeEventListener('resize', this.onResize);
    this.world.dispose();
    this.viewModel.dispose();
    this.skyDecor.dispose();
    this.particles.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mat.dispose();
    });
    this.renderer.dispose();
  }
  get isDisposed() { return this.disposed; }

  private stepDist = 0;
  private wasInWater = false;
  private lastPos: number[] | null = null;
  /** Footsteps on what is underfoot, a splash into water, a thud on a hard landing, and digging. */
  private bodySounds() {
    const b = this.player.body, p = b.pos, s = this.world.store, f = Math.floor;
    if (this.player.ghost) { this.lastPos = [...p]; return; }
    const inWater = s.get(f(p[0]), f(p[1] + 0.1), f(p[2])) === Block.Water;
    if (inWater && !this.wasInWater && this.lastPos && this.lastPos[1] - p[1] > 0.02) sfx.play('splash', 0.8);
    this.wasInWater = inWater;
    if (b.landedFrom > 1.2 && !inWater) sfx.play('land', Math.min(1, 0.3 + b.landedFrom / 6));
    if (this.lastPos) {
      const moved = Math.hypot(p[0] - this.lastPos[0], p[2] - this.lastPos[2]);
      if ((b.onGround || inWater) && !this.player.fly && moved < 1) {
        this.stepDist += moved;
        if (this.stepDist >= (this.player.sprinting ? 2.1 : 1.7)) {
          this.stepDist = 0;
          const under = inWater ? Block.Water : s.get(f(p[0]), f(p[1] - 0.05), f(p[2]));
          if (under !== Block.Air) sfx.block('step', under);
        }
      }
    }
    this.lastPos = [...p];
    const t = this.player.target;
    if (t && this.player.digging && this.player.mineProgress > 0) sfx.block('dig', s.get(t.hit[0], t.hit[1], t.hit[2]));
  }

  private frame(dt: number) {
    const inp = this.input.move(this.player.fly);
    this.player.update(dt, inp, this.input.pitch, this.loadedAtPlayer());
    const p = this.player.body.pos;
    this.world.update([p[0], p[1] + EYE, p[2]]);
    const tgt = this.player.target;
    this.highlight.visible = !!tgt;
    if (tgt) {
      // a half block gets a half-height outline
      const shape = BLOCKS[this.world.store.get(tgt.hit[0], tgt.hit[1], tgt.hit[2])]?.shape;
      const half = shape === 'slab' || shape === 'slabTop', plant = shape === 'cross';
      this.highlight.scale.set(plant ? 0.6 : 1, half ? 0.5 : plant ? 0.7 : 1, plant ? 0.6 : 1);
      this.highlight.position.set(tgt.hit[0] + 0.5, tgt.hit[1] + (shape === 'slab' ? 0.25 : shape === 'slabTop' ? 0.75 : plant ? 0.35 : 0.5), tgt.hit[2] + 0.5);
    }
    const tod = this.backend.timeOfDay();
    const sky = skyFor(tod.phase, tod.t);
    const underwater = this.world.store.get(Math.floor(p[0]), Math.floor(p[1] + EYE), Math.floor(p[2])) === Block.Water;
    const fogColor = underwater ? new THREE.Color(0x1d4f7a) : sky.color;
    const far = underwater ? 12 : this.world.manager.viewDist * 16;
    this.scene.background = fogColor;
    this.world.meshes.setEnvironment(sky.daylight, fogColor, far);
    this.daylight = underwater ? 0.5 : sky.daylight;
    this.particles.update(dt * 1000);
    this.skyDecor.group.visible = !underwater;
    if (!underwater) this.skyDecor.update(this.camera.position, tod.phase, tod.t, performance.now(), sky.color, sky.daylight);
    this.backend.tick(this, dt);
    this.bodySounds();
    this.onFrame(dt);
    if (this.shakeT > 0) { this.shakeT = Math.max(0, this.shakeT - dt); const k = this.shakeT * 0.3; this.camera.position.x += (Math.random() - 0.5) * k; this.camera.position.y += (Math.random() - 0.5) * k; }
    this.renderer.render(this.scene, this.camera);
    // the held thing on top, never cut by a nearby wall
    const v = this.player.body.vel;
    this.viewModel.visible = !this.player.ghost;
    this.viewModel.update(dt, this.backend.heldItem(), {
      digging: this.player.digging && !!this.player.target,
      speed: this.player.body.onGround ? Math.hypot(v[0], v[2]) : 0,
      light: underwater ? 0.5 : Math.max(0.45, sky.daylight),
    });
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.viewModel.scene, this.viewModel.camera);
    this.renderer.autoClear = true;
    if (this.shotWaiters.length) {
      const waiters = this.shotWaiters; this.shotWaiters = [];
      // toBlob copies the drawing buffer now, before the browser shows (and clears) it
      this.canvas.toBlob((b) => waiters.forEach((w) => w(b)), 'image/png');
    }
    this.trackFps(dt);
  }

  /** The player's chosen view distance; automatic lowering never goes back above it. */
  viewTarget = 4;
  private goodFor = 0;
  /** Design §6 plus recovery: under 25 fps (3 s average) view shrinks by one; 10 s at 50+ fps grows it back towards the setting. */
  private trackFps(dt: number) {
    const a = this.fpsAcc; a.t += dt; a.frames++;
    if (a.t >= 3) {
      this.fps = a.frames / a.t;
      const m = this.world.manager;
      const r = nextViewDist(this.fps, m.viewDist, this.viewTarget, this.goodFor, a.t);
      this.goodFor = r.goodFor;
      if (r.view !== m.viewDist) m.setViewDistance(r.view);
      a.t = 0; a.frames = 0;
    }
  }

}
