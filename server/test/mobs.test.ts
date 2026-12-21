import { MobSystem, Mob, MAX_MOBS, ACTIVE_RADIUS, type BlockQuery, type PlayerPos } from '../src/world/mobs';
import { Block } from '../../shared/src/blocks';
import { MOBS } from '../../shared/src/mobs';

/** Flat world: solid ground at y < 50, air above; optional overrides. */
function flatWorld(over: Record<string, Block> = {}, light = 0): BlockQuery & { calls: number } {
  const q = {
    calls: 0,
    blockAt(x: number, y: number, z: number) { q.calls++; return over[`${x},${y},${z}`] ?? (y < 50 ? Block.MossDirt : Block.Air); },
    light(_x: number, _y: number, _z: number) { q.calls++; return light; },
  };
  return q;
}
const player = (x: number, y: number, z: number, id = 1): PlayerPos => ({ id, pos: [x, y, z], dead: false });

test('tick does no work when nobody is online', () => {
  const m = new MobSystem(1);
  m.add(Mob.FluffSheep, [500, 50, 500]);
  const w = flatWorld();
  expect(m.tick(200, [], w, 'day')).toEqual([]);
  expect(w.calls).toBe(0);
});

test('mobs further than 64 blocks from every player are not simulated', () => {
  const m = new MobSystem(1);
  const id = m.add(Mob.FluffSheep, [500, 50, 500]);
  const before = [...m.get(id)!.pos];
  for (let i = 0; i < 50; i++) m.tick(200, [player(500 + ACTIVE_RADIUS + 10, 50, 500)], flatWorld(), 'day');
  expect(m.get(id)!.pos).toEqual(before);
});

test('never more than 60 mobs after 1000 spawn attempts', () => {
  const m = new MobSystem(7);
  const ps = [player(300, 50, 300), player(700, 50, 700, 2)];
  for (let i = 0; i < 1000; i++) m.spawnTick(ps, flatWorld(), i % 2 ? 'night' : 'day');
  expect(MAX_MOBS).toBe(60);
  expect(m.count()).toBeLessThanOrEqual(60);
  expect(m.count()).toBeGreaterThan(10);
});

test('shadow mosslings spawn only at night in light 7 or less', () => {
  for (const [time, light, expectSome] of [['day', 0, false], ['night', 12, false], ['night', 7, true]] as const) {
    const m = new MobSystem(3);
    for (let i = 0; i < 400; i++) m.spawnTick([player(500, 50, 500)], flatWorld({}, light), time);
    expect(m.all().some((x) => x.kind === Mob.ShadowMossling), `${time} light ${light}`).toBe(expectSome);
  }
});

test('stone shells spawn only below y 40', () => {
  const m = new MobSystem(5);
  // surface at y 50 → no shells
  for (let i = 0; i < 400; i++) m.spawnTick([player(500, 50, 500)], flatWorld(), 'night');
  expect(m.all().some((x) => x.kind === Mob.StoneShell)).toBe(false);
  // cave world: ground below y 30, player in the cave
  const cave: BlockQuery = { blockAt: (_x, y) => (y < 30 ? Block.Greystone : y < 45 ? Block.Air : Block.Greystone), light: () => 0 };
  const m2 = new MobSystem(5);
  for (let i = 0; i < 400; i++) m2.spawnTick([player(500, 30, 500)], cave, 'day');
  const shells = m2.all().filter((x) => x.kind === Mob.StoneShell);
  expect(shells.length).toBeGreaterThan(0);
  expect(shells.every((s) => s.pos[1] < 40)).toBe(true);
});

test('mosslings move at half speed within 4 blocks of a glowstone', () => {
  const run = (glow: boolean) => {
    const m = new MobSystem(1);
    const id = m.add(Mob.ShadowMossling, [500.5, 50, 500.5]);
    const w = flatWorld(glow ? { '502,50,500': Block.Glowstone } : {});
    m.tick(200, [player(510.5, 50, 500.5)], w, 'night');
    return m.get(id)!.pos[0] - 500.5;
  };
  const normal = run(false), slowed = run(true);
  expect(normal).toBeGreaterThan(0);
  expect(slowed).toBeCloseTo(normal / 2, 5);
});

test('hop rabbits run away from players within 3 blocks', () => {
  const m = new MobSystem(1);
  const id = m.add(Mob.HopRabbit, [500.5, 50, 500.5]);
  m.tick(200, [player(498.5, 50, 500.5)], flatWorld(), 'day');
  expect(m.get(id)!.pos[0]).toBeGreaterThan(500.5);
});

test('hostile mobs hurt a nearby player, with a cooldown', () => {
  const m = new MobSystem(1);
  m.add(Mob.ShadowMossling, [500.5, 50, 500.5]);
  const hits: number[] = [];
  m.onHit = (_pid, dmg) => hits.push(dmg);
  for (let i = 0; i < 5; i++) m.tick(200, [player(501.2, 50, 500.5)], flatWorld(), 'night');
  expect(hits.length).toBe(1);
});

test('mobs die from attacks and report drops', () => {
  const m = new MobSystem(1);
  const id = m.add(Mob.FluffSheep, [500.5, 50, 500.5]);
  let drops: { item: number; count: number }[] | null = null;
  for (let i = 0; i < 10 && !drops; i++) drops = m.hurt(id, 2);
  expect(drops && drops.length).toBeTruthy();
  expect(m.get(id)).toBeUndefined();
});

test('peaceful worlds (creative) never spawn hostile mobs', () => {
  const m = new MobSystem(3, { peaceful: true });
  for (let i = 0; i < 400; i++) m.spawnTick([player(500, 50, 500)], flatWorld({}, 0), 'night');
  expect(m.all().some((x) => x.kind === Mob.ShadowMossling)).toBe(false);
});

const ground = (b: Block): BlockQuery => ({ blockAt: (_x, y) => (y < 50 ? b : Block.Air), light: () => 15 });
const spawned = (seed: number, w: BlockQuery, time: 'day' | 'night', peaceful = false) => {
  const m = new MobSystem(seed, { peaceful });
  for (let i = 0; i < 300; i++) m.spawnTick([player(500, 50, 500)], w, time);
  return new Set(m.all().map((x) => x.kind));
};

test('each biome ground has its own gentle creature by day', () => {
  expect(spawned(11, ground(Block.FrostSnow), 'day')).toEqual(new Set([Mob.FrostPuff]));
  expect(spawned(12, ground(Block.RedSandstone), 'day')).toEqual(new Set([Mob.CanyonGecko]));
  expect(spawned(13, ground(Block.Clay), 'day')).toEqual(new Set([Mob.MarshToad]));
});

test('marsh toads also come out at night, even in worlds without monsters', () => {
  const dark: BlockQuery = { blockAt: (_x, y) => (y < 50 ? Block.Clay : Block.Air), light: () => 0 };
  expect(spawned(14, dark, 'night', true).has(Mob.MarshToad)).toBe(true);
  expect(spawned(14, dark, 'night', true).has(Mob.ShadowMossling)).toBe(false);
});

test('the new creatures are gentle', () => {
  for (const k of [Mob.FrostPuff, Mob.CanyonGecko, Mob.MarshToad]) expect(MOBS[k]).toMatchObject({ hostile: false, damage: 0 });
});
