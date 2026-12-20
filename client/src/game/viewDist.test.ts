import { nextViewDist } from './game';

test('slow frames shrink the view (not below 2) and reset the good streak', () => {
  expect(nextViewDist(20, 4, 4, 6, 3)).toEqual({ view: 3, goodFor: 0 });
  expect(nextViewDist(20, 2, 4, 0, 3)).toEqual({ view: 2, goodFor: 0 });
});

test('after 10 s of 50+ fps the view grows back one step, never past the setting', () => {
  let r = { view: 2, goodFor: 0 };
  for (let i = 0; i < 3; i++) r = nextViewDist(60, r.view, 4, r.goodFor, 3);
  expect(r).toEqual({ view: 2, goodFor: 9 });
  r = nextViewDist(60, r.view, 4, r.goodFor, 3);
  expect(r).toEqual({ view: 3, goodFor: 0 });
  expect(nextViewDist(60, 4, 4, 0, 3)).toEqual({ view: 4, goodFor: 0 });
  expect(nextViewDist(40, 3, 4, 9, 3)).toEqual({ view: 3, goodFor: 0 });
});

test('screenshot files are named by local date and time', async () => {
  const { screenshotName } = await import('./game');
  expect(screenshotName(new Date(2026, 11, 20, 9, 5, 7))).toBe('큐브프런티어-2026-12-20-090507.png');
});
