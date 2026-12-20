import { serviceWorkerSource } from './swSource';

test('the worker names its cache after the build and lists the files to keep offline', () => {
  const src = serviceWorkerSource('abc123', ['./', 'assets/index-1.js', 'assets/atlas.png']);
  expect(src).toContain("const CACHE = 'cf-abc123';");
  expect(src).toContain('"assets/index-1.js"');
  expect(() => new Function(src)).not.toThrow(); // valid JavaScript
});
