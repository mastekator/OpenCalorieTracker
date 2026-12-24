import { expect, test, type Page } from '@playwright/test';
import { register } from './app';

// A phone: «Goal» is far below the first screen of the profile.
test.use({ viewport: { width: 390, height: 844 } });

/** A new account that loses weight without a target yet, with a weighing today. */
async function seed(page: Page) {
  await register(page);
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

/** The title is on the screen clear of the bar, with focus, and stays there. */
async function atGoal(page: Page) {
  const title = page.getByRole('heading', { name: 'Goal', exact: true });
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(/\/profile$/);
  const place = () =>
    title.evaluate((el) => {
      const bar = document.querySelector('.navbar')!.getBoundingClientRect();
      const top = el.getBoundingClientRect().top;
      return top >= bar.bottom + 8 && top < innerHeight / 3;
    });
  await expect.poll(place).toBe(true);
  await page.waitForTimeout(500);
  expect(await place()).toBe(true);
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
