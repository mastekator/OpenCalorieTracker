import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn } from './app';

// An 80-char name with spaces and one without: neither may widen Today (OCT-932).
const spaced = (tag: string) =>
  `Doctor's Best High Absorption Magnesium Glycinate Lysinate Chelated ${tag}`
    .padEnd(80, 'x')
    .slice(0, 80);
const solid = (tag: string) => `Magnesium${tag}`.padEnd(80, 'm');

test('long supplement, dish and drink names keep Today within the window (OCT-932)', async ({
  page,
  browserName,
}) => {
  await signIn(page);
  const day = await page.evaluate(() => new Date().toLocaleDateString('sv'));
  const settings = await page.request.patch('/api/account/settings', {
    data: { waterEnabled: true, supplementsEnabled: true },
  });
  expect(settings.ok()).toBe(true);

  const word = solid(browserName);
  const names = [spaced(browserName), word];
  for (const name of names) {
    const supp = await page.request.post('/api/supplements', {
      data: {
        name,
        doseAmount: null,
        doseUnit: null,
        timesPerDay: 1,
        note: null,
        date: day,
      },
    });
    expect(supp.ok()).toBe(true);
    const meal = await page.request.post('/api/meals', {
      data: {
        clientId: randomUUID(),
        eatenAt: new Date().toISOString(),
        tzOffsetMin: 0,
        localDate: day,
        mealType: 'snack',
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
    expect(meal.ok()).toBe(true);
  }
  // An own drink's name stops at 40 characters.
  const drink = await page.request.post('/api/drinks', {
    data: {
      name: solid(browserName).slice(0, 40),
      illustration: 'drinks',
      countsWater: true,
      kcal: 40,
      proteinG: 1,
      fatG: 1,
      carbsG: 5,
    },
  });
  expect(drink.ok()).toBe(true);

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    await expect(page.getByText(word).first()).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: new RegExp(`^${word.slice(0, 40)}, add`),
      }),
    ).toBeVisible();
    const { scroll, inner } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(scroll, `scrollWidth at ${width}px`).toBe(inner);
  }
});
