import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globals: true,
    include: ['{shared,client,server,admin,tools}/**/*.test.ts'],
    environment: 'node',
  },
});
