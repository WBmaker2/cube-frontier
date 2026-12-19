/** Sound effects: synthesised with WebAudio (no files needed), optionally replaced by OGG files listed in assets/sounds. */
export type SfxName = 'break' | 'place' | 'step' | 'hurt' | 'craft' | 'pop';
type Ctx = AudioContext;

const defaultCtx = (): Ctx | null => {
  const C = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
  try { return C ? new C() : null; } catch { return null; }
};

export class Sfx {
  volume = 0.6;
  private ctx: Ctx | null | undefined;
  private files = new Map<SfxName, AudioBuffer>();
  private noise: AudioBuffer | null = null;
  constructor(private makeCtx: () => Ctx | null = defaultCtx) {}

  private context(): Ctx | null {
    if (this.ctx === undefined) this.ctx = this.makeCtx();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Loads optional OGG overrides (assets/sounds/<name>.ogg). Missing files keep the synthesised sound. */
  async loadFiles(base: string, names: SfxName[]) {
    const ctx = this.context(); if (!ctx) return;
    await Promise.all(names.map(async (n) => {
      try { const r = await fetch(`${base}${n}.ogg`); if (r.ok) this.files.set(n, await ctx.decodeAudioData(await r.arrayBuffer())); } catch { /* keep synth */ }
    }));
  }

  play(name: SfxName) {
    if (this.volume <= 0) return;
    const ctx = this.context(); if (!ctx) return;
    try {
      const out = ctx.createGain(); out.gain.value = this.volume; out.connect(ctx.destination);
      const file = this.files.get(name);
      if (file) { const s = ctx.createBufferSource(); s.buffer = file; s.connect(out); s.start(); return; }
      const t = ctx.currentTime;
      switch (name) {
        case 'break': this.burst(ctx, out, t, 0.12, 900); this.tone(ctx, out, t, 'square', 140, 70, 0.08, 0.25); break;
        case 'place': this.tone(ctx, out, t, 'triangle', 220, 160, 0.06, 0.35); break;
        case 'step': this.burst(ctx, out, t, 0.05, 500, 0.15); break;
        case 'hurt': this.tone(ctx, out, t, 'sawtooth', 330, 160, 0.18, 0.3); break;
        case 'craft': this.tone(ctx, out, t, 'sine', 523, 523, 0.07, 0.3); this.tone(ctx, out, t + 0.08, 'sine', 784, 784, 0.1, 0.3); break;
        case 'pop': this.tone(ctx, out, t, 'sine', 600, 900, 0.06, 0.3); break;
      }
    } catch { /* audio is optional */ }
  }

  private tone(ctx: Ctx, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }

  private burst(ctx: Ctx, out: AudioNode, t: number, dur: number, _cut: number, vol = 0.3) {
    if (!this.noise) {
      const n = Math.floor(ctx.sampleRate * 0.2); this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.noise; g.gain.setValueAtTime(vol, t); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
  }
}

export const sfx = new Sfx();
