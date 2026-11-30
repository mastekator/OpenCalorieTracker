import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// The live demo as the site serves it: `pnpm --filter @oct/web build:demo` first.
const PORT = 4179;

export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: 'demo.spec.ts',
  use: {
    ...base.use,
    // vite preview serves dist-demo under the site's demo path.
    baseURL: `http://localhost:${PORT}/OpenCalorieTracker/demo/`,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @oct/web exec vite preview --mode demo --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/OpenCalorieTracker/demo/`,
    reuseExistingServer: false,
  },
});
