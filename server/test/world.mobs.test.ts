import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';
import { installMobs } from '../src/world/mobSystem';
import { Mob } from '../../shared/src/mobs';
import { countItem } from '../../shared/src/inventory';
import { ItemId } from '../../shared/src/items';

function setup() {
  const w = makeWorld({ mode: 'survival' });
  installInventory(w.core); installSurvival(w.core);
  const mobs = installMobs(w.core);
  return { ...w, mobs };
}
const tick = (w: { advance(ms: number): void; core: any }, ms: number) => { for (let t = 0; t < ms; t += 100) { w.advance(100); w.core.tick(); } };

test('players receive nearby mob poses', () => {
  const w = setup();
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 100, 500.5]);
  w.mobs.add(Mob.FluffSheep, [503.5, 100, 500.5]);
  tick(w, 400);
  expect(a.conn.last(S.Mobs)?.list.some((m) => m.kind === Mob.FluffSheep)).toBe(true);
});

test('hitting a sheep enough times kills it and gives drops', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = [...w.core.players.values()][0];
  w.core.teleport(a.conn.id, [500.5, 100, 500.5]);
  const id = w.mobs.add(Mob.FluffSheep, [502, 100, 500.5]);
  for (let i = 0; i < 10; i++) { w.advance(500); a.send({ t: C.Attack, target: id, kind: 1, slot: 0 }); }
  expect(w.mobs.get(id)).toBeUndefined();
  expect(countItem({ slots: p.inventory }, ItemId.SheepMeat)).toBe(1);
});

test('hostile mob hits reach the player through the world', () => {
  const w = setup();
  const a = join(w.core, 'a');
  const p = [...w.core.players.values()][0];
  w.core.teleport(a.conn.id, [500.5, 100, 500.5]);
  w.mobs.add(Mob.ShadowMossling, [501.2, 100, 500.5]);
  tick(w, 400);
  expect(p.stats.hp).toBeLessThan(10);
});
