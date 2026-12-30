import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Every Storybook story at 320px, and the period calendar and the meal edit screen in WebKit too:
// `pnpm --filter @oct/web build-storybook` first.
const PORT = 4180;
const WEBKIT_SPECS = ['range-picker.spec.ts', 'edit-scroll.spec.ts'];

export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: ['stories.spec.ts', ...WEBKIT_SPECS],
  fullyParallel: true,
  // The pages mostly wait for their stories: more than one per core.
  workers: process.env.CI ? 4 : undefined,
  use: {
    ...base.use,
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'webkit',
      testMatch: WEBKIT_SPECS,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: `pnpm --filter @oct/web exec vite preview --outDir storybook-static --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/index.json`,
    reuseExistingServer: false,
  },
});
