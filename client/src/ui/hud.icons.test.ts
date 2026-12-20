import { iconTile } from '../render/tiles';
import { Block } from '@shared/blocks';

test('items above 255 use item_<id> tiles; blocks use their side tile', () => {
  expect(iconTile(256)).toBe('item_256');
  expect(iconTile(345)).toBe('item_345');
  expect(iconTile(Block.Glass)).toBe('glass');
});
