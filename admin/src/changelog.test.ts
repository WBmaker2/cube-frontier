import { describe, it, expect } from 'vitest';
import { CHANGELOG } from './changelog';
import { byDate } from './pages/changelog';

describe('업데이트 내역', () => {
  it('has real dates, newest first, and something in every entry', () => {
    let prev = '9999-99-99';
    for (const e of CHANGELOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(e.date))).toBe(false);
      expect(e.date <= prev).toBe(true);
      prev = e.date;
      expect(e.title.length).toBeGreaterThan(0);
      expect(e.items.length).toBeGreaterThan(0);
      for (const [kind] of e.items) expect(['추가', '개선', '고침', '운영']).toContain(kind);
    }
  });
  it('names each pull request once', () => {
    const prs = CHANGELOG.flatMap((e) => (e.pr ? [e.pr] : []));
    expect(new Set(prs).size).toBe(prs.length);
  });
  it('groups by day, newest day first', () => {
    const days = byDate(CHANGELOG).map(([d]) => d);
    expect(days[0]).toBe(CHANGELOG[0].date);
    expect([...days].sort().reverse()).toEqual(days);
  });
});
