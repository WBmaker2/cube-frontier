import { makeWorld, join } from './helpers';
import { C } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { Tier, toolItem, daggerItem, mineTimeMs } from '../../shared/src/items';
import { installInventory } from '../src/world/inventorySystem';
import { installSurvival } from '../src/world/survivalSystem';

function setup(mode: 'survival' | 'creative' = 'survival', pvp = false) {
  const w = makeWorld({ mode, pvp });
  installInventory(w.core); installSurvival(w.core);
  for (let x = 498; x <= 503; x++) for (let y = 60; y <= 63; y++) w.core.setBlock(x, y, 500, Block.Greystone);
  const a = join(w.core, 'a');
  w.core.teleport(a.conn.id, [500.5, 61, 502.5]);
  const p = [...w.core.players.values()][0];
  const breakAt = (x: number, y = 61, slot = 0) => a.send({ t: C.BlockReq, op: 0, x, y, z: 500, block: 0, slot });
  return { w, a, p, breakAt };
}

test('breaking faster than the mining time is refused', () => {
  const { w, breakAt } = setup();
  const need = mineTimeMs(Block.Greystone, null); // 2 s with bare hands
  breakAt(500);
  expect(w.core.blockAt(500, 61, 500)).toBe(Block.Air);
  w.advance(100); breakAt(501);
  expect(w.core.blockAt(501, 61, 500)).toBe(Block.Greystone);
  w.advance(need); breakAt(501);
  expect(w.core.blockAt(501, 61, 500)).toBe(Block.Air);
});

test('a matching tool shortens the wait', () => {
  const { w, p, breakAt } = setup();
  p.inventory[0] = { item: toolItem('hammer', Tier.Iron), count: 1, durability: 260 };
  breakAt(500);
  w.advance(mineTimeMs(Block.Greystone, toolItem('hammer', Tier.Iron)));
  breakAt(501);
  expect(w.core.blockAt(501, 61, 500)).toBe(Block.Air);
});

test('creative breaks instantly', () => {
  const { w, breakAt } = setup('creative');
  breakAt(500); w.advance(50); breakAt(501);
  expect(w.core.blockAt(501, 61, 500)).toBe(Block.Air);
});

test('tools lose one durability per block and break at zero', () => {
  const { w, p, breakAt } = setup();
  p.inventory[0] = { item: toolItem('hammer', Tier.Wood), count: 1, durability: 2 };
  breakAt(500);
  expect(p.inventory[0]?.durability).toBe(1);
  w.advance(5000); breakAt(501);
  expect(p.inventory[0]).toBeNull();
});

test('weapons lose durability when they hit a player', () => {
  const { w, a, p } = setup('survival', true);
  const b = join(w.core, 'b');
  w.core.teleport(b.conn.id, [501.5, 61, 502.5]);
  p.inventory[0] = { item: daggerItem(Tier.Copper), count: 1, durability: 10 };
  w.advance(1000);
  a.send({ t: C.Attack, kind: 0, target: w.core.slotOf(b.conn.id)!, slot: 0 });
  expect(p.inventory[0]?.durability).toBe(9);
});
