import { describe, it, expect } from 'vitest';
import { DEFAULT_KEYS } from '../player/input';
import { helpSections } from './helpPanel';

const text = (s: ReturnType<typeof helpSections>) => s.map((x) => x.title + x.rows.flat().join(' ')).join('\n');

describe('help card', () => {
  it('explains the bars, the minimap and how to set a block down', () => {
    const t = text(helpSections({ keys: DEFAULT_KEYS, touch: false, drag: false, creative: false }));
    expect(t).toContain('빨간 막대'); expect(t).toContain('노란 막대'); expect(t).toContain('미니맵');
    expect(t).toContain('오른쪽 클릭'); expect(t).toContain('공방 모루');
  });
  it('uses the player\'s own keys', () => {
    const t = text(helpSections({ keys: { ...DEFAULT_KEYS, inventory: 'KeyI' }, touch: false, drag: false, creative: false }));
    expect(t).toMatch(/\bI\b/);
  });
  it('speaks of taps on touch screens and skips survival steps in creative', () => {
    const t = text(helpSections({ keys: DEFAULT_KEYS, touch: true, drag: false, creative: true }));
    expect(t).toContain('짧게 톡');
    expect(t).not.toContain('처음 할 일');
  });
});
