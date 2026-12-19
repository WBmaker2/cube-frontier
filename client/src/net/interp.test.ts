import { Interp } from './interp';
test('interpolates halfway between two samples 100 ms in the past', () => {
  const i = new Interp();
  i.push(1000, { x: 0, y: 0, z: 0, yaw: 0 });
  i.push(1100, { x: 10, y: 0, z: 0, yaw: 1 });
  const p = i.at(1150); // render time = 1050
  expect(p!.x).toBeCloseTo(5); expect(p!.yaw).toBeCloseTo(0.5);
});
test('clamps to the newest sample when render time is past it', () => {
  const i = new Interp(); i.push(0, { x: 1, y: 1, z: 1, yaw: 0 });
  expect(i.at(5000)!.x).toBe(1);
});
test('yaw interpolates along the short way around', () => {
  const i = new Interp();
  i.push(0, { x: 0, y: 0, z: 0, yaw: 3.1 }); i.push(100, { x: 0, y: 0, z: 0, yaw: -3.1 });
  const y = i.at(150)!.yaw;
  expect(Math.abs(Math.abs(y) - Math.PI)).toBeLessThan(0.05);
});
