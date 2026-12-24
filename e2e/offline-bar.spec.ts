import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { ADMIN, signIn, unique } from './app';

// Requests are mocked past the service worker; the safe area of a notched iPhone comes from CDP.
test.use({ serviceWorkers: 'block' });
test.skip(({ browserName }) => browserName !== 'chromium', 'CDP only');

const SAFE_TOP = 59;
const HEIGHT = 844;
const PHOTO = resolve('apps/server/test-photos/crepes-salad.jpg');
const PHONES = [320, 390];

const TEXT = {
  en: {
    offline: 'Offline · everything is saved on this device',
    server: 'Server unavailable · saved on this device',
    cancel: 'Cancel',
    retry: 'Try again',
    recalculate: 'Recalculate',
  },
  ru: {
    offline: /^Офлайн/,
    server: /^Сервер недоступен/,
    cancel: 'Отмена',
    retry: 'Повторить',
    recalculate: 'Пересчитать',
  },
};

const notch = async (page: Page) =>
  (await page.context().newCDPSession(page)).send(
    'Emulation.setSafeAreaInsetsOverride',
    { insets: { top: SAFE_TOP } },
  );

/** The bar is a strip from edge to edge at the top, and `below` starts under it. */
async function barOnTop(
  page: Page,
  text: string | RegExp,
  below: string,
  widths = PHONES,
) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.evaluate(() => window.scrollTo(0, 0));
    const bar = page.locator('.offline-bar');
    await expect(bar).toHaveText(text);
    await expect(async () => {
      const b = (await bar.boundingBox())!;
      const next = (await page.locator(below).boundingBox())!;
      expect(b, `bar at ${width}px`).toMatchObject({ x: 0, y: 0, width });
      // The notch is above the text once.
      expect(b.height).toBeGreaterThan(SAFE_TOP);
      expect(b.height).toBeLessThan(SAFE_TOP * 2);
      expect(next.y, `${below} at ${width}px`).toBeGreaterThanOrEqual(
        b.y + b.height - 0.5,
      );
    }).toPass({ timeout: 5000 });
  }
}

const noScroll = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      ),
    )
    .toBe(0);

async function seedMeal(page: Page, name: string, photo: boolean) {
  let photoId: string | undefined;
  if (photo) {
    const up = await page.request.post('/api/photos', {
      headers: { 'content-type': 'image/jpeg' },
      data: readFileSync(PHOTO),
    });
    photoId = ((await up.json()) as { photoId: string }).photoId;
  }
  const res = await page.request.post('/api/meals', {
    data: {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: await page.evaluate(() => new Date().toLocaleDateString('sv')),
      mealType: 'snack',
      ...(photoId && { photoId, recalcOffer: true }),
      items: [
        {
          name,
          grams: 100,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    },
  });
  expect(res.ok()).toBe(true);
}

for (const locale of ['en', 'ru'] as const)
  for (const flow of ['new', 'recalc'] as const)
    test(`recognition (${flow}, ${locale}): the bar leaves the header whole (OCT-980)`, async ({
      page,
      context,
    }) => {
      const t = TEXT[locale];
      const name = unique('Notch pie');
      await notch(page);
      const login = await page.request.post('/api/auth/login', { data: ADMIN });
      expect(login.ok()).toBe(true);
      // The account's language, without changing it for the other specs on this server.
      await page.route('**/api/sync?*', async (r) => {
        const res = await r.fetch();
        const json = (await res.json()) as { settings?: { locale: string } };
        if (json.settings) json.settings.locale = locale;
        await r.fulfill({ response: res, json });
      });
      await page.route('**/api/ai/status', (r) =>
        r.fulfill({
          json: {
            recognition: 'ready',
            interview: 'ready',
            providerName: 'Demo',
            baseUrlHost: null,
            refineLimit: null,
          },
        }),
      );
      if (flow === 'recalc') await seedMeal(page, name, true);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', locale);

      // Off the server: the photo fails to upload, or the saved one to be recognized.
      let down: 'abort' | 'hang' = 'abort';
      const recalculate = page.getByRole('button', {
        name: t.recalculate,
        exact: true,
      });
      const hung: Route[] = [];
      const answer = (r: Route) =>
        down === 'abort' ? r.abort() : void hung.push(r);
      if (flow === 'recalc') {
        await page.getByText(name).click();
        await recalculate.waitFor();
        await page.route(/\/api\//, answer);
        await recalculate.click();
      } else {
        await page.getByTestId('capture-pick').waitFor({ state: 'attached' });
        await page.route(/\/api\//, answer);
        await page.getByTestId('capture-pick').setInputFiles(PHOTO);
      }

      const cancel = page
        .locator('.navbar')
        .getByRole(flow === 'recalc' ? 'button' : 'link', { name: t.cancel });
      const check = async (text: string | RegExp) => {
        await barOnTop(page, text, '.navbar__bar');
        await cancel.click({ trial: true });
      };
      const waiting = page.locator('.recog__wait');
      const alert = page.locator('.recog').getByRole('alert');

      await expect(alert).toBeVisible();
      await check(t.server);

      down = 'hang';
      await alert.getByRole('button', { name: t.retry }).click();
      await expect(waiting).toBeVisible();
      await check(t.server);

      await context.setOffline(true);
      await expect(waiting).toBeVisible();
      await check(t.offline);

      // The requests fail without a network: the «No connection» state.
      down = 'abort';
      for (const r of hung) await r.abort();
      await expect(alert).toBeVisible();
      await check(t.offline);
      await cancel.click();
      await expect(page.locator('.recog')).toHaveCount(0);
    });

test('sign-in: the bar spans the window and adds no scrolling (OCT-980)', async ({
  page,
  context,
}) => {
  await notch(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  await context.setOffline(true);
  for (const width of [...PHONES, 1280]) {
    await barOnTop(page, 'No connection', '.login__header', [width]);
    await noScroll(page);
  }
});

test('editing and cooking: the bar spans the window (OCT-980)', async ({
  page,
  context,
}) => {
  await notch(page);
  await signIn(page);
  const name = unique('Notch pie');
  await seedMeal(page, name, false);
  const recipe = await page.request.post('/api/recipes', {
    data: {
      name: 'Notch soup',
      cookedG: null,
      servings: null,
      note: null,
      photoId: null,
      ingredients: [
        {
          name: 'Rice',
          grams: 100,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
      steps: [{ text: 'Boil', photoId: null }],
      per100: null,
      servingG: null,
    },
  });
  expect(recipe.ok(), await recipe.text()).toBe(true);
  const { id } = (await recipe.json()) as { id: number };
  const widths = [...PHONES, 1280];

  await page.reload();
  await page.getByText(name).click();
  await page.locator('.meal-edit__window').waitFor();
  await context.setOffline(true);
  for (const width of widths) {
    await barOnTop(page, TEXT.en.offline, '.meal-edit__window', [width]);
    await noScroll(page);
    // Retried: the bar's height follows a resize a moment later.
    await expect(async () => {
      const win = (await page.locator('.meal-edit__window').boundingBox())!;
      expect(win.y + win.height).toBeLessThanOrEqual(HEIGHT);
      const nav = (await page.locator('.navbar').boundingBox())!;
      expect(nav.y, `header at ${width}px`).toBeCloseTo(win.y, 0);
    }).toPass({ timeout: 5000 });
  }

  await context.setOffline(false);
  await page.goto(`/kitchen/${id}/cook`);
  await page.locator('.cook').waitFor();
  await context.setOffline(true);
  for (const width of widths) {
    await barOnTop(page, TEXT.en.offline, '.navbar__bar', [width]);
    await noScroll(page);
  }
});
