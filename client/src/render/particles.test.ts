import * as THREE from 'three';
import { Particles, cellColor } from './particles';

test('a burst makes crumbs that fall and are gone after 0.6 s', () => {
  const p = new Particles(160);
  p.burst([10.5, 40.5, 10.5], new THREE.Color(0x886644), 8);
  expect(p.alive()).toBe(8);
  p.update(300);
  expect(p.alive()).toBe(8);
  p.update(400);
  expect(p.alive()).toBe(0);
  expect(p.mesh.count).toBe(0);
});

test('crumbs fall under gravity', () => {
  const p = new Particles(4);
  p.burst([0, 50, 0], new THREE.Color(1, 1, 1), 1);
  const y = () => { const m = new THREE.Matrix4(); p.mesh.getMatrixAt(0, m); return new THREE.Vector3().setFromMatrixPosition(m).y; };
  p.update(16); const y1 = y();
  p.update(500); expect(y()).toBeLessThan(y1);
});

test('never more than the cap: the oldest crumbs are reused', () => {
  const p = new Particles(160);
  for (let i = 0; i < 25; i++) p.burst([0, 50, 0], new THREE.Color(1, 0, 0), 8);
  expect(p.alive()).toBe(160);
});

test('effects off makes no crumbs', () => {
  const p = new Particles(160);
  p.setEnabled(false);
  p.burst([0, 50, 0], new THREE.Color(1, 0, 0), 8);
  expect(p.alive()).toBe(0);
});

test('a tile average colour is read from the RGBA averages by atlas cell', () => {
  const avg = new Uint8Array(4 * 4 * 4); // 4×4 cells
  avg.set([255, 0, 0, 255], (1 * 4 + 2) * 4); // cell (col 2, row 1)
  expect(cellColor(avg, 4, [2, 1]).getHex()).toBe(0xff0000);
  expect(cellColor(null, 4, [2, 1]).getHex()).toBe(0x808080);
});
