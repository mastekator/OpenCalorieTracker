import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, addMeal, serverMeals, shellCached, todayShows } from './app';

/** Signs the context in through the API, as a sign-in in another tab does: the open app is not told. */
async function login(page: Page, email: string) {
  const res = await page.request.post('/api/auth/login', {
    data: { email, password: ADMIN.password },
  });
  expect(res.ok()).toBe(true);
}

/** A new user; the context is left signed in as them. */
async function register(page: Page) {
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
      locale: 'en',
    },
  });
  expect(res.ok()).toBe(true);
  return email;
}

const dialog = (page: Page) =>
  page.getByRole('alertdialog', { name: 'Sign in with another account?' });
const names = async (page: Page) =>
  (await serverMeals(page)).flatMap((m) => m.items).map((i) => i.name);

/** Anna's app is open with a meal saved offline; Bob exists too. */
async function unsentMeal(page: Page, meal: string) {
  const bob = await register(page);
  const anna = await register(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await shellCached(page);
  await page.context().setOffline(true);
  await addMeal(page, meal, false);
  // The name is on the edit screen too: saved only once Today shows it.
  await todayShows(page, meal);
  return { anna, bob };
}

test('an unsent meal does not reach the user signed in since (ADR-0076)', async ({
  page,
  context,
}) => {
  const meal = 'Unsent Soup';
  const { anna, bob } = await unsentMeal(page, meal);
  await page.close();
  await context.setOffline(false);

  const next = await context.newPage();
  await login(next, bob);
  await next.goto('/');
  await expect(dialog(next)).toBeVisible();
  expect(await names(next)).toEqual([]);
  await next.reload();
  await expect(dialog(next)).toBeVisible();
  expect(await names(next)).toEqual([]);

  // Still in Anna's queue: it goes out once the session is hers again.
  await login(next, anna);
  await next.reload();
  await expect(next.getByText(meal)).toBeVisible();
  await expect.poll(() => names(next), { timeout: 15_000 }).toEqual([meal]);
});

test('a sign-in in the next tab while the app is open: the same (ADR-0076)', async ({
  page,
  context,
}) => {
  const { bob } = await unsentMeal(page, 'Unsent Stew');
  await login(page, bob);
  await context.setOffline(false);
  await expect(dialog(page)).toBeVisible({ timeout: 15_000 });
  expect(await names(page)).toEqual([]);
});
