import { resolve } from 'node:path';
import base, { webServer } from './playwright.config';
const port = process.env.LANE_PORT ?? '3330';
const dir = resolve(`.e2e-data-${port}`);
export default {
  ...base,
  retries: 0,
  outputDir: `test-results-${port}`,
  reporter: 'list',
  use: { ...base.use, baseURL: `http://localhost:${port}` },
  projects: base.projects!.filter((p) => p.name !== 'width'),
  webServer: {
    ...webServer,
    command: `rm -rf "${dir}" && node apps/server/dist/index.js`,
    url: `http://localhost:${port}/api/config`,
    env: { ...webServer.env, DATA_DIR: dir, PORT: port, PUBLIC_URL: `http://localhost:${port}`, WEB_DIST: resolve(process.env.LANE_DIST ?? 'apps/web/dist') },
  },
};
