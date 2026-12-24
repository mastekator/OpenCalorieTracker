import { expect, test, type Page } from '@playwright/test';
import { register } from './app';

// A phone: «Goal» is far below the first screen of the profile.
test.use({ viewport: { width: 390, height: 844 } });

/** A new account that loses weight without a target yet, with a weighing today. */
async function seed(page: Page, locale?: 'en' | 'ru') {
  await register(page, locale);
  const profile = await page.request.put('/api/profile', {
    data: {
      profile: {
        sex: 'male',
        birthDate: '1990-01-01',
        heightCm: 180,
        weightKg: 80,
        activity: 'moderate',
        goal: 'lose',
        targetWeightKg: null,
        deadline: null,
      },
      manual: null,
    },
  });
  expect(profile.ok()).toBe(true);
}

/** The title is right under the bar (16px), with focus, and stays there. */
async function atGoal(page: Page, name = 'Goal') {
  const title = page.getByRole('heading', { name, exact: true });
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(/\/profile$/);
  // Heights are measured in whole pixels, so up to 1px off.
  const offBy = () =>
    title.evaluate((el) => {
      const bar = document.querySelector('.navbar')!.getBoundingClientRect();
      return Math.abs(el.getBoundingClientRect().top - bar.bottom - 16);
    });
  await expect.poll(offBy).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(await offBy()).toBeLessThanOrEqual(1);
}

test('«Set a goal» opens the profile at «Goal», Back returns in one step (OCT-1324)', async ({
  page,
}) => {
  await seed(page);
  for (const [path, area] of [
    ['/weight', '.weight-screen'],
    ['/', '.weight-card'],
  ] as const) {
    await page.goto(path);
    await page
      .locator(area)
      .locator('.weight-card__goal')
      .getByRole('button')
      .click();
    await atGoal(page);
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.locator(area)).toBeVisible();
  }
});

test('the profile tab opens the profile at its top (OCT-1324)', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(
    page.getByRole('heading', { name: 'Goal', exact: true }),
  ).not.toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

const setGoal = (page: Page) =>
  page.locator('.weight-screen .weight-card__goal').getByRole('button').click();

test('320px, large text, Russian: the wrapped bar does not cover «Goal», offline too (OCT-1324)', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await seed(page, 'ru');
  await page.goto('/weight');
  await page.addStyleTag({ content: 'html { font-size: 24px }' });
  await setGoal(page);
  await atGoal(page, 'Цель');
  // The case itself: the settings icon is on a row of its own.
  expect((await page.locator('.navbar').boundingBox())!.height).toBeGreaterThan(
    100,
  );
  await page.goBack();
  await context.setOffline(true);
  await expect(page.locator('.offline-bar')).toBeVisible();
  await setGoal(page);
  await atGoal(page, 'Цель');
});

test('desktop: the target card is clear of the bar at «Goal» (OCT-1324)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page);
  await page.goto('/weight');
  await setGoal(page);
  await atGoal(page);
  const card = (await page.locator('.profile__aside').boundingBox())!;
  const bar = (await page.locator('.navbar').boundingBox())!;
  expect(card.y).toBeGreaterThanOrEqual(bar.y + bar.height);
});
