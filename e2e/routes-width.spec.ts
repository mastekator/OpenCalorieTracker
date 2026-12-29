import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@playwright/test';
import {
  BY_WEIGHT,
  LONG_DISH,
  REPORT_LIST,
  REVIEW_V2,
} from '../apps/web/src/features/report/fixtures';
import { WIDTH_ADMIN, WIDTH_TZ } from './app';
import { expectFitsWidth } from './width';

// The service worker would answer the API itself, past page.route.
test.use({ serviceWorkers: 'block' });

// The longest name of a dish, with a 40-letter word in it, and the word alone.
const LONG = LONG_DISH.slice(0, 80);
const WORD = 'Donaudampfschifffahrtselektrizitaetenhau';
// The longest name a token or a webhook may have.
const NAME = LONG.slice(0, 60);
const NOTE = `${LONG}. ${LONG}.`;
const HOST = `${'calories'.repeat(5)}.${'kitchen'.repeat(6)}.example.com`;
const MODEL = 'm'.repeat(80);
const DAY_MS = 86_400_000;

// The days and offsets below are those of the browser. Only in the worker, which runs no other
// project: the main process hands its env to all of them.
if (process.env.TEST_WORKER_INDEX) process.env.TZ = WIDTH_TZ;

/** A local day, `ago` days back. */
const day = (ago: number) =>
  new Date(Date.now() - ago * DAY_MS).toLocaleDateString('sv');
const YESTERDAY = day(1);
const REPORT_URL = `/report?from=${day(7)}&to=${YESTERDAY}`;

/** Ids and links of the seeded data. */
let seeded: Awaited<ReturnType<typeof seed>>;

type Opened = {
  /** The address. */
  open: string | (() => string);
  /** Only in the content of this screen: not while it loads, not in its error state. */
  ready: string;
  /** Content with this text. */
  text?: string;
  /** Where it ends up, if not at `open`. */
  at?: RegExp;
  /** `history.state` of the address, for a screen that opens only from another one. */
  state?: unknown;
  signedOut?: true;
};
/** [the `path` of a <Route> as routes.tsx spells it, what to open or why it is skipped] */
type Row = [path: string, screen: Opened | { skip: string }];

const NO_PATH = '(no path)';
const REDIRECT = { skip: 'redirect' };
const DEMO_ONLY = { skip: 'demo only, demo.spec.ts' };
const settings = (
  path: string,
  ready = '.settings',
  text?: string,
): Opened => ({
  open: `/settings/${path}`,
  ready,
  text,
});
const recipe = (path: string, ready: string, text?: string): Opened => ({
  open: () => `/kitchen/${seeded.recipe}${path}`,
  ready,
  text,
});

