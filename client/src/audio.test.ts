import { Sfx, type SfxName } from './audio';

function fakeCtx() {
  const made: string[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (kind: string) => { made.push(kind); return { type: '', frequency: param(), gain: param(), buffer: null, connect() { return this; }, start() {}, stop() {} }; };
  const ctx: any = {
    currentTime: 0, sampleRate: 8000, state: 'running', destination: {}, made,
    createOscillator: () => node('osc'), createGain: () => node('gain'), createBufferSource: () => node('src'),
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
