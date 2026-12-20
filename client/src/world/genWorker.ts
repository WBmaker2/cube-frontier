import { generateSub, type Template } from '@shared/worldgen';
self.onmessage = (e: MessageEvent<{ id: number; seed: number; cx: number; cy: number; cz: number; template?: Template }>) => {
  const { id, seed, cx, cy, cz, template } = e.data;
  const data = generateSub(seed, cx, cy, cz, template);
  (self as unknown as Worker).postMessage({ id, data }, [data.buffer]);
};
