import * as THREE from 'three';
import { celestialAngle, skyFor } from './sky';
import { SkyDecor, CLOUD_Y, MAX_CLOUDS } from './skyDecor';

test('the sun rises in the east at dawn, is overhead at noon, and the moon follows the same path at night', () => {
  expect(celestialAngle('day', 0)).toBe(0);
  expect(celestialAngle('day', 0.5)).toBeCloseTo(Math.PI / 2);
  expect(celestialAngle('night', 0.5)).toBeCloseTo((3 * Math.PI) / 2);
});

test('clouds float high, drift, and hide when effects are off', () => {
  const d = new SkyDecor();
  const cam = new THREE.Vector3(500, 60, 500);
  const sky = skyFor('day', 0.5);
  d.update(cam, 'day', 0.5, 0, sky.color, sky.daylight);
  expect(d.clouds.count).toBeGreaterThan(0);
  expect(d.clouds.count).toBeLessThanOrEqual(MAX_CLOUDS);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  d.clouds.getMatrixAt(0, m); p.setFromMatrixPosition(m);
  expect(p.y).toBe(CLOUD_Y);
  const x0 = p.x;
  d.update(cam, 'day', 0.5, 10_000, sky.color, sky.daylight);
  d.clouds.getMatrixAt(0, m); p.setFromMatrixPosition(m);
  expect(p.x).not.toBe(x0);
  d.setClouds(false);
  expect(d.clouds.visible).toBe(false);
  d.dispose();
});

test('the sun is up by day and the moon by night', () => {
  const d = new SkyDecor();
  const cam = new THREE.Vector3(0, 60, 0), c = new THREE.Color();
  d.update(cam, 'day', 0.5, 0, c, 1);
  expect(d.sun.visible).toBe(true); expect(d.moon.visible).toBe(false);
  d.update(cam, 'night', 0.5, 0, c, 0.1);
  expect(d.sun.visible).toBe(false); expect(d.moon.visible).toBe(true);
  expect(d.moon.position.y).toBeGreaterThan(cam.y);
});
