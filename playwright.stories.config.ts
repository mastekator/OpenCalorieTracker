import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Every Storybook story at 320px: `pnpm --filter @oct/web build-storybook` first.
const PORT = 4180;

export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: 'stories.spec.ts',
  fullyParallel: true,
  // The pages mostly wait for their stories: more than one per core.
  workers: process.env.CI ? 4 : undefined,
  use: {
    ...base.use,
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @oct/web exec vite preview --outDir storybook-static --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/index.json`,
    reuseExistingServer: false,
  },
});
