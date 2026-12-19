// @vitest-environment happy-dom
import { ClassroomUi } from './classroomUi';

test('goal bar shows progress and hides when there is no goal', () => {
  const root = document.createElement('div');
  const ui = new ClassroomUi(root);
  const bar = root.querySelector('.goal') as HTMLElement;
  expect(bar.hidden).toBe(true);
  ui.setGoal({ text: '유리 30개 놓기', have: 12, need: 30 });
  expect(bar.hidden).toBe(false);
  expect(bar.textContent).toContain('유리 30개 놓기 (12/30)');
  expect((bar.querySelector('i') as HTMLElement).style.width).toBe('40%');
  ui.setGoal({ text: '', have: 0, need: 0 });
  expect(bar.hidden).toBe(true);
});

test('notice and pause banners use text, not HTML', () => {
  const root = document.createElement('div');
  const ui = new ClassroomUi(root);
  ui.notice('<b>모여요</b>');
  const n = root.querySelector('.banner.notice') as HTMLElement;
  expect(n.hidden).toBe(false);
  expect(root.querySelector('b')).toBeNull();
  expect(n.textContent).toContain('<b>모여요</b>');
  ui.setPaused(true);
  expect((root.querySelector('.banner.pause') as HTMLElement).hidden).toBe(false);
});

test('journal panel lists found entries by title and hides the rest', () => {
  const root = document.createElement('div');
  const opened: boolean[] = [];
  const ui = new ClassroomUi(root, (o) => opened.push(o));
  ui.setJournal(['first_break']);
  ui.toggleJournal();
  expect(ui.journalOpen).toBe(true);
  expect(root.textContent).toContain('1 / 10개');
  expect(root.textContent).toContain('✔ 첫 블록');
  expect(root.querySelectorAll('.jentry.got')).toHaveLength(1);
  ui.toggleJournal();
  expect(opened).toEqual([true, false]);
});
