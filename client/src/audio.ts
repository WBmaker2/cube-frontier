/**
 * Sound effects, all synthesised with WebAudio: no files, no API keys, nothing downloaded.
 * Any effect can still be replaced by an OGG file listed in assets/sounds (loadFiles).
 * Every block has a material, and each material has its own break, place, step and dig sound.
 */
import { Block, materialOf } from '@shared/blocks';
import { Mob } from '@shared/mobs';

export type SfxName = 'break' | 'place' | 'step' | 'hurt' | 'craft' | 'pop' | 'splash' | 'land' | 'eat' | 'chime' | 'fanfare' | 'open';
export type Material = 'stone' | 'wood' | 'soil' | 'sand' | 'snow' | 'plant' | 'glass' | 'wool' | 'water';
export type BlockSound = 'break' | 'place' | 'step' | 'dig';
type Ctx = AudioContext;

const MATERIAL: Partial<Record<number, Material>> = {
  [Block.Dirt]: 'soil', [Block.MossDirt]: 'soil', [Block.Clay]: 'soil',
  [Block.Sand]: 'sand', [Block.FrostSnow]: 'snow',
  [Block.SilverBirchLog]: 'wood', [Block.SilverBirchPlank]: 'wood', [Block.RedMapleLog]: 'wood', [Block.RedMaplePlank]: 'wood',
  [Block.WorkshopAnvil]: 'wood', [Block.Chest]: 'wood', [Block.Ladder]: 'wood', [Block.Door]: 'wood', [Block.Sign]: 'wood',
  [Block.Leaves]: 'plant', [Block.LanternShroom]: 'plant',
  [Block.Glass]: 'glass', [Block.SoulChest]: 'glass',
  [Block.Wool]: 'wool', [Block.RedWool]: 'wool', [Block.YellowWool]: 'wool', [Block.BlueWool]: 'wool', [Block.GreenWool]: 'wool',
  [Block.Water]: 'water', [Block.BoilingMud]: 'soil',
};
/** What a block sounds like (half blocks and steps sound like what they are made of); stone when unlisted. */
export const materialSound = (b: number): Material => MATERIAL[materialOf(b)] ?? 'stone';

const defaultCtx = (): Ctx | null => {
  const C = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
  try { return C ? new C() : null; } catch { return null; }
};

/** Loudness of a sound `d` blocks away: full within 2 blocks, silent past 24. */
export const distanceGain = (d: number) => (d <= 2 ? 1 : d >= 24 ? 0 : 1 - (d - 2) / 22);

export class Sfx {
  volume = 0.6;
  private ctx: Ctx | null | undefined;
  private files = new Map<string, AudioBuffer>();
  private noise: AudioBuffer | null = null;
  private last = new Map<string, number>();
  constructor(private makeCtx: () => Ctx | null = defaultCtx, private now: () => number = () => performance.now()) {}