/** Every <Route> of routes.tsx, one row each: a new one needs a row here. */
const ROUTES: Row[] = [
  // Outside the app.
  ['DEMO_HIDDEN_AUTH', DEMO_ONLY],
  ['/login', { open: '/login', ready: '.login__form', signedOut: true }],
  [
    '/native-login',
    {
      open: `/native-login?challenge=${'a'.repeat(43)}`,
      ready: '.login__form',
      signedOut: true,
    },
  ],
  [
    '/invite',
    {
      open: () => `/invite${seeded.invite}`,
      ready: '.register__form',
      signedOut: true,
    },
  ],
  [
    '/recover',
    {
      open: () => `/recover${seeded.recover}`,
      ready: '.register__form',
      signedOut: true,
    },
  ],
  ['/setup', { open: '/setup', ready: '.setup__form', signedOut: true }],
  [
    '/register',
    { open: '/register', ready: '.register__form', signedOut: true },
  ],
  [NO_PATH, { skip: 'the signed-in app' }],

  // Over the whole screen.
  [
    'MEAL_NEW_PATH',
    // The server's AI does not answer.
    {
      open: () => `/meal/new?photo=${seeded.photos[0]}`,
      ready: '.recog--done button',
    },
  ],
  [
    'MEAL_EDIT_PATH',
    // The AI answers, and the recognition goes on to the edit screen.
    {
      open: () => `/meal/new?photo=${seeded.photos[1]}`,
      at: /\/meal\/new\/edit\?photo=/,
      ready: '.meal-edit',
      text: WORD,
    },
  ],
  [
    '/meal/:clientId',
    { open: () => `/meal/${seeded.meal}`, ready: '.meal-edit', text: WORD },
  ],
  [
    '/meal/:clientId/recalc',
    {
      open: () => `/meal/${seeded.meal}/recalc`,
      state: { draft: { rows: [], mealType: 'lunch', when: '' } },
      ready: '.recog--done button',
    },
  ],
  ['/kitchen/:id/cook', recipe('/cook', '.cook__step', WORD)],
  [
    '/kitchen/people/:person/:id/cook',
    {
      open: () => `/kitchen/people/${seeded.person}/${seeded.theirRecipe}/cook`,
      ready: '.cook__step',
    },
  ],
  [NO_PATH, { skip: 'the screens with the tab bar' }],

  // With the tab bar.
  ['DEMO_HIDDEN_SETTINGS', DEMO_ONLY],
  ['/', { open: '/', ready: '.meal-row', text: WORD }],
  ['/diary', REDIRECT],
  [
    '/diary/:date',
    { open: `/diary/${YESTERDAY}`, ready: '.meal-row', text: WORD },
  ],
  ['/week', REDIRECT],
  ['STREAKS_PATH', { open: '/week/streaks', ready: '.wcard.streak' }],
  ['AWARDS_PATH', { open: '/week/streaks/awards', ready: '.aw-cat' }],
  [
    '/week/:id',
    { open: '/week', at: /\/week\/\d{4}-W\d\d$/, ready: '.week__cards' },
  ],
  [
    '/month/:id',
    { open: `/month/${YESTERDAY.slice(0, 7)}`, ready: '.week__cards' },
  ],
  ['REPORT_PATH', { open: REPORT_URL, ready: '.report__cols', text: WORD }],
  ['REPORTS_PATH', { open: '/reports', ready: '.report-row__open' }],
  [
    '`${REPORTS_PATH}/:id`',
    { open: '/reports/7', ready: '.report__cols', text: WORD },
  ],
  ['/weight', { open: '/weight', ready: '.weight-screen__list' }],
  ['CHECKIN_PATH', { open: '/weight/checkin', ready: '.checkin' }],
  ['/profile', { open: '/profile', ready: '.profile__diet-custom' }],
  [
    'SUPPLEMENTS_PATH',
    { open: '/supplements', ready: '.supp-list', text: WORD },
  ],
  ['/kitchen', { open: '/kitchen', ready: '.kitchen .list-row', text: WORD }],
  [
    'NEW_RECIPE_PATH',
    { open: '/kitchen/new', ready: '.recipe-editor__ingredients' },
  ],
  ['PASTE_PATH', { open: '/kitchen/paste', ready: '.ai-paste__text' }],
  ['/kitchen/:id/edit', recipe('/edit', '.recipe-editor__ingredients', WORD)],
  ['/kitchen/:id/lighter', recipe('/lighter', '.lighter__card', WORD)],
  ['/kitchen/:id', recipe('', '.recipe__name', WORD)],
  [
    '/kitchen/people/:person/:id',
    {
      open: () => `/kitchen/people/${seeded.person}/${seeded.theirRecipe}`,
      ready: '.recipe__author',
      text: WORD,
    },
  ],
  ['/settings', { open: '/settings', ready: '.settings--columns' }],
  ['AI_SETTINGS_PATH', settings('ai', '.settings--columns', MODEL)],
  ['ABOUT_PATH', settings('about', '.about')],
  ['WHATS_NEW_PATH', settings('about/whats-new', '.whats-new__ver')],
  ['DRINKS_PATH', settings('drinks', '.drinks-screen', WORD)],
  ['REPORT_SETTINGS_PATH', settings('report')],
  ['/settings/passkeys', settings('passkeys', '.settings', WORD)],
  ['/settings/password', settings('password', 'form.settings')],
  ['PEOPLE_PATH', settings('people', '.settings', LONG)],
  // Without a code it is the same list.
  ['JOIN_PATH', { open: '/people/join', ready: '.settings', text: LONG }],
  [
    '`${PEOPLE_PATH}/:id`',
    {
      open: () => `/settings/people/${seeded.person}`,
      ready: '.people-head',
      text: LONG,
    },
  ],
  ['INTEGRATIONS_PATH', settings('integrations', '.settings__lead')],
  ['BARCODE_PATH', settings('integrations/barcode')],
  ['IMPORT_PATH', settings('integrations/import', '.import__note')],
  ['EXPORT_PATH', settings('integrations/export', '.import__actions')],
  ['TOKENS_PATH', settings('integrations/tokens', '.settings', WORD)],
  ['WEBHOOKS_PATH', settings('integrations/webhooks', '.settings', WORD)],
  ['MCP_PATH', settings('integrations/mcp', '.mcp__group', HOST)],
  [
    '/oauth/authorize',
    {
      open: `/oauth/authorize?${new URLSearchParams({
        client_id: 'width',
        redirect_uri: `https://${HOST}/callback`,
        response_type: 'code',
        code_challenge: 'c'.repeat(43),
        code_challenge_method: 'S256',
        state: 'xyz',
      })}`,
      ready: '.consent__title',
      text: NAME,
    },
  ],
  ['HEALTH_PATH', { skip: 'app build only (NATIVE)' }],
  ['REMINDERS_PATH', { skip: 'app build only (NATIVE)' }],
  [
    '`${WEBHOOKS_PATH}/:id`',
    {
      open: () => `/settings/integrations/webhooks/${seeded.webhook}`,
      ready: '.webhook__actions',
    },
  ],
  ['/settings/admin/*', REDIRECT],
  ['/settings/admin/ai', settings('admin/ai', '.settings__limit')],
  ['INVITES_PATH', settings('admin/invites', '.settings', WORD.toLowerCase())],
  ['/settings/admin/users', settings('admin/users', '.settings', WORD)],
  ['/settings/admin/integrations', settings('admin/integrations')],
  ['/settings/admin/blocks', settings('admin/blocks', '.settings', WORD)],
  ['/settings/admin/*', REDIRECT],
  [NO_PATH, REDIRECT],
];

/** Screens with an address but no <Route> of their own. */
const VIEWS: Row[] = [
  // OAuth needs https, which the width server has not: its answers are mocked (mockOutside).
  ['MCP connected apps', settings('integrations/mcp', '.mcp__app', WORD)],
  ['/kitchen?ideas', { open: '/kitchen?ideas', ready: '.fridge', text: WORD }],
  ['/profile?how', { open: '/profile?how', ready: '.screen__body > *' }],
];

const item = {
  name: LONG,
  grams: 100,
  kcal: 1234,
  proteinG: 10,
  fatG: 10,
  carbsG: 10,
  source: 'manual',
};

/** The longest names an own account may have. Runs again in the worker that retries a failed test. */
async function seed(api: APIRequestContext, anon: APIRequestContext) {
  const send = async (
    method: 'POST' | 'PUT' | 'PATCH',
    path: string,
    data: unknown = {},
    by = api,
  ) => {
    const res = await by.fetch(`/api${path}`, { method, data });
    expect(res.ok(), `${method} ${path}: ${await res.text()}`).toBe(true);
    return res;
  };
  const post = async <T>(path: string, data?: unknown, by = api) =>
    (await send('POST', path, data, by)).json() as Promise<T>;
  /** A fresh address, as one can be invited only once. */
  const email = () => `${WORD}${randomUUID().slice(0, 8)}@${HOST}`;
  const invite = async () =>
    new URL(
      (await post<{ url: string }>('/admin/invites', { email: email() })).url,
    ).hash;

  await send('POST', '/auth/login', WIDTH_ADMIN);
  await send('PATCH', '/account/settings', {
    mcpEnabled: true,
    waterEnabled: true,
    supplementsEnabled: true,
    microsEnabled: true,
    streaksEnabled: true,
    offEnabled: true,
  });
  await send('PUT', '/profile', {
    profile: {
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 170,
      weightKg: 80,
      activity: 'moderate',
      goal: 'lose',
      targetWeightKg: 70,
      deadline: null,
    },
    manual: null,
    diet: { type: 'vegetarian', avoid: ['gluten_free'], custom: LONG },
  });

  const photo = readFileSync('apps/server/test-photos/crepes-salad.jpg');
  const photos: string[] = [];
  for (let i = 0; i < 3; i++) {
    const res = await api.post('/api/photos', {
      data: photo,
      headers: { 'content-type': 'image/jpeg' },
    });
    expect(res.ok(), 'POST /photos').toBe(true);
    photos.push(((await res.json()) as { photoId: string }).photoId);
  }

  const meal = randomUUID();
  for (const ago of [0, 1, 2, 3]) {
    await send('POST', '/meals', {
      clientId: ago ? randomUUID() : meal,
      eatenAt: new Date(Date.now() - ago * DAY_MS).toISOString(),
      tzOffsetMin: -new Date().getTimezoneOffset(),
      localDate: day(ago),
      mealType: 'lunch',
      photoId: ago ? undefined : photos[2],
      items: [item, { ...item, name: WORD }],
    });
    await send('PUT', `/weighings/${day(ago)}`, { weightKg: 80 + ago });
  }
  const longRecipe = {
    name: LONG,
    cookedG: 400,
    servings: 2,
    note: NOTE,
    photoId: null,
    ingredients: [item, { ...item, name: WORD }],
    steps: [{ text: NOTE, photoId: null }],
    per100: null,
    servingG: null,
  };
  const { id: recipe } = await post<{ id: number }>('/recipes', longRecipe);
  await post('/drinks', {
    name: WORD,
    illustration: 'drinks',
    countsWater: true,
    kcal: 40,
    proteinG: 1,
    fatG: 1,
    carbsG: 5,
  });
  await post('/supplements', {
    name: LONG,
    doseAmount: 999999,
    doseUnit: 'capsule',
    timesPerDay: 4,
    note: NOTE,
    date: day(0),
  });
  await post('/fridge/items', {
    items: [{ name: LONG, qty: 1000, unit: 'g', source: 'manual' }],
  });
  await post('/tokens', { name: NAME, scope: 'read', expiresInDays: null });
  const { id: webhook } = await post<{ id: string | number }>('/webhooks', {
    name: NAME,
    url: `https://${HOST}/${'hook'.repeat(20)}`,
    events: ['meal.saved', 'day.closed', 'day.empty'],
    dayClosedAt: '23:59',
    emptyBy: '21:00',
    // Nothing is sent to that address.
    enabled: false,
  });

  // A second user, for the list and for the recovery link.
  await post(
    '/auth/register',
    { token: (await invite()).slice(1), name: LONG, password: 'Width-pass!7' },
    anon,
  );
  // They are connected, and an invitation is open.
  const { code } = await post<{ code: string }>('/people/invites', {}, anon);
  await send('PUT', '/account/name', { name: LONG });
  const { id: person } = await post<{ id: number }>('/people/invites/accept', {
    code,
  });
  // They opened their recipes.
  const { people } = (await (await anon.get('/api/sync?since=0')).json()) as {
    people: { id: number }[];
  };
  await send('PATCH', `/people/${people[0]!.id}`, { shareRecipes: true }, anon);
  const { id: theirRecipe } = await post<{ id: number }>(
    '/recipes',
    longRecipe,
    anon,
  );
  await post('/people/invites');
  const users = (await (await api.get('/api/admin/users')).json()) as {
    id: string | number;
    name: string | null;
  }[];
  const user = users.find((u) => u.name === LONG)!;
  const link = await post<{ url: string }>(
    `/admin/users/${user.id}/recovery-link`,
  );
  return {
    photos,
    meal,
    recipe,
    webhook,
    person,
    theirRecipe,
    invite: await invite(),
    recover: new URL(link.url).hash,
  };
}

