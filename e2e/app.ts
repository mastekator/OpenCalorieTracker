import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';

/** Seeded by playwright.config.ts as the env admin. */
export const ADMIN = { email: 'e2e@example.com', password: 'E2e-test-pass!7' };
/** The same on the server of routes-width.spec.ts, with a long address. */
export const WIDTH_ADMIN = {
  email: `${'m'.repeat(40)}@${'calories'.repeat(5)}.example.com`,
  password: ADMIN.password,
};

/**
 * The time zone of routes-width.spec.ts, its browser and its server: 12:xx when the run starts, so
 * no midnight falls between the seeding and a test. Kept in the env: the workers, and those started
 * for a retry, take the zone of the run. POSIX sign: Etc/GMT-12 is UTC+12.
 */
export const WIDTH_TZ = (process.env.E2E_WIDTH_TZ ??= (() => {
  const west = new Date().getUTCHours() - 12;
  return `Etc/GMT${west < 0 ? '' : '+'}${west}`;
})());

/** A name of its own per attempt: a retry or a repeat meets what the earlier one left on the server. */
export const unique = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;

export async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
}

/** Signs the context in through the API, as a sign-in in another tab does: the open app is not told. */
export async function login(page: Page, email: string) {
  const res = await page.request.post('/api/auth/login', {
    data: { email, password: ADMIN.password },
  });
  expect(res.ok()).toBe(true);
}

/** A new user; the context is left signed in as them. */
export async function register(page: Page, locale: 'en' | 'ru' = 'en') {
  const email = `switch-${randomUUID()}@example.com`;
  await login(page, ADMIN.email);
  const invite = await page.request.post('/api/admin/invites', {
    data: { email },
  });
  expect(invite.ok()).toBe(true);
  const { url } = (await invite.json()) as { url: string };
  const res = await page.request.post('/api/auth/register', {
    data: {
      token: url
        .split('#')
        .pop()!
        .replace(/^token=/, ''),
      password: ADMIN.password,
      locale,
    },
  });
  expect(res.ok()).toBe(true);
  return email;
}

/** Connects two new accounts through the API, named Anna and Boris; either can send the other a dish. Returns their addresses. */
export async function connect(anna: Page, boris: Page) {
  const emails: string[] = [];
  for (const [page, name] of [
    [anna, 'Anna'],
    [boris, 'Boris'],
  ] as const) {
    emails.push(await register(page));
    const named = await page.request.put('/api/account/name', {
      data: { name },
    });
    expect(named.ok()).toBe(true);
  }
  const invite = await anna.request.post('/api/people/invites', { data: {} });
  expect(invite.ok()).toBe(true);
  const { code } = (await invite.json()) as { code: string };
  const accepted = await boris.request.post('/api/people/invites/accept', {
    data: { code },
  });
  expect(accepted.ok()).toBe(true);
  return { anna: emails[0]!, boris: emails[1]! };
}

/** Adds a meal by hand, with a photo if given; with `sent`, waits until the server has it. */
export async function addMeal(
  page: Page,
  name: string,
  sent = true,
  photo?: string,
) {
  if (photo) await page.getByTestId('capture-pick').setInputFiles(photo);
  else await page.getByRole('button', { name: 'Enter manually' }).click();
  await page.getByLabel(/^Name/).fill(name);
  // The sheet opens as a search; the form comes after «Fill in yourself» (OCT-601),
  // or «Fill in manually» once the database search has found nothing.
  await page
    .getByRole('button', { name: /^Fill in (yourself|manually)/ })
    .click();
  await page.getByLabel(/^Weight/).fill('250');
  await page.getByRole('textbox', { name: /^Calories/ }).fill('120');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const post = sent
    ? page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/meals') && r.request().method() === 'POST',
      )
    : null;
  await saveToday(page);
  if (post) expect((await post).ok()).toBe(true);
  await expect(page.getByText(name)).toBeVisible();
}

/** Saves a new meal on Today: from 00:00 to 03:59 the edit screen defaults it to yesterday (ADR-0009). */
export async function saveToday(page: Page) {
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.waitFor();
  const today = page
    .getByRole('radiogroup', { name: 'Day' })
    .getByRole('radio', { name: 'Today' });
  if (await today.isVisible()) await today.click();
  await save.click();
}

/** The service worker has cached the shell, so the next load works without a network. */
export async function shellCached(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
}

/** Today with the meal: not the sign-in screen and no error state. */
export async function todayShows(page: Page, meal: string) {
  // Exact: the edit screen's heading is «Today, 9:39 AM», and it shows the meal before it is saved.
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(meal)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
}

/** Today's meals as the server has them, read with the page's session. */
export async function serverMeals(page: Page) {
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv'));
  const res = await page.request.get(`/api/days/${today}`);
  expect(res.ok()).toBe(true);
  // The fields these tests read of DayResponse (packages/shared).
  const day = (await res.json()) as {
    meals: {
      items: { name: string; grams: number }[];
      photo: { id: string } | null;
    }[];
  };
  return day.meals;
}

/** Opens the edit screen with one mocked AI dish; no provider is called. Needs `serviceWorkers: 'block'`. */
export async function recognized(
  page: Page,
  name: string,
  extra: Record<string, unknown> = {},
) {
  await signIn(page);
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
  await page.route('**/api/photos/*/recognize', (r) =>
    r.fulfill({
      json: {
        dishes: [
          {
            name,
            grams: 320,
            kcal: 640,
            proteinG: 30,
            fatG: 28,
            carbsG: 62,
            confidence: 0.86,
            ...extra,
          },
        ],
      },
    }),
  );
  await page
    .getByTestId('capture-pick')
    .setInputFiles(resolve('apps/server/test-photos/crepes-salad.jpg'));
  await expect(page.getByText(name)).toBeVisible();
}
