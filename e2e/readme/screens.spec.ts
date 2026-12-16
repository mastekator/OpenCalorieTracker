import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test, type APIRequestContext, type Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { saveToday } from '../app';
import { DEMO } from './demo';

// README screenshots on demo data (`pnpm readme:screens`), not part of the e2e run.
const OUT = resolve('test-results/readme');

type Dish = [
  name: string,
  grams: number,
  kcal: number,
  p: number,
  f: number,
  c: number,
];
const DAY: [type: string, hour: number, dishes: Dish[]][] = [
  [
    'breakfast',
    8,
    [
      ['Oatmeal with berries', 250, 310, 9, 6, 54],
      ['Coffee with milk', 200, 60, 3, 3, 5],
    ],
  ],
  [
    'lunch',
    13,
    [
      ['Buckwheat', 180, 198, 7, 2, 38],
      ['Chicken breast', 120, 198, 37, 4, 0],
      ['Tomato salad', 150, 90, 2, 7, 6],
    ],
  ],
  [
    'snack',
    16,
    [
      ['Greek yogurt', 150, 146, 15, 6, 6],
      ['Apple', 160, 83, 0, 0, 22],
    ],
  ],
  [
    'dinner',
    19,
    [
      ['Salmon with rice', 300, 520, 32, 18, 55],
      ['Green salad', 120, 60, 2, 4, 5],
    ],
  ],
];

const localDate = (daysAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString('sv');
};