/** Answers that need an AI provider, a passkey or a blocked device. */
async function mockOutside(page: Page) {
  const reply = (url: string, json: unknown, status = 200) =>
    page.route(url, (r) => r.fulfill({ status, json }));
  const now = Date.now();

  await page.route('**/api/config', async (r) => {
    const res = await r.fetch();
    const json = (await res.json()) as object;
    const { pathname } = new URL(page.url());
    if (pathname === '/setup') Object.assign(json, { setupRequired: true });
    // Elsewhere another address shows «open the app there» instead of the screen.
    if (pathname.endsWith('/mcp'))
      Object.assign(json, { publicUrl: `https://${HOST}` });
    await r.fulfill({ response: res, json });
  });

  // OAuth (OCT-1019): the width server is on http, where /oauth/* answers 404.
  await page.route('**/oauth/authorize?*', async (r) =>
    r.fulfill({
      response: await r.fetch({ url: new URL('/', r.request().url()).href }),
    }),
  );
  await reply('**/api/oauth/client?*', { clientName: NAME });
  await reply(
    '**/api/oauth/grants',
    [NAME, WORD].map((clientName, i) => ({
      id: i + 1,
      clientName,
      scope: 'read',
      createdAt: new Date(now).toISOString(),
      lastUsedAt: null,
    })),
  );
  await page.route('**/api/integrations', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: { ...((await res.json()) as object), mcpOauth: 'enabled' },
    });
  });
  await reply('**/api/ai/status', {
    recognition: 'ready',
    interview: 'ready',
    providerName: LONG,
    baseUrlHost: HOST,
    refineLimit: 3,
    userKeysDisabledNotice: false,
    serverAdminOnly: false,
  });
  await reply('**/api/ai/own', {
    provider: 'openai-compatible',
    model: MODEL,
    baseUrl: `https://${HOST}/v1`,
    keyLast4: '1234',
    keyUnreadable: false,
    serverFallback: true,
    reportModel: MODEL,
    state: 'ok',
    checkedAt: now,
  });
  await page.route('**/api/admin/ai', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: {
        ...((await res.json()) as object),
        provider: 'openai-compatible',
        providerName: LONG,
        model: MODEL,
        keySet: true,
        baseUrlHost: HOST,
        source: 'admin',
        keyLast4: '1234',
        state: 'ok',
        reportModel: MODEL,
      },
    });
  });
  await page.route('**/api/photos/*/recognize', (r) =>
    r.request().url().includes(seeded.photos[1]!)
      ? r.fulfill({
          json: {
            dishes: [LONG, WORD].map((name) => ({
              name,
              grams: 320,
              kcal: 1640,
              proteinG: 30,
              fatG: 28,
              carbsG: 62,
              confidence: 0.4,
            })),
          },
        })
      : r.fulfill({
          status: 503,
          json: { error: { code: 'ai_unavailable', message: '' } },
        }),
  );
  await reply('**/api/ai/recipes/*/lighter', {
    variants: [
      {
        ingredients: [item],
        changes: [
          { change: 'replaced', from: 0, name: LONG, grams: 50, why: NOTE },
          { change: 'removed', from: 1, name: WORD, grams: 100, why: WORD },
        ],
      },
    ],
  });

  const report = {
    id: 7,
    from: '2026-10-01',
    to: '2026-10-31',
    createdAt: now,
    updatedAt: now,
    useProfile: true,
    status: 'ready',
    error: null,
    data: BY_WEIGHT.slower,
    text: REVIEW_V2,
    provider: LONG,
    model: MODEL,
    stale: true,
  };
  await reply('**/api/reports', { reports: REPORT_LIST });
  await reply('**/api/reports/7', report);
  await reply('**/api/account/passkeys', [
    { id: 1, name: LONG, createdAt: now, lastUsedAt: now, thisDevice: true },
    {
      id: 2,
      name: WORD,
      createdAt: now,
      lastUsedAt: null,
      thisDevice: false,
    },
  ]);
  await reply('**/api/admin/blocks', [
    {
      id: 1,
      kind: 'device',
      ip: '2001:0db8:0000:0000:0000:ff00:0042:8329',
      device: LONG,
      blockedAt: now,
      failCount: 100,
      lastEmail: WIDTH_ADMIN.email,
    },
  ]);
}

