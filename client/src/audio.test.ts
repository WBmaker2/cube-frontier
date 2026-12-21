import { Sfx, materialSound, distanceGain, type SfxName, type BlockSound } from './audio';
import { Block } from '@shared/blocks';
import { ALL_MOBS } from '@shared/mobs';

function fakeCtx() {
  const made: string[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (kind: string) => { made.push(kind); return { type: '', frequency: param(), gain: param(), Q: param(), buffer: null, connect() { return this; }, start() {}, stop() {} }; };
  const ctx: any = {
    currentTime: 0, sampleRate: 8000, state: 'running', destination: {}, made,
    createOscillator: () => node('osc'), createBiquadFilter: () => node('filter'), createGain: () => node('gain'), createBufferSource: () => node('src'),
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    decodeAudioData: async () => ({}), resume: async () => {},
  };
  return ctx;
}

test('each effect is synthesised without any audio files', () => {
  const ctx = fakeCtx();
  const sfx = new Sfx(() => ctx);
  for (const n of ['break', 'place', 'step', 'hurt', 'craft', 'pop'] as SfxName[]) sfx.play(n);
  expect(ctx.made.filter((k: string) => k === 'gain').length).toBeGreaterThanOrEqual(6);
});

test('volume 0 plays nothing and no context is created before the first sound', () => {
  let created = 0;
  const sfx = new Sfx(() => { created++; return fakeCtx(); });
  expect(created).toBe(0);
  sfx.volume = 0;
  sfx.play('break');
  expect(created).toBe(0);
});

test('a missing audio API never throws', () => {
  const sfx = new Sfx(() => null);
  expect(() => sfx.play('place')).not.toThrow();
});

test('every material and creature has its own synthesised sound', () => {
  const ctx = fakeCtx();
  let t = 0;
  const sfx = new Sfx(() => ctx, () => (t += 1000));
  const blocks = [Block.Greystone, Block.SilverBirchPlank, Block.Dirt, Block.Sand, Block.FrostSnow, Block.Leaves, Block.Glass, Block.Wool, Block.Water];
  for (const k of ['break', 'place', 'step', 'dig'] as BlockSound[]) for (const b of blocks) sfx.block(k, b);
  for (const m of ALL_MOBS) { sfx.mob(m); sfx.mob(m, 1, true); }
  for (const n of ['splash', 'land', 'eat', 'chime', 'fanfare', 'open'] as SfxName[]) sfx.play(n);
  expect(ctx.made.filter((k: string) => k === 'filter').length).toBeGreaterThan(20);
  expect(ctx.made.filter((k: string) => k === 'osc').length).toBeGreaterThan(20);
});

test('half blocks and steps sound like their material; far sounds are quieter', () => {
  expect(materialSound(Block.BirchStair)).toBe('wood');
  expect(materialSound(Block.BrickSlab)).toBe('stone');
  expect(materialSound(Block.Wool)).toBe('wool');
  expect(distanceGain(1)).toBe(1);
  expect(distanceGain(13)).toBeCloseTo(0.5);
  expect(distanceGain(30)).toBe(0);
});

test('footsteps are throttled so they never pile up', () => {
  const ctx = fakeCtx();
  const sfx = new Sfx(() => ctx, () => 0);
  sfx.block('step', Block.Greystone); const one = ctx.made.length;
  sfx.block('step', Block.Greystone);
  expect(ctx.made.length).toBe(one);
});

test('every creature kind makes a sound of its own', () => {
  for (const m of ALL_MOBS) {
    const ctx = fakeCtx(); let t = 0;
    new Sfx(() => ctx, () => (t += 1000)).mob(m);
    expect(ctx.made.filter((k: string) => k === 'osc' || k === 'src').length, `mob ${m}`).toBeGreaterThan(0);
  }
});
