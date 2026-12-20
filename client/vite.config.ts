import { defineConfig, type Plugin } from 'vite';
import { resolve, relative } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { serviceWorkerSource } from './src/pwa/swSource';

/** Writes sw.js with this build's files (public files included, the admin page left out). */
function serviceWorker(): Plugin {
  const pub = resolve(__dirname, 'public');
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = resolve(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  return {
    name: 'cf-service-worker',
    apply: 'build',
    generateBundle(_o, bundle) {
      const built = Object.keys(bundle).filter((f) => !/admin/.test(f) && !f.endsWith('.map'));
      const files = ['./', ...built.filter((f) => f !== 'index.html'), ...walk(pub).map((p) => relative(pub, p).split('\\').join('/'))];
      const version = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(version, files) });
    },
  };
}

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
  plugins: [serviceWorker()],
  server: { fs: { allow: [resolve(__dirname, '..')] } },
  resolve: { alias: { '@shared': resolve(__dirname, '../shared/src') } },
});
