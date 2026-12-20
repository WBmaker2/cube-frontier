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

describe('Hud hotbar labels', () => {
  it('numbers the slots, names them for screen readers and shows the held item name when the choice changes', () => {
    const hud = new Hud(document.body, atlas);
    hud.setHotbar([{ item: 1, count: 3 }, { item: 3, count: 1 }, null], 0);
    const slots = hud.root.querySelectorAll('.slot');
    expect(slots[0].querySelector('.num')!.textContent).toBe('1');
    expect(slots[0].getAttribute('aria-label')).toBe('1번 칸: 흙 3개');
    expect(slots[2].getAttribute('aria-label')).toBe('3번 칸 비어 있음');
    const label = hud.root.querySelector('.item-name')!;
    expect(label.classList.contains('on')).toBe(false); // first draw: no pop-up
    hud.setHotbar([{ item: 1, count: 3 }, { item: 3, count: 1 }, null], 1);
    expect(label.textContent).toBe('회암');
    expect(label.classList.contains('on')).toBe(true);
    hud.destroy();
  });

  it('hides the hp bars in creative and only redraws the corner text when it changes', () => {
    const hud = new Hud(document.body, atlas);
    hud.setBarsWanted(false);
    expect((hud.root.querySelector('.bars') as HTMLElement).hidden).toBe(true);
    hud.setInfo(['a'], 1000);
    const first = hud.root.querySelector('.info')!.firstChild;
    hud.setInfo(['a'], 2000);
    expect(hud.root.querySelector('.info')!.firstChild).toBe(first);
    hud.setInfo(['b'], 2100); // too soon
    expect(hud.root.querySelector('.info')!.textContent).toBe('a');
    hud.setInfo(['b'], 2300);
    expect(hud.root.querySelector('.info')!.textContent).toBe('b');
    hud.destroy();
  });
});
