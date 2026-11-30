// Builds the static site into apps/site/dist/ with Node only: `node build.mjs`.
// Env: SITE_URL (full public URL of the site), RELEASE_DATE (YYYY-MM-DD, default today).
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const DEFAULT_URL = 'https://mastekator.github.io/OpenCalorieTracker/';

export function build({
  out = here('dist/'),
  demo = here('../web/dist-demo/'),
  env = process.env,
} = {}) {
  const url = new URL(env.SITE_URL || DEFAULT_URL);
  if (!/^https?:$/.test(url.protocol))
    throw new Error('SITE_URL must be http(s)');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  const date = new Date(
    env.RELEASE_DATE || new Date().toISOString().slice(0, 10),
  );
  if (Number.isNaN(date.getTime()))
    throw new Error('RELEASE_DATE must be YYYY-MM-DD');
  const hasDemo = existsSync(demo);
  const values = {
    VERSION: JSON.parse(readFileSync(here('../server/package.json'), 'utf8'))
      .version,
    RELEASE_DATE: date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    YEAR: String(date.getUTCFullYear()),
    SITE_URL: url.href,
    HAS_DEMO: String(hasDemo),
    DEMO_HREF: hasDemo ? 'demo/' : '#install',
  };

  rmSync(out, { recursive: true, force: true });
  mkdirSync(`${out}/img`, { recursive: true });
  for (const file of ['index.html', 'privacy.html', 'sw.js'])
    writeFileSync(
      `${out}/${file}`,
      readFileSync(here(file), 'utf8').replace(/%([A-Z_]+)%/g, (all, key) => {
        if (!(key in values)) throw new Error(`${file}: unknown ${all}`);
        return values[key];
      }),
    );
  const copies = {
    'site.css': here('site.css'),
    'site.js': here('site.js'),
    'tokens.css': here('../web/src/styles/tokens.css'),
    'og.png': here('../../docs/assets/social-preview.png'),
    'img/icon.svg': here('../web/public/icon.svg'),
    'img/today-light.png': here('img/today-light.png'),
    'img/today-dark.png': here('img/today-dark.png'),
  };
  for (const [to, from] of Object.entries(copies)) cpSync(from, `${out}/${to}`);
  if (hasDemo) cpSync(demo, `${out}/demo`, { recursive: true });
  return values;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { VERSION, SITE_URL, HAS_DEMO } = build();
  console.log(`site v${VERSION} for ${SITE_URL} (demo: ${HAS_DEMO})`);
}
