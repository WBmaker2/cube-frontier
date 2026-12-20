import { makeWorld, join } from './helpers';
import { C, S } from '../../shared/src/protocol';
import { Block } from '../../shared/src/blocks';
import { installSigns } from '../src/world/signSystem';
import { installInventory } from '../src/world/inventorySystem';

function setup() {
  const w = makeWorld({ mode: 'creative' });
  installInventory(w.core);
  const signs = installSigns(w.core, { bannedWords: () => ['바보'] });
  return { ...w, signs };
}

test('words on a sign reach everyone, are masked like chat, kept, and vanish with the block', () => {
  const w = setup();
  const a = join(w.core, 'owner'), b = join(w.core, 'b');
  w.core.setBlock(500, 70, 500, Block.Sign);
  w.core.teleport(a.conn.id, [500.5, 70, 502.5]);
  a.send({ t: C.SignText, x: 500, y: 70, z: 500, text: '  우리 바보 집  ' });
  expect(b.conn.last(S.Signs)!.list).toEqual([{ x: 500, y: 70, z: 500, text: '우리 ♡♡ 집' }]);
  w.core.hooks.onFlush!();
  expect(JSON.parse(w.persist.meta('signs')!)['500,70,500']).toMatch(/^우리/);
  const c = join(w.core, 'late');
  expect(c.conn.last(S.Signs)!.list).toHaveLength(1);
  w.advance(5000);
  w.core.teleport(b.conn.id, [500.5, 71, 502.5]);
  b.send({ t: C.BlockReq, op: 0, x: 500, y: 70, z: 500, block: 0, slot: 0 });
  expect(a.conn.last(S.Signs)!.list).toEqual([{ x: 500, y: 70, z: 500, text: '' }]);
  expect(w.signs.all().size).toBe(0);
});

test('only real signs within reach, no links, one edit a second', () => {
  const w = setup();
  const a = join(w.core, 'owner');
  w.core.setBlock(500, 70, 500, Block.Sign);
  w.core.teleport(a.conn.id, [520.5, 70, 520.5]);
  a.send({ t: C.SignText, x: 500, y: 70, z: 500, text: '멀리서' });
  expect(w.signs.all().size).toBe(0);
  w.core.teleport(a.conn.id, [500.5, 70, 502.5]);
  a.send({ t: C.SignText, x: 501, y: 70, z: 500, text: '돌에다' });
  expect(w.signs.all().size).toBe(0);
  a.send({ t: C.SignText, x: 500, y: 70, z: 500, text: 'http://example.com' });
  expect(w.signs.all().size).toBe(0);
  w.advance(1100);
  a.send({ t: C.SignText, x: 500, y: 70, z: 500, text: '첫째' });
  a.send({ t: C.SignText, x: 500, y: 70, z: 500, text: '둘째' });
  expect(w.signs.all().get('500,70,500')).toBe('첫째');
});
