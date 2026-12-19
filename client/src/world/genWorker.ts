import { generateSub } from '@shared/worldgen';
self.onmessage = (e: MessageEvent<{ id: number; seed: number; cx: number; cy: number; cz: number }>) => {
  const { id, seed, cx, cy, cz } = e.data;
  const data = generateSub(seed, cx, cy, cz);
  (self as unknown as Worker).postMessage({ id, data }, [data.buffer]);
};