  private context(): Ctx | null {
    if (this.ctx === undefined) this.ctx = this.makeCtx();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Loads optional OGG overrides (assets/sounds/<name>.ogg). Missing files keep the synthesised sound. */
  async loadFiles(base: string, names: string[]) {
    const ctx = this.context(); if (!ctx) return;
    await Promise.all(names.map(async (n) => {
      try { const r = await fetch(`${base}${n}.ogg`); if (r.ok) this.files.set(n, await ctx.decodeAudioData(await r.arrayBuffer())); } catch { /* keep synth */ }
    }));
  }

  /** Starts a sound: returns its output node and start time, or null when muted, throttled or without audio. */
  private begin(key: string, gain: number, minGapMs = 0): { ctx: Ctx; out: GainNode; t: number } | null {
    if (this.volume <= 0 || gain <= 0) return null;
    if (minGapMs) { const n = this.now(), l = this.last.get(key) ?? -Infinity; if (n - l < minGapMs) return null; this.last.set(key, n); }
    const ctx = this.context(); if (!ctx) return null;
    const out = ctx.createGain(); out.gain.value = this.volume * gain; out.connect(ctx.destination);
    const file = this.files.get(key);
    if (file) { const s = ctx.createBufferSource(); s.buffer = file; s.connect(out); s.start(); return null; }
    return { ctx, out, t: ctx.currentTime };
  }

  play(name: SfxName, gain = 1) {
    const s = this.begin(name, gain, name === 'step' ? 60 : 0); if (!s) return;
    const { ctx, out, t } = s;
    try {
      switch (name) {
        case 'break': this.noiseHit(ctx, out, t, 'bandpass', 1400, 0.12, 0.35); this.tone(ctx, out, t, 'square', 140, 70, 0.08, 0.2); break;
        case 'place': this.tone(ctx, out, t, 'triangle', 220, 160, 0.06, 0.35); break;
        case 'step': this.noiseHit(ctx, out, t, 'lowpass', 600, 0.05, 0.15); break;
        case 'hurt': this.tone(ctx, out, t, 'sawtooth', 330, 160, 0.18, 0.25); this.noiseHit(ctx, out, t, 'lowpass', 900, 0.1, 0.2); break;
        case 'craft': this.tone(ctx, out, t, 'sine', 523, 523, 0.07, 0.3); this.tone(ctx, out, t + 0.08, 'sine', 784, 784, 0.1, 0.3); break;
        case 'pop': this.tone(ctx, out, t, 'sine', 600, 900, 0.06, 0.3); break;
        case 'splash':
          this.noiseHit(ctx, out, t, 'bandpass', 1200, 0.35, 0.4, 0.6);
          for (let i = 0; i < 4; i++) this.tone(ctx, out, t + 0.05 + i * 0.06, 'sine', 500 + Math.random() * 500, 900 + Math.random() * 600, 0.05, 0.08);
          break;
        case 'land': this.tone(ctx, out, t, 'sine', 110, 50, 0.12, 0.45); this.noiseHit(ctx, out, t, 'lowpass', 400, 0.1, 0.3); break;
        case 'eat': for (let i = 0; i < 3; i++) this.noiseHit(ctx, out, t + i * 0.11, 'bandpass', 2200, 0.06, 0.25, 2); break;
        case 'chime': [659, 880, 1319].forEach((f, i) => this.tone(ctx, out, t + i * 0.09, 'sine', f, f, 0.25, 0.22)); break;
        case 'fanfare': [523, 659, 784, 1047].forEach((f, i) => this.tone(ctx, out, t + i * 0.11, 'triangle', f, f, i === 3 ? 0.45 : 0.14, 0.25)); break;
        case 'open': this.tone(ctx, out, t, 'triangle', 300, 420, 0.07, 0.2); this.noiseHit(ctx, out, t, 'highpass', 3000, 0.05, 0.08); break;
      }
    } catch { /* audio is optional */ }
  }

  /** A block being broken, placed, walked on or dug at, by its material. `gain` lowers sounds far away. */
  block(kind: BlockSound, block: number, gain = 1) {
    const m = materialSound(block);
    // steps and digging repeat quickly: keep them from piling up
    const s = this.begin(`${kind}_${m}`, gain * (kind === 'step' ? 0.55 : kind === 'dig' ? 0.45 : 1), kind === 'step' ? 90 : kind === 'dig' ? 230 : 0); if (!s) return;
    const { ctx, out, t } = s;
    const big = kind === 'break' ? 1 : kind === 'place' ? 0.8 : 0.5;
    const dur = (base: number) => base * (kind === 'break' ? 1.6 : kind === 'step' ? 0.7 : 1);
    try {
      switch (m) {
        case 'stone':
          this.noiseHit(ctx, out, t, 'bandpass', 1700 + Math.random() * 400, dur(0.08), 0.45 * big, 1.2);
          this.tone(ctx, out, t, 'square', 170, 90, dur(0.04), 0.12 * big);
          if (kind === 'break') this.noiseHit(ctx, out, t + 0.05, 'bandpass', 900, 0.15, 0.25, 0.8);
          break;
        case 'wood':
          this.tone(ctx, out, t, 'triangle', 240 + Math.random() * 40, 150, dur(0.07), 0.4 * big);
          this.noiseHit(ctx, out, t, 'bandpass', 800, dur(0.06), 0.25 * big, 2);
          if (kind === 'break') this.tone(ctx, out, t + 0.07, 'triangle', 190, 110, 0.08, 0.25);
          break;
        case 'soil': this.noiseHit(ctx, out, t, 'lowpass', 500 + Math.random() * 150, dur(0.1), 0.55 * big, 0.7); break;
        case 'sand': for (let i = 0; i < 3; i++) this.noiseHit(ctx, out, t + i * 0.025, 'bandpass', 2500 + Math.random() * 1500, dur(0.03), 0.3 * big, 1); break;
        case 'snow': for (let i = 0; i < 3; i++) this.noiseHit(ctx, out, t + i * 0.03, 'highpass', 1800 + Math.random() * 800, dur(0.04), 0.25 * big, 0.7); break;
        case 'plant': this.noiseHit(ctx, out, t, 'highpass', 2800, dur(0.12), 0.3 * big, 0.5); break;
        case 'glass':
          if (kind === 'break') for (let i = 0; i < 6; i++) this.tone(ctx, out, t + Math.random() * 0.12, 'sine', 2000 + Math.random() * 2500, 1800 + Math.random() * 2000, 0.12, 0.12);
          else this.tone(ctx, out, t, 'sine', 2400, 2300, dur(0.06), 0.18 * big);
          this.noiseHit(ctx, out, t, 'highpass', 4000, 0.05, 0.15 * big);
          break;
        case 'wool': this.noiseHit(ctx, out, t, 'lowpass', 320, dur(0.09), 0.5 * big, 0.5); break;
        case 'water': this.noiseHit(ctx, out, t, 'bandpass', 1000 + Math.random() * 500, dur(0.12), 0.25 * big, 0.6); break;
      }
    } catch { /* audio is optional */ }
  }

  /** A creature's voice: soft and short, and quieter the further it is. */
  mob(kind: Mob, gain = 1, hurt = false) {
    const s = this.begin(`mob_${kind}${hurt ? '_hurt' : ''}`, gain, 250); if (!s) return;
    const { ctx, out, t } = s;
    const r = 1 + (Math.random() - 0.5) * 0.12, h = hurt ? 1.25 : 1;
    try {
      switch (kind) {
        case Mob.FluffSheep: this.tone(ctx, out, t, 'sawtooth', 260 * r * h, 230 * r * h, 0.32, 0.12); this.tone(ctx, out, t, 'sine', 520 * r * h, 470 * r * h, 0.32, 0.08); break;
        case Mob.HopRabbit: this.tone(ctx, out, t, 'sine', 1400 * r * h, 1800 * r * h, 0.05, 0.15); this.tone(ctx, out, t + 0.07, 'sine', 1500 * r * h, 1900 * r * h, 0.05, 0.12); break;
        case Mob.ShadowMossling: this.tone(ctx, out, t, 'sawtooth', 95 * r * h, 70 * r * h, 0.4, 0.18); this.noiseHit(ctx, out, t, 'lowpass', 300, 0.4, 0.15); break;
        case Mob.StoneShell: this.noiseHit(ctx, out, t, 'bandpass', 600 * r, 0.18, 0.35, 1.5); this.tone(ctx, out, t, 'square', 80 * h, 60 * h, 0.15, 0.1); break;
        case Mob.FireflySpirit: [1568, 2093].forEach((f, i) => this.tone(ctx, out, t + i * 0.08, 'sine', f * r * h, f * r * h, 0.15, 0.08)); break;
        case Mob.FrostPuff: for (let i = 0; i < 3; i++) this.tone(ctx, out, t + i * 0.09, 'sine', 2400 * r * h, 2800 * r * h, 0.05, 0.1); break; // three chirps
        case Mob.CanyonGecko: for (let i = 0; i < 2; i++) this.noiseHit(ctx, out, t + i * 0.07, 'highpass', 2500 * r, 0.03, 0.3, 1); break; // two clicks
        case Mob.MarshToad: this.tone(ctx, out, t, 'square', 180 * r * h, 140 * r * h, 0.22, 0.08); this.tone(ctx, out, t + 0.25, 'square', 170 * r * h, 130 * r * h, 0.18, 0.06); break; // a low croak
      }
    } catch { /* audio is optional */ }
  }

  private tone(ctx: Ctx, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }

  /** Filtered white noise with a quick attack and a falling tail. */
  private noiseHit(ctx: Ctx, out: AudioNode, t: number, type: BiquadFilterType, freq: number, dur: number, vol: number, q = 1) {
    if (!this.noise) {
      const n = Math.floor(ctx.sampleRate * 0.5); this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.noise;
    let last: AudioNode = s;
    if (ctx.createBiquadFilter) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f); last = f; }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    last.connect(g); g.connect(out);
    // start somewhere in the buffer so repeats differ
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }
}

export const sfx = new Sfx();
