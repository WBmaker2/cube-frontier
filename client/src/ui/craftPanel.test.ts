// @vitest-environment happy-dom
import { renderCraftList } from './craftPanel';
import { Block } from '@shared/blocks';
import { ItemId } from '@shared/items';

const slots = () => { const s: any[] = Array(36).fill(null); s[0] = { item: Block.SilverBirchLog, count: 2 }; return s; };

test('shows only craftable recipes and crafts on click', () => {
  const crafted: string[] = [];
  const el = renderCraftList(slots(), [], (id) => crafted.push(id));
  const buttons = [...el.querySelectorAll('button')];
  expect(buttons.map((b) => b.dataset.recipe)).toEqual(['silverbirch_plank']);
  expect(buttons[0].textContent).toContain('은빛자작');
  buttons[0].click();
  expect(crafted).toEqual(['silverbirch_plank']);
});

test('tells the player when nothing can be made and which station would help', () => {
  const s: any[] = Array(36).fill(null); s[0] = { item: Block.SilverBirchPlank, count: 9 }; s[1] = { item: ItemId.Stick, count: 4 };
  const el = renderCraftList(s, [], () => {});
  expect(el.textContent).toContain('공방 모루');
  const near = renderCraftList(s, ['anvil'], () => {});
  expect([...near.querySelectorAll('button')].some((b) => b.dataset.recipe === 'hammer_wood_silverbirch')).toBe(true);
});
