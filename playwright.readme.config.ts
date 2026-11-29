import { defineConfig } from '@playwright/test';
import base from './playwright.config';
import { DEMO } from './e2e/readme/demo';

// README screenshots on the e2e server: `pnpm build && pnpm readme:screens`.
export default defineConfig({
  ...base,
  testDir: 'e2e/readme',
  testIgnore: undefined,
  retries: 0,
  reporter: 'list',
  webServer: {
    ...base.webServer,
    env: {
      ...base.webServer.env,
      ADMIN_EMAIL: DEMO.email,
      ADMIN_PASSWORD: DEMO.password,
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
