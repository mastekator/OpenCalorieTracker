/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import server from '../server/package.json' with { type: 'json' };

// Light --theme-color in src/styles/tokens.css (design OCT-25 §1).
const THEME_COLOR = '#F8FAF9';

// `vite build --mode demo` (ADR-0043 §2): the app under the site path, its server in the browser.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  const base = demo
    ? (process.env.SITE_BASE ?? '/OpenCalorieTracker/') + 'demo/'
    : '/';
  return {
    base,
    build: demo ? { outDir: 'dist-demo' } : {},
    define: {
      // One version for the app, the same one /api/health reports.
      __APP_VERSION__: JSON.stringify(server.version),
      // The release day, set by the release workflow; a local build gets today.
      __BUILD_DATE__: JSON.stringify(
        process.env.RELEASE_DATE ?? new Date().toISOString().slice(0, 10),
      ),
    },
    plugins: [
      react(),
      // ADR-0012: precache the whole shell, API stays network-only except photo thumbnails.
      VitePWA({
        strategies: 'generateSW',
        registerType: 'prompt',
        injectRegister: false,
        includeManifestIcons: false,
        scope: base,
        // No install from the demo (AC-4.5): no <link rel=manifest>.
        manifest: demo
          ? false
          : {
              name: 'OpenCalorieTracker',
              short_name: 'OpenCalorie',
              display: 'standalone',
              start_url: base,
              scope: base,
              background_color: THEME_COLOR,
              theme_color: THEME_COLOR,
              icons: [
                { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
                // Same full-bleed master: its content fits the 80% safe zone (icon.svg).
                {
                  src: 'pwa-512x512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
              ],
            },
        workbox: {
          // The demo's sample photos are jpg and must work offline.
          globPatterns: [
            `**/*.{js,css,html,svg,png,ico,woff2${demo ? ',jpg' : ''}}`,
          ],
          // iOS reads splash screens at launch from the network/HTTP cache, not via the SW.
          globIgnores: ['**/apple-splash-*'],
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/^\/api\//],
          // The demo has no /api/photos: its photos are in the build or in IndexedDB.
          runtimeCaching: demo
            ? []
            : [
                {
                  // Thumbnails only (ADR-0008); ?size=full is never cached.
                  urlPattern: ({ url, sameOrigin }) =>
                    sameOrigin &&
                    /^\/api\/photos\/[^/]+$/.test(url.pathname) &&
                    url.searchParams.get('size') !== 'full',
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'thumbs-v1',
                    cacheableResponse: { statuses: [200] },
                  },
                },
              ],
        },
      }),
    ],
    server: {
      // Dev only: forward API calls to the local server (apps/server, PORT default 3000).
      proxy: { '/api': `http://localhost:${process.env.PORT ?? 3000}` },
    },
    test: {
      name: 'web',
      environment: 'jsdom',
      setupFiles: ['src/test-setup.ts'],
      // Lets tests import tokens.css?raw and Splash.css?raw (Vitest blanks CSS by default).
      css: { include: [/tokens\.css/, /Splash\.css/] },
    },
  };
});
