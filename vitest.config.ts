import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, 'shared/src') } },
  test: {
    globals: true,
    include: ['{shared,client,server,admin,tools}/**/*.test.ts'],
    environment: 'node',
  },
});
