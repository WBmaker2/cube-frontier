// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { Hud } from './hud';

const atlas = { meta: { tiles: {} } as any, image: new ImageData(16, 16) };

describe('Hud air bar', () => {
  it('is hidden at full air and shown with the right width under water', () => {
    const hud = new Hud(document.body, atlas);
    const bar = hud.root.querySelector('.bar.air') as HTMLElement;
    expect(bar.hidden).toBe(true);
    hud.setStats(10, 10, 4);
    expect(bar.hidden).toBe(false);
    expect((bar.firstChild as HTMLElement).style.width).toBe('40%');
    hud.setStats(10, 10, 10);
    expect(bar.hidden).toBe(true);
    hud.destroy();
  });
});

describe('Hud hotbar taps', () => {
  it('reports the tapped slot', () => {
    const hud = new Hud(document.body, atlas);
    const picked: number[] = [];
    hud.onSelect = (i) => picked.push(i);
    hud.setHotbar([null, null, null, null], 0);
    hud.root.querySelectorAll('.slot')[2].dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(picked).toEqual([2]);
    hud.destroy();
  });
});
