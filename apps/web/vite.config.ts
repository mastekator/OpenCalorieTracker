/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import server from '../server/package.json' with { type: 'json' };
import { SAMPLES } from './src/demo/samples';

/**
 * The demo's «Your browser isn't supported» (design OCT-204): shown without JavaScript or without
 * modules, instead of a blank page. Later crashes are the ErrorBoundary's (ADR-0043 §5).
 */
const unsupported = (
  site: string,
) => `<div id="unsupported" class="unsupported" hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 13l6 4M15 13l-6 4"/></svg>
      <h1>Your browser isn't supported</h1>
      <p>The demo needs a recent Safari, Chrome, Firefox or Edge with JavaScript on.</p>
      <a href="${site}">Back to site</a>
    </div>
    <style>
      .unsupported { display: grid; place-content: center; gap: var(--space-3); min-height: 100dvh; padding: var(--space-8); text-align: center; }
      .unsupported[hidden] { display: none; }
      .unsupported svg { width: var(--space-12); height: var(--space-12); margin: 0 auto; color: var(--color-text-secondary); }
      .unsupported h1 { margin: 0; font-size: var(--text-title-size); line-height: var(--text-title-lh); }
      .unsupported p { margin: 0; color: var(--color-text-secondary); font-size: var(--text-subhead-size); }
      .unsupported a { justify-self: center; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-accent-soft); color: var(--color-accent); font-weight: 600; text-decoration: none; }
    </style>
    <noscript><style>.unsupported[hidden] { display: grid; }</style></noscript>
    <script nomodule>document.getElementById('unsupported').hidden = false;</script>
    `;
// Light --theme-color in src/styles/tokens.css (design OCT-25 §1).
const THEME_COLOR = '#F8FAF9';

// `vite build --mode demo` (ADR-0043 §2): the app under the site path, its server in the browser.
// `vite build --mode native` (ADR-0048 §1): the app's web layer, no service worker and no manifest.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  const native = mode === 'native';
  const base = demo
    ? (process.env.SITE_BASE ?? '/OpenCalorieTracker/') + 'demo/'
    : '/';
  return {
    base,
    build: demo
      ? { outDir: 'dist-demo' }
      : native
        ? { outDir: 'dist-native' }
        : {},
    resolve: native
      ? {
          alias: {
            'virtual:pwa-register': fileURLToPath(
              new URL('./src/native/register-sw.ts', import.meta.url),
            ),
          },
        }
      : {},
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
      demo && {
        name: 'demo-unsupported',
        transformIndexHtml: (html: string) =>
          html.replace(
            '<div id="root">',
            `${unsupported(`${base}../`)}<div id="root">`,
          ),
      },
      // The background sender of the app, next to its web layer (ADR-0048 §5).
      native && {
        name: 'native-runner',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'runner.js',
            source: readFileSync(
              new URL('../mobile/runner/outbox.js', import.meta.url),
            ),
          });
        },
      },
      // The sample photos at demo/<file>, where demoPhotoUrl looks (ADR-0043 §3); the normal build has none.
      demo && {
        name: 'demo-samples',
        generateBundle() {
          for (const { file } of SAMPLES)
            this.emitFile({
              type: 'asset',
              fileName: `demo/${file}`,
              source: readFileSync(
                new URL(`../server/test-photos/${file}`, import.meta.url),
              ),
            });
        },
      },
      // ADR-0012: precache the whole shell, API stays network-only except photo thumbnails.
      !native &&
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
                  {
                    src: 'pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                  },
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
            // The link preview picture is for messengers, not for the app.
            globIgnores: ['**/apple-splash-*', '**/og.png'],
            navigateFallback: `${base}index.html`,
            navigateFallbackDenylist: [
              /^\/api\//,
              /^\/oauth\//,
              /^\/\.well-known\//,
            ],
            // The demo has no /api/photos: its photos are in the build or in IndexedDB.
            runtimeCaching: demo
              ? []
              : [
                  {
                    // Thumbnails only (ADR-0008); ?size=full and a waiting offer's photo are never cached.
                    urlPattern: ({ url, sameOrigin }) =>
                      sameOrigin &&
                      /^\/api\/photos\/[^/]+$/.test(url.pathname) &&
                      url.searchParams.get('size') !== 'full' &&
                      !url.searchParams.has('offer'),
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
