import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The SPA lives under /eq-maintenance (fixed technical path base). In development the EQ host listens on 5310 and this
// dev server on 5311; only /eq-maintenance/api and /eq-maintenance/health are proxied to the host (never /internal). Nothing is exposed beyond loopback.
export default defineConfig(({ mode }) => ({
  base: '/eq-maintenance/',
  plugins: [
    react(),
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
    include: ['src/**/*.test.{ts,tsx}'],
    globals: false,
    // react-router ships ESM and CJS builds; inline it so the test run uses a single copy (one router context).
    server: { deps: { inline: [/react-router/] } },
  },
}));