async function seed(request: APIRequestContext) {
  const ok = async (r: ReturnType<APIRequestContext['post']>) => {
    const res = await r;
    if (!res.ok())
      throw new Error(`${res.url()}: ${res.status()} ${await res.text()}`);
  };
  await ok(
    request.patch('/api/account/settings', {
      data: { waterEnabled: true, supplementsEnabled: true },
    }),
  );
  await ok(
    request.put('/api/profile', {
      data: {
        profile: {
          sex: 'female',
          birthDate: '1992-04-12',
          heightCm: 168,
          weightKg: 66,
          activity: 'moderate',
          goal: 'lose',
          targetWeightKg: 62,
          deadline: null,
        },
        manual: { kcal: 2100, proteinPct: 25, fatPct: 30, carbsPct: 45 },
      },
    }),
  );
  for (let ago = 13; ago >= 0; ago--) {
    const date = localDate(ago);
    await ok(
      request.put(`/api/weighings/${date}`, {
        data: { weightKg: 66 - (13 - ago) * 0.12 },
      }),
    );
    // Today stops after lunch, so the ring shows what's left; past days vary a little.
    for (const [mealType, hour, dishes] of ago === 0 ? DAY.slice(0, 2) : DAY) {
      const at = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`);
      const scale = ago === 0 ? 1 : 0.85 + ((ago * 37) % 30) / 100;
      await ok(
        request.post('/api/meals', {
          data: {
            clientId: randomUUID(),
            eatenAt: at.toISOString(),
            tzOffsetMin: -at.getTimezoneOffset(),
            localDate: date,
            mealType,
            items: dishes.map(([name, g, kcal, p, f, c]) => ({
              name,
              grams: Math.round(g * scale),
              kcal: Math.round(kcal * scale),
              proteinG: Math.round(p * scale),
              fatG: Math.round(f * scale),
              carbsG: Math.round(c * scale),
              source: 'manual',
            })),
          },
        }),
      );
    }
  }
  const today = localDate(0);
  const at = (hour: number) => {
    const d = new Date(`${today}T${String(hour).padStart(2, '0')}:00:00`);
    return d.toISOString();
  };
  for (const [drinkKey, hour, ml] of [
    ['water', 7, 300],
    ['coffee_milk', 8, 200],
    ['water', 10, 500],
    ['tea', 12, 250],
    ['kefir', 16, 250],
  ] as const) {
    await ok(
      request.post('/api/drink-entries', {
        data: {
          clientId: randomUUID(),
          date: today,
          takenAt: at(hour),
          ml,
          drinkKey,
        },
      }),
    );
  }
  for (const [name, doseAmount, doseUnit, taken] of [
    ['Vitamin D3', 2000, 'iu', true],
    ['Omega-3', 1, 'capsule', true],
    ['Magnesium', 200, 'mg', false],
  ] as const) {
    const res = await request.post('/api/supplements', {
      data: {
        name,
        doseAmount,
        doseUnit,
        timesPerDay: 1,
        note: null,
        date: today,
      },
    });
    if (!res.ok())
      throw new Error(`supplements: ${res.status()} ${await res.text()}`);
    const { id } = (await res.json()) as { id: number };
    if (taken)
      await ok(
        request.post('/api/supplement-doses', {
          data: {
            clientId: randomUUID(),
            supplementId: id,
            date: today,
            takenAt: at(8),
          },
        }),
      );
  }
}

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
  // The site's phone-frame poster: the frame's screen at its tallest, 752 × 1592 at 2×.
  poster: { width: 376, height: 796 },
} as const;

// Left to right in the collage, all scaled to one height.
const SHOTS: [device: keyof typeof VIEWPORTS, path: string][] = [
  ['tablet', '/week'],
  ['desktop', '/'],
  ['phone', '/'],
];
const HEIGHT = 325;
const STEPS = ['1 · Snap', '2 · Check', '3 · Save'];
const FEATURES = ['Find any food', 'Drinks', 'Supplements', 'Period report'];

const collage = (images: string[], labels?: string[]) => `<!doctype html>
<style>
  body { margin: 0; display: flex; gap: 24px; align-items: flex-end; justify-content: center; padding: 24px; width: fit-content; font: 600 20px system-ui, sans-serif; color: #13784a; }
  @media (prefers-color-scheme: dark) { body { color: #5fd394; } }
  figure { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 16px; }
  img { height: ${labels ? 560 : HEIGHT}px; border-radius: 12px; box-shadow: 0 0 0 1px rgb(127 127 127 / 0.3), 0 8px 24px rgb(0 0 0 / 0.18); }
  img.phone { border-radius: 16px; }
</style>
${images.map((img, i) => (labels ? `<figure>${img}<figcaption>${labels[i]}</figcaption></figure>` : img)).join('')}`;

// What the mocked AI "recognizes" on the test photo; no provider is called.
const RECOGNIZED = {
  dishes: [
    {
      name: 'Crepes with salmon',
      grams: 320,
      kcal: 640,
      proteinG: 30,
      fatG: 28,
      carbsG: 62,
      confidence: 0.86,
    },
    {
      name: 'Vegetable salad',
      grams: 180,
      kcal: 110,
      proteinG: 3,
      fatG: 7,
      carbsG: 9,
      confidence: 0.72,
    },
  ],
  questions: [],
};
const AI_READY = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Demo',
  baseUrlHost: null,
  refineLimit: null,
};
/** The AI's words for the period report; the numbers come from the report itself. */
const REVIEW = {
  v: 2,
  takeaway:
    'Two steady weeks a little under the target: a gentle deficit. Protein could be higher.',
  weight: null,
  good: [
    {
      ref: { finding: 'diary.logged' },
      text: 'Meals logged every day of the period.',
      step: null,
    },
  ],
  improve: [
    {
      ref: { days: [localDate(1)] },
      text: 'Protein stays below the target on most days.',
      step: 'Add yogurt or eggs to breakfast.',
    },
  ],
  gaps: [],
};
const PHOTO = resolve('apps/server/test-photos/crepes-salad.jpg');

test('README screenshots', async ({ browser, page }) => {
  test.setTimeout(300_000);
  await page.goto('/login');
  await page.getByLabel('Email').fill(DEMO.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(DEMO.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  await seed(page.request);
  // Seen once here, so the "New awards" toast stays off the shots.
  await page.goto('/');
  await page.getByText(/^New awards/).click({ trial: true });
  await page.getByRole('button', { name: 'Close' }).click();
  // The weekly check-in has nothing to say on two weeks of demo data.
  await page.getByRole('button', { name: 'Dismiss weekly check-in' }).click();
  await page.waitForLoadState('networkidle');
  await mkdir(OUT, { recursive: true });
  const storageState = await page.context().storageState();
  const open = async (
    device: keyof typeof VIEWPORTS,
    colorScheme: 'light' | 'dark',
  ) => {
    const context = await browser.newContext({
      viewport: VIEWPORTS[device],
      deviceScaleFactor: 2,
      colorScheme,
      locale: 'en-US',
      storageState,
      // The service worker would hide the mocked AI routes from page.route.
      serviceWorkers: 'block',
    });
    return { context, page: await context.newPage() };
  };
  const img = async (page: Page, device: string) => {
    await page.waitForTimeout(800);
    const png = await page.screenshot();
    return `<img class="${device}" alt="" src="data:image/png;base64,${png.toString('base64')}">`;
  };
  const board = async (
    name: string,
    colorScheme: 'light' | 'dark',
    images: string[],
    labels?: string[],
  ) => {
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      colorScheme,
    });
    const page = await context.newPage();
    await page.setContent(collage(images, labels));
    await page.locator('body').screenshot({
      path: `${OUT}/${name}-${colorScheme}.png`,
      omitBackground: true,
    });
    await context.close();
  };

  const steps = { light: [] as string[], dark: [] as string[] };
  for (const colorScheme of ['light', 'dark'] as const) {
    const images: string[] = [];
    for (const [device, path] of SHOTS) {
      const { context, page: shot } = await open(device, colorScheme);
      await shot.goto(path);
      await shot.waitForLoadState('networkidle');
      images.push(await img(shot, device));
      await context.close();
    }
    await board('screens', colorScheme, images);

    const { context: posterContext, page: poster } = await open(
      'poster',
      colorScheme,
    );
    await poster.goto('/');
    await poster.waitForLoadState('networkidle');
    await poster.waitForTimeout(800);
    await poster.screenshot({ path: `${OUT}/today-${colorScheme}.png` });
    await posterContext.close();

    // Snap and Check: the photo flow with a mocked AI; saved once, on the last pass.
    const { context, page: shot } = await open('phone', colorScheme);
    let answer = () => {};
    const answered = new Promise<void>((r) => (answer = r));
    await shot.route('**/api/ai/status', (r) => r.fulfill({ json: AI_READY }));
    await shot.route('**/api/photos/*/recognize', async (r) => {
      await answered;
      await r.fulfill({ json: RECOGNIZED });
    });
    await shot.goto('/');
    await shot.waitForLoadState('networkidle');
    await shot.getByTestId('capture-pick').setInputFiles(PHOTO);
    await shot.waitForTimeout(1500);
    steps[colorScheme].push(await img(shot, 'phone'));
    answer();
    await expect(shot.getByText(RECOGNIZED.dishes[0]!.name)).toBeVisible();
    steps[colorScheme].push(await img(shot, 'phone'));
    if (colorScheme === 'dark') {
      await saveToday(shot);
      await expect(shot.getByRole('heading', { name: 'Today' })).toBeVisible();
      await shot.waitForLoadState('networkidle');
    }
    await context.close();
  }
  // Save: the saved dinner right under «Left», so the drinks and supplements modules are off here.
  const modules = (on: boolean) =>
    page.request.patch('/api/account/settings', {
      data: { waterEnabled: on, supplementsEnabled: on },
    });
  await modules(false);
  for (const colorScheme of ['light', 'dark'] as const) {
    const { context, page: shot } = await open('phone', colorScheme);
    await shot.goto('/');
    await shot.waitForLoadState('networkidle');
    await expect(shot.getByText('750 kcal').first()).toBeInViewport();
    steps[colorScheme].push(await img(shot, 'phone'));
    await context.close();
    await board('steps', colorScheme, steps[colorScheme], STEPS);
  }
  await modules(true);

  // Period report: a saved report with a mocked AI summary. The provider is saved unchecked and
  // unreachable, so the server keeps the snapshot, the generation fails and the route fills the text.
  const status = (await (await page.request.get('/api/admin/ai')).json()) as {
    rev: number | null;
  };
  await page.request.put('/api/admin/ai/settings', {
    data: {
      provider: 'openai-compatible',
      model: 'demo',
      baseUrl: 'http://127.0.0.1:9/v1',
      force: true,
      rev: status.rev ?? null,
    },
  });
  const created = await page.request.post('/api/reports', {
    data: {
      from: localDate(13),
      to: localDate(0),
      today: localDate(0),
      locale: 'en',
    },
  });
  if (!created.ok()) throw new Error(`report: ${await created.text()}`);
  const { id: reportId } = (await created.json()) as { id: number };
  await expect
    .poll(async () => {
      const r = await page.request.get(`/api/reports/${reportId}`);
      return ((await r.json()) as { status: string }).status;
    })
    .not.toBe('pending');
  await page.request.delete('/api/admin/ai/settings');

  // What's inside: food search, drinks, supplements and the period report.
  for (const colorScheme of ['light', 'dark'] as const) {
    const images: string[] = [];
    const { context, page: shot } = await open('phone', colorScheme);
    await shot.goto('/');
    await shot.waitForLoadState('networkidle');
    await shot
      .getByRole('button', { name: /^(Enter manually|Manually)$/ })
      .first()
      .click();
    await shot.getByLabel(/^Name/).fill('yogurt');
    await shot.waitForLoadState('networkidle');
    images.push(await img(shot, 'phone'));
    await shot.goto('/');
    await shot.waitForLoadState('networkidle');
    // The water card right under the sticky header, no half-cut rows above it.
    await shot.locator('.water-card').evaluate((card) => {
      card.scrollIntoView({ block: 'start' });
      const header = Math.max(
        0,
        ...[...document.querySelectorAll('body *')]
          .filter((el) =>
            ['fixed', 'sticky'].includes(getComputedStyle(el).position),
          )
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.top <= 1 && r.bottom < innerHeight / 3)
          .map((r) => r.bottom),
      );
      window.scrollBy(0, card.getBoundingClientRect().top - header - 12);
    });
    images.push(await img(shot, 'phone'));
    await shot.goto('/supplements');
    await shot.waitForLoadState('networkidle');
    images.push(await img(shot, 'phone'));
    await shot.route(`**/api/reports/${reportId}`, async (r) => {
      const res = await r.fetch();
      const json = { ...(await res.json()), status: 'ready', error: null };
      await r.fulfill({ json: { ...json, text: REVIEW, provider: 'Demo' } });
    });
    await shot.goto(`/reports/${reportId}`);
    await expect(shot.getByText(REVIEW.takeaway)).toBeVisible();
    await shot.waitForLoadState('networkidle');
    images.push(await img(shot, 'phone'));
    await context.close();
    await board('features', colorScheme, images, FEATURES);
  }
});