async function screenFits(
  page: Page,
  path: string,
  screen: Opened,
  locale: 'en' | 'ru',
  textSize?: number,
) {
  const url = typeof screen.open === 'string' ? screen.open : screen.open();
  await page.setViewportSize({ width: 320, height: 800 });
  if (screen.state) {
    await page.goto('/');
    await page.evaluate(
      ([state, url]) => {
        history.pushState(state, '', url);
        dispatchEvent(new PopStateEvent('popstate'));
      },
      [screen.state, url] as const,
    );
  } else await page.goto(url);

  const where = `${path} (${locale})`;
  let content = page.locator(screen.ready);
  if (screen.text) content = content.filter({ hasText: screen.text });
  await expect(content.first(), `${where} shows its content`).toBeVisible();
  await expect(
    page.locator(
      '[aria-busy="true"], .skeleton, .today__skeleton, [class$="__loading"]',
    ),
    `${where} has loaded`,
  ).toHaveCount(0);
  expect(
    new URL(page.url()).href.slice(new URL(page.url()).origin.length),
    `${where} stays at its address`,
  ).toEqual(screen.at ? expect.stringMatching(screen.at) : url);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  // The seeded text is Latin: Cyrillic is the interface itself.
  const text = (await page.locator('body').innerText()).replace(/Русский/g, '');
  expect(/[а-яё]/i.test(text), `${where} is in its language`).toBe(
    locale === 'ru',
  );
  if (textSize)
    await page.addStyleTag({ content: `html { font-size: ${textSize}% }` });
  await page.evaluate(() => document.fonts.ready);

  // Large text matters on the narrowest phone only.
  for (const width of textSize ? [320] : [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const at = textSize ? `${path} at ${textSize} %` : path;
    // Again only if it fails: a chart redraws a moment after the window has changed.
    await expect(() => expectFitsWidth(page, { screen: at, locale })).toPass({
      timeout: 1500,
    });
  }
}

test('every <Route> of routes.tsx is checked for width or has a reason not to be', () => {
  const source = readFileSync(resolve('apps/web/src/app/routes.tsx'), 'utf8');
  const spelled = [
    ...source.matchAll(
      /<Route(?=[\s/>])(?:\s+path=(?:"([^"]*)"|\{(`[^`]*`|\w+)\}))?/g,
    ),
  ].map((m) => m[1] ?? m[2] ?? NO_PATH);
  // Repeats count: each <Route> takes one row.
  const rows = ROUTES.map(([path]) => path);
  const minus = (a: string[], b: string[]) => {
    const rest = [...b];
    return a.filter((path) => {
      const i = rest.indexOf(path);
      if (i >= 0) rest.splice(i, 1);
      return i < 0;
    });
  };
  expect(
    {
      'routes.tsx has them, ROUTES does not: add a row': minus(spelled, rows),
      'ROUTES has them, routes.tsx does not: delete the row': minus(
        rows,
        spelled,
      ),
    },
    'ROUTES in e2e/routes-width.spec.ts lists every <Route> of routes.tsx',
  ).toEqual({
    'routes.tsx has them, ROUTES does not: add a row': [],
    'ROUTES has them, routes.tsx does not: delete the row': [],
  });
});

test.describe('every screen fits the window', () => {
  test.beforeAll(async ({ playwright, baseURL }) => {
    const api = await playwright.request.newContext({ baseURL });
    const anon = await playwright.request.newContext({ baseURL });
    seeded = await seed(api, anon);
    await api.dispose();
    await anon.dispose();
  });

  for (const textSize of [undefined, 175])
    for (const locale of ['en', 'ru'] as const)
      for (const signedOut of [false, true])
        test(`${signedOut ? 'signed out' : 'signed in'} (${locale})${textSize ? ` at ${textSize} % text` : ''}`, async ({
          page,
        }) => {
          test.setTimeout(180_000);
          page.setDefaultTimeout(10_000);
          await page.addInitScript(
            (l) => localStorage.setItem('oct.locale', l),
            locale,
          );
          await mockOutside(page);
          if (!signedOut) {
            const login = await page.request.post('/api/auth/login', {
              data: WIDTH_ADMIN,
            });
            expect(login.ok()).toBe(true);
            const res = await page.request.patch('/api/account/settings', {
              data: { locale },
            });
            expect(res.ok()).toBe(true);
            // The first sync: an address of one recipe or meal is not found before it.
            await page.goto('/');
            await expect(page.locator('.meal-row').first()).toBeVisible();
          }
          // All of them at once: the first broken screen does not hide the rest.
          const problems: string[] = [];
          for (const [path, screen] of [...ROUTES, ...VIEWS]) {
            if ('skip' in screen || !!screen.signedOut !== signedOut) continue;
            try {
              await test.step(path, () =>
                screenFits(page, path, screen, locale, textSize),
              );
            } catch (error) {
              problems.push((error as Error).message);
            }
          }
          if (problems.length) throw new Error(problems.join('\n\n'));
        });

  // OCT-1334: a toast stands above the screen's bottom block, else where it always did.
  test('a toast covers no bottom button', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oct.locale', 'en'));
    await mockOutside(page);
    const login = await page.request.post('/api/auth/login', {
      data: WIDTH_ADMIN,
    });
    expect(login.ok()).toBe(true);
    const settings = await page.request.patch('/api/account/settings', {
      data: { locale: 'en' },
    });
    expect(settings.ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.locator('.meal-row').first()).toBeVisible();

    /** Where a toast would be now: drawn in the app's own live region. */
    const toast = (selector: string) =>
      page.evaluate((selector) => {
        const host = document.querySelector('.toast')!;
        host.innerHTML =
          '<div class="toast__inner"><span class="toast__text">Copied</span></div>';
        const { top, bottom } = host.getBoundingClientRect();
        host.innerHTML = '';
        const bar = document.querySelector(selector)?.getBoundingClientRect();
        return { top, bottom, bar: bar && { top: bar.top, h: bar.height } };
      }, selector);
    // The tab bar's 49px and a gap of 8.
    const tabbed = await toast('.tabbar');
    expect(tabbed.bottom).toBeCloseTo(800 - 49 - 8, 0);

    for (const [url, bar] of [
      [`/meal/${seeded.meal}`, '.meal-edit__footer'],
      [`/kitchen/${seeded.recipe}/cook`, '.cook__bar'],
      [REPORT_URL, '.report-bar'],
      ['/profile', '.save-bar'],
      [
        `/oauth/authorize?${new URLSearchParams({
          client_id: 'width',
          redirect_uri: `https://${HOST}/callback`,
          response_type: 'code',
          code_challenge: 'c'.repeat(43),
          code_challenge_method: 'S256',
        })}`,
        '.consent__foot',
      ],
    ] as const) {
      await page.goto(url);
      if (bar === '.save-bar') {
        await expect(page.locator('.profile__diet-custom')).toBeVisible();
        // Nothing to save: the bar is hidden and does not lift the toast.
        expect((await toast(bar)).bottom).toBeCloseTo(tabbed.bottom, 0);
        await page.getByRole('radio', { name: 'Male', exact: true }).click();
      }
      await expect(page.locator(bar)).toBeVisible();
      // At the top of the page and at its end, where a sticky block leaves the edge.
      for (const end of [false, true]) {
        await page.evaluate(
          (end) => scrollTo(0, end ? document.body.scrollHeight : 0),
          end,
        );
        await expect(async () => {
          const at = await toast(bar);
          expect(at.bar!.top - at.bottom, `${url}, end: ${end}`).toBeCloseTo(
            8,
            0,
          );
        }).toPass({ timeout: 3000 });
      }
    }

    // From a screen with a block to one with tabs, without a reload.
    await page.goto(`/meal/${seeded.meal}`);
    await expect(page.locator('.meal-edit__footer')).toBeVisible();
    await page.evaluate(() => {
      history.pushState(null, '', '/');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.locator('.tabbar')).toBeVisible();
    expect((await toast('.tabbar')).bottom).toBeCloseTo(tabbed.bottom, 0);
    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await toast('.tabbar')).bottom).toBeCloseTo(800 - 32, 0);
  });

  // OCT-1034: large text on a narrow phone, «/ norm» of each macro wraps instead of overlapping.
  for (const locale of ['en', 'ru'] as const)
    test(`Today macros at 320 px with 150 % text (${locale})`, async ({
      page,
    }) => {
      await page.addInitScript(
        (l) => localStorage.setItem('oct.locale', l),
        locale,
      );
      await mockOutside(page);
      const login = await page.request.post('/api/auth/login', {
        data: WIDTH_ADMIN,
      });
      expect(login.ok()).toBe(true);
      const res = await page.request.patch('/api/account/settings', {
        data: { locale },
      });
      expect(res.ok()).toBe(true);
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto('/');
      // Over the norm: the widest «/ norm» and «… over» lines.
      const day = await page.evaluate(() =>
        new Date().toLocaleDateString('sv'),
      );
      const big = {
        grams: 2000,
        kcal: 4150,
        proteinG: 300,
        fatG: 150,
        carbsG: 400,
        source: 'manual',
      };
      const meal = await page.request.post('/api/meals', {
        data: {
          clientId: randomUUID(),
          eatenAt: new Date().toISOString(),
          tzOffsetMin: -new Date().getTimezoneOffset(),
          localDate: day,
          mealType: 'snack',
          items: [{ ...big, name: 'OCT-1034' }],
        },
      });
      expect(meal.ok(), await meal.text()).toBe(true);
      const { id } = (await meal.json()) as { id: string };
      await page.goto('/');
      await expect(page.locator('.remaining__macros .progress')).toHaveCount(3);
      await page.addStyleTag({ content: 'html { font-size: 150% }' });
      await page.evaluate(() => document.fonts.ready);
      await expectFitsWidth(page, { screen: '/ at 150 %', locale });
      // OCT-1035: the award toast (shown while it lasts) keeps Close in the window.
      const close = page.locator('.award-toast__close');
      if (await close.isVisible())
        await expect(close).toBeInViewport({ ratio: 1 });
      // The text of each line, not its box: overflowing text leaves the box as is.
      const outside = await page.$$eval(
        '.remaining__macros .macro, .remaining__big',
        (boxes) =>
          boxes.flatMap((box) => {
            const column = box.getBoundingClientRect();
            const lines = box.matches('.macro')
              ? [
                  ...box.querySelectorAll(
                    '.macro__value, .macro__value small, .macro__rest',
                  ),
                ]
              : [box];
            return lines.flatMap((line) => {
              const range = document.createRange();
              range.selectNodeContents(line);
              const text = range.getBoundingClientRect();
              return text.left < column.left - 0.5 ||
                text.right > column.right + 0.5
                ? [`${line.className || line.tagName}: «${line.textContent}»`]
                : [];
            });
          }),
      );
      // With a body: the server refuses a bare DELETE without an Origin (CSRF).
      const removed = await page.request.delete(`/api/meals/${id}`, {
        data: {},
      });
      expect.soft(removed.ok(), 'meal removed').toBe(true);
      expect(outside, 'lines outside their column').toEqual([]);
    });

  // OCT-1033: large text on a narrow phone, the header links of the weight and expenditure cards wrap.
  for (const locale of ['en', 'ru'] as const)
    test(`Weight card headers at 320 px with 130 % text (${locale})`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.addInitScript(
        (l) => localStorage.setItem('oct.locale', l),
        locale,
      );
      await mockOutside(page);
      const login = await page.request.post('/api/auth/login', {
        data: WIDTH_ADMIN,
      });
      expect(login.ok()).toBe(true);
      const ok = async (res: APIResponse) =>
        expect(res.ok(), await res.text()).toBe(true);
      await ok(
        await page.request.patch('/api/account/settings', { data: { locale } }),
      );
      // Enough data for the expenditure (17 meal days, weighings 10+ days apart), removed after.
      const meals: string[] = [];
      const weighed = [10, 15, 20];
      try {
        for (let ago = 4; ago <= 20; ago++) {
          const res = await page.request.post('/api/meals', {
            data: {
              clientId: randomUUID(),
              eatenAt: new Date(Date.now() - ago * DAY_MS).toISOString(),
              tzOffsetMin: -new Date().getTimezoneOffset(),
              localDate: day(ago),
              mealType: 'lunch',
              items: [{ ...item, name: 'OCT-1033' }],
            },
          });
          await ok(res);
          meals.push(((await res.json()) as { id: string }).id);
        }
        for (const ago of weighed)
          await ok(
            await page.request.put(`/api/weighings/${day(ago)}`, {
              data: { weightKg: 80 + ago / 10 },
            }),
          );
        await page.setViewportSize({ width: 320, height: 800 });
        // Plain, then «Goal reached»: the trend up to yesterday below the 70 kg goal (ADR-0057 §5).
        for (const reached of [false, true]) {
          if (reached)
            // The setup's weighings of the last days too (80 + ago, restored after).
            for (const ago of [0, 1, 2, 3, ...weighed])
              await ok(
                await page.request.put(`/api/weighings/${day(ago)}`, {
                  data: { weightKg: 69 },
                }),
              );
          for (const path of ['/', '/weight']) {
            const where = `${path}${reached ? ' reached' : ''} at 130 %`;
            await page.goto(path);
            await expect(
              page.locator(path === '/' ? '.weight-card__link' : '.burn__how'),
            ).toBeVisible();
            if (reached && path === '/')
              await expect(page.locator('.weight-card .banner')).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 130% }' });
            await page.evaluate(() => document.fonts.ready);
            await expectFitsWidth(page, { screen: where, locale });
            const broken = await page.$$eval(
              '.weight-card__bar, .burn__h',
              (heads) =>
                heads.flatMap((head) => {
                  const card = head.closest('section')!.getBoundingClientRect();
                  return [...head.querySelectorAll('h2 span, button')].flatMap(
                    (el) => {
                      // The text only: the chevron icon has a box of its own.
                      const words = [...el.childNodes].find(
                        (n) =>
                          n.nodeType === Node.TEXT_NODE &&
                          n.textContent!.trim(),
                      );
                      if (!words) return [];
                      const range = document.createRange();
                      range.selectNodeContents(words);
                      const lines = range.getClientRects().length;
                      const text = range.getBoundingClientRect();
                      return text.left < card.left - 0.5 ||
                        text.right > card.right + 0.5 ||
                        new Set([...range.getClientRects()].map((r) => r.top))
                          .size > 1 ||
                        !lines
                        ? [`«${el.textContent}»`]
                        : [];
                    },
                  );
                }),
            );
            expect(broken, `${where}: header text cut or broken`).toEqual([]);
            if (path !== '/weight') continue;
            // OCT-1036: every weighing date stays on one line inside its row.
            await expect(
              page.locator('.weight-screen__day').first(),
            ).toBeVisible();
            const dates = await page.$$eval('.weight-screen__day', (days) =>
              days.flatMap((el) => {
                const row = el.closest('button')!.getBoundingClientRect();
                const box = el.getBoundingClientRect();
                // An inline span has one client rect per line box.
                return el.getClientRects().length !== 1 ||
                  box.left < row.left - 0.5 ||
                  box.right > row.right + 0.5
                  ? [`«${el.textContent}»`]
                  : [];
              }),
            );
            expect(dates, `${where}: weighing date wrapped or cut`).toEqual([]);
          }
        }
      } finally {
        for (const ago of [0, 1, 2, 3])
          await page.request.put(`/api/weighings/${day(ago)}`, {
            data: { weightKg: 80 + ago },
          });
        for (const path of [
          ...weighed.map((ago) => `weighings/${day(ago)}`),
          ...meals.map((id) => `meals/${id}`),
        ]) {
          const res = await page.request.delete(`/api/${path}`, { data: {} });
          expect.soft(res.ok(), `${path} removed`).toBe(true);
        }
      }
    });

  // OCT-975: a report calendar column under 44 px, the days stay side by side and a tap at the edge opens its own day.
  test('report calendar days do not overlap at any width', async ({ page }) => {
    await mockOutside(page);
    const login = await page.request.post('/api/auth/login', {
      data: WIDTH_ADMIN,
    });
    expect(login.ok()).toBe(true);
    const dates = BY_WEIGHT.slower.days.map((d) => d.date);
    for (const width of [320, 390, 1024, 1100, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/reports/7');
      const days = page.locator('.pcal__grid').first().getByRole('button');
      await expect(days).toHaveCount(dates.length);
      if (width === 320)
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          'no sideways scroll at 320',
        ).toBe(true);
      const boxes = await days.evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
      );
      const overlaps = boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
          )
          .map(() => dates[i]),
      );
      expect(overlaps, `${width}px: days overlap`).toEqual([]);
      // A mid-week day: its neighbours on both sides.
      const box = boxes[9]!;
      // Clear of the sticky bottom bar.
      await days
        .nth(9)
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const { x, y, width: w, height } = (await days.nth(9).boundingBox())!;
      expect(w).toBeCloseTo(box.width, 0);
      // The first tap shows the day's tip, the second opens it; a mouse may open it at once.
      await page.mouse.click(x + w - 2, y + height / 2);
      if (!page.url().includes('/diary/'))
        await page.mouse.click(x + w - 2, y + height / 2);
      await expect(page, `${width}px: the edge opens its own day`).toHaveURL(
        new RegExp(`/diary/${dates[9]}$`),
      );
    }
  });
});
