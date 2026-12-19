import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// GitHub Pages serves from /<repo>/ — set BASE_PATH in CI.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  root: resolve(__dirname),
  publicDir: resolve(__dirname, 'public'),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
      },
    },
  },
  worker: { format: 'es' },
  server: { fs: { allow: [resolve(__dirname, '..')] } },
  resolve: { alias: { '@shared': resolve(__dirname, '../shared/src') } },
});
