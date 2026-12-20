// @vitest-environment happy-dom
import { SignLabels, SIGN_VIEW } from './signLabels';

test('signs get a label that shows only nearby and goes away with empty text', () => {
  const s = new SignLabels();
  s.apply([{ x: 10, y: 60, z: 10, text: '도서관' }, { x: 40, y: 60, z: 40, text: '운동장' }]);
  expect(s.group.children).toHaveLength(2);
  expect(s.textAt(10, 60, 10)).toBe('도서관');
  s.update([10, 61, 12]);
  expect(s.group.children.map((c) => c.visible)).toEqual([true, false]);
  s.update([40, 61, 40 + SIGN_VIEW + 5]);
  expect(s.group.children.every((c) => !c.visible)).toBe(true);
  s.apply([{ x: 10, y: 60, z: 10, text: '' }]);
  expect(s.group.children).toHaveLength(1);
  expect(s.textAt(10, 60, 10)).toBe('');
});
