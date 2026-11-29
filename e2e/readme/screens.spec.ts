import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test, type APIRequestContext, type Page } from '@playwright/test';
import { expect } from '@playwright/test';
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
}

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
} as const;

// Left to right in the collage, all scaled to one height.
const SHOTS: [device: keyof typeof VIEWPORTS, path: string][] = [
  ['tablet', '/week'],
  ['desktop', '/'],
  ['phone', '/'],
];
const HEIGHT = 325;

const collage = (images: string[]) => `<!doctype html>
<style>
  body { margin: 0; display: flex; gap: 24px; align-items: flex-end; justify-content: center; padding: 24px; width: fit-content; }
  img { height: ${HEIGHT}px; border-radius: 12px; box-shadow: 0 0 0 1px rgb(127 127 127 / 0.3), 0 8px 24px rgb(0 0 0 / 0.18); }
  img.phone { border-radius: 16px; }
</style>
${images.join('')}`;

test('README screenshots', async ({ browser, page }) => {
  test.setTimeout(180_000);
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
  await mkdir(OUT, { recursive: true });
  const storageState = await page.context().storageState();
  for (const colorScheme of ['light', 'dark'] as const) {
    const images: string[] = [];
    for (const [device, path] of SHOTS) {
      const context = await browser.newContext({
        viewport: VIEWPORTS[device],
        deviceScaleFactor: 2,
        colorScheme,
        locale: 'en-US',
        storageState,
      });
      const shot: Page = await context.newPage();
      await shot.goto(path);
      await shot.waitForLoadState('networkidle');
      await shot.waitForTimeout(800);
      const png = await shot.screenshot();
      images.push(
        `<img class="${device}" alt="" src="data:image/png;base64,${png.toString('base64')}">`,
      );
      await context.close();
    }
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      colorScheme,
    });
    const board = await context.newPage();
    await board.setContent(collage(images));
    await board
      .locator('body')
      .screenshot({
        path: `${OUT}/screens-${colorScheme}.png`,
        omitBackground: true,
      });
    await context.close();
  }
});
