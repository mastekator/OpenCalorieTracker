import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { register } from './app';

/** A new account with a norm and three days far below it: the review links to «Calories». */
async function openReport(page: Page) {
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
  const at = (ago: number) => new Date(Date.now() - ago * 86_400_000);
  const day = (ago: number) => at(ago).toLocaleDateString('sv');
  for (const ago of [1, 2, 3]) {
    const meal = await page.request.post('/api/meals', {
      data: {
        clientId: randomUUID(),
        eatenAt: at(ago).toISOString(),
        tzOffsetMin: -at(ago).getTimezoneOffset(),
        localDate: day(ago),
        mealType: 'lunch',
        items: [
          {
            name: 'Rice',
            grams: 100,
            kcal: 1200,
            proteinG: 40,
            fatG: 40,
            carbsG: 170,
            source: 'manual',
          },
        ],
      },
    });
    expect(meal.ok()).toBe(true);
  }
  await page.goto(`/report?from=${day(7)}&to=${day(1)}`);
}

for (const width of [320, 390]) {
  test(`${width}px: a link about calories shows «Calories» right under the bar (OCT-1365)`, async ({
    page,
  }) => {
    // Low enough for the page to scroll «Calories» up to the bar.
    await page.setViewportSize({ width, height: 640 });
    await openReport(page);
    await page.getByRole('button', { name: /^Below the target on/ }).click();
    const title = page.locator('[data-section="calories"] > summary');
    await expect(title).toBeFocused();
    // Heights are measured in whole pixels, so up to 1px off.
    const offBy = () =>
      title.evaluate((el) => {
        const bar = document.querySelector('.navbar')!.getBoundingClientRect();
        return Math.abs(el.getBoundingClientRect().top - bar.bottom - 16);
      });
    await expect.poll(offBy).toBeLessThanOrEqual(1);
    await page.waitForTimeout(500);
    expect(await offBy()).toBeLessThanOrEqual(1);
  });
}
