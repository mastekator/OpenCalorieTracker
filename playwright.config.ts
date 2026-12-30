import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { ADMIN, WIDTH_ADMIN, WIDTH_TZ } from './e2e/app';
import { PROVIDER_PORT } from './e2e/fake-provider';

// The built server with the built web app, as in production: `pnpm build` first.
const PORT = 3310;
const DATA_DIR = resolve('.e2e-data');

/** Also used by playwright.readme.config.ts. */
export const webServer = {
  // A fresh database each run; the admin comes from env, no setup wizard.
  command: `rm -rf "${DATA_DIR}" && node apps/server/dist/index.js`,
  url: `http://localhost:${PORT}/api/config`,
  reuseExistingServer: false,
  env: {
    DATA_DIR,
    WEB_DIST: resolve('apps/web/dist'),
    PORT: String(PORT),
    HOST: '127.0.0.1',
    // http on localhost: cookies without Secure, the service worker still runs.
    PUBLIC_URL: `http://localhost:${PORT}`,
    AUTH_METHODS: 'password',
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
  },
};

// routes-width.spec.ts fills every screen with long names and switches the language: its own
// server, so the other specs do not see them.
const WIDTH_PORT = 3311;
const WIDTH_DIR = resolve('.e2e-data-width');
const WIDTH_SPEC = 'routes-width.spec.ts';
const widthServer = {
  ...webServer,
  command: `rm -rf "${WIDTH_DIR}" && node apps/server/dist/index.js`,
  url: `http://localhost:${WIDTH_PORT}/api/config`,
  env: {
    ...webServer.env,
    DATA_DIR: WIDTH_DIR,
    PORT: String(WIDTH_PORT),
    PUBLIC_URL: `http://localhost:${WIDTH_PORT}`,
    AUTH_METHODS: 'password,passkey',
    REGISTRATION: 'open',
    ADMIN_EMAIL: WIDTH_ADMIN.email,
    ADMIN_PASSWORD: WIDTH_ADMIN.password,
    TZ: WIDTH_TZ,
  },
};

// ai-limit.spec.ts sends the server to a fake AI provider: the AI state is one for the whole
// server, so it has its own.
const AI_LIMIT_PORT = 3312;
const AI_LIMIT_DIR = resolve('.e2e-data-ai-limit');
const AI_LIMIT_SPEC = 'ai-limit.spec.ts';
const aiLimitServer = {
  ...webServer,
  command: `rm -rf "${AI_LIMIT_DIR}" && node apps/server/dist/index.js`,
  url: `http://localhost:${AI_LIMIT_PORT}/api/config`,
  env: {
    ...webServer.env,
    DATA_DIR: AI_LIMIT_DIR,
    PORT: String(AI_LIMIT_PORT),
    PUBLIC_URL: `http://localhost:${AI_LIMIT_PORT}`,
    AI_PROVIDER: 'openai-compatible',
    AI_MODEL: 'fake',
    AI_BASE_URL: `http://127.0.0.1:${PROVIDER_PORT}/v1`,
  },
};

// README screenshots, the demo and the Storybook stories run through their own configs.
const NOT_HERE = [
  'readme/**',
  'demo.spec.ts',
  'stories.spec.ts',
  'range-picker.spec.ts',
  'edit-scroll.spec.ts',
];

export default defineConfig({
  testDir: 'e2e',
  testIgnore: NOT_HERE,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: [...NOT_HERE, WIDTH_SPEC, AI_LIMIT_SPEC],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'webkit',
      testIgnore: [...NOT_HERE, WIDTH_SPEC, AI_LIMIT_SPEC],
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'width',
      testMatch: WIDTH_SPEC,
      use: {
        ...devices['Desktop Safari'],
        baseURL: `http://localhost:${WIDTH_PORT}`,
        timezoneId: WIDTH_TZ,
      },
    },
    {
      name: 'ai-limit',
      testMatch: AI_LIMIT_SPEC,
      // One provider port, --repeat-each included.
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${AI_LIMIT_PORT}`,
      },
    },
  ],
  webServer: [webServer, widthServer, aiLimitServer],
});
