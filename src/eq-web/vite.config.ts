import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Demo-U2 (D-581): the prototype BUILD is the static management demo on GitHub Pages. It is served under a sub-path (default
 * /EQ_MAINTENANCE/, the Pages project path; EQ_DEMO_BASE overrides it), so the router base follows that path, index.html and a 404.html
 * copy of the entry make deep links work, and the demo data sit beside it (demo-data/, copied by tools/demo/refresh.ps1). Production and
 * host builds never take this branch.
 */
function demoBase(): string {
  const raw = process.env.EQ_DEMO_BASE ?? '/EQ_MAINTENANCE/';
  if (!/^\/[A-Za-z0-9._\-/]*$/.test(raw) || raw.includes('..') || raw.includes('//')) throw new Error('EQ_DEMO_BASE must be a path such as /EQ_MAINTENANCE/');
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function demoPagesPlugin(base: string): Plugin {
  const basePath = base.replace(/\/$/, '');
  return {
    name: 'eq-demo-pages',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/src/app/paths.ts')) return null;
      const line = /export const BASE_PATH = ['"]\/eq-maintenance['"];/;
      if (!line.test(code)) throw new Error('eq-demo-pages: BASE_PATH line not found in src/app/paths.ts');
      return { code: code.replace(line, `export const BASE_PATH = ${JSON.stringify(basePath)};`), map: null };
    },
    writeBundle(options, bundle) {
      if (!options.dir || !('prototype.html' in bundle)) return;
      copyFileSync(resolve(options.dir, 'prototype.html'), resolve(options.dir, 'index.html'));
      copyFileSync(resolve(options.dir, 'prototype.html'), resolve(options.dir, '404.html'));
    },
  };
}

// The SPA lives under /eq-maintenance (fixed technical path base). In development the EQ host listens on 5310 and this
// dev server on 5311; only /eq-maintenance/api and /eq-maintenance/health are proxied to the host (never /internal). Nothing is exposed beyond loopback.
export default defineConfig(({ mode, command }) => ({
  base: mode === 'prototype' && command === 'build' ? demoBase() : '/eq-maintenance/',
  plugins: [
    react(),
    ...(mode === 'prototype' && command === 'build' ? [demoPagesPlugin(demoBase())] : []),
    {
      // Prototype dev server only: deep links under /eq-maintenance open the prototype entry instead of index.html.
      name: 'eq-prototype-entry',
      configureServer(server) {
        if (mode !== 'prototype') return;
        server.middlewares.use((req, _res, next) => {
          const url = req.url ?? '';
          const path = url.split('?')[0] ?? '';
          const last = path.slice(path.lastIndexOf('/') + 1);
          if (path.startsWith('/eq-maintenance') && !last.includes('.') && !path.startsWith('/eq-maintenance/api') && (req.headers.accept ?? '').includes('text/html')) {
            req.url = '/eq-maintenance/prototype.html';
          }
          next();
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5311,
    strictPort: true,
    proxy: {
      '/eq-maintenance/api': { target: 'http://127.0.0.1:5310', changeOrigin: false },
      // P05: the Portal launcher probes /eq-maintenance/health/live before opening EQ; it must reach the host, not the SPA.
      '/eq-maintenance/health': { target: 'http://127.0.0.1:5310', changeOrigin: false },
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      // The prototype build has its own entry; the production entry never imports anything under /prototype (D-21).
      input: mode === 'prototype' ? 'prototype.html' : 'index.html',
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'prototype/**/*.test.{ts,tsx}'],
    globals: false,
    // react-router ships ESM and CJS builds; inline it so the test run uses a single copy (one router context).
    server: { deps: { inline: [/react-router/] } },
  },
}));
