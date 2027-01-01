import { expect, test, type Page } from '@playwright/test';
import { register } from './app';

// Only a real browser has the history, the focus and the inert page under a sheet (OCT-1573).
test.use({ viewport: { width: 390, height: 844 } });

async function seed(page: Page) {
  await register(page);
  const now = new Date();
  const tzOffsetMin = -now.getTimezoneOffset();
  for (const [name, fatG] of [
    ['Omelette', 19],
    ['Soup', 6],
  ] as const) {
    const res = await page.request.post('/api/meals', {
      data: {
        clientId: crypto.randomUUID(),
        eatenAt: now.toISOString(),
        tzOffsetMin,
        localDate: new Date(now.getTime() + tzOffsetMin * 60_000)
          .toISOString()
          .slice(0, 10),
        mealType: 'lunch',
        items: [
          {
            name,
            grams: 100,
            kcal: 200,
            proteinG: 5,
            fatG,
            carbsG: 5,
            source: 'manual',
          },
        ],
      },
    });
    expect(res.ok(), await res.text()).toBe(true);
  }
  await page.goto('/');
}

test('from a source of fat back to the list; «Undo» of a delete works over it', async ({
  page,
}) => {
  await seed(page);
  const stat = page.getByRole('button', { name: /^Fat: 25/ });
  await stat.click();
  const sheet = page.getByRole('dialog', { name: 'Fat' });
  const row = sheet.getByRole('button', { name: /^Omelette/ });
  await row.click();
  await expect(page).toHaveURL(/\/meal\//);
  await page.goBack();
  await expect(row).toBeFocused();

  await row.click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await expect(sheet.getByRole('button', { name: /^Soup/ })).toBeVisible();
  await expect(row).toBeHidden();
  await expect(sheet.getByRole('heading', { name: 'Fat' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Undo' }).click();
  await expect(row).toBeVisible();

  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await expect(stat).toBeFocused();
});

test('closing or deleting a drink opened by a tap keeps the place in the list', async ({
  page,
}) => {
  await seed(page);
  const now = new Date();
  const tzOffsetMin = -now.getTimezoneOffset();
  const res = await page.request.post('/api/drink-entries', {
    data: {
      clientId: crypto.randomUUID(),
      date: new Date(now.getTime() + tzOffsetMin * 60_000)
        .toISOString()
        .slice(0, 10),
      takenAt: now.toISOString(),
      ml: 200,
      photo: {
        name: 'Cocoa',
        illustration: 'drinks',
        kcal: 160,
        proteinG: 6,
        fatG: 8,
        carbsG: 16,
        countsWater: true,
      },
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  await page.goto('/');

  await page.getByRole('button', { name: /^Fat: 33/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Fat' });
  const row = sheet.getByRole('button', { name: /^Cocoa/ });
  const drink = page.getByRole('dialog', { name: 'Drink', exact: true });
  await row.click();
  await drink.getByRole('button', { name: 'Close' }).click();
  await expect(drink).toBeHidden();
  await expect(row).toBeFocused();

  await row.click();
  await drink.getByRole('button', { name: 'Delete entry' }).click();
  await expect(row).toBeHidden();
  await expect(sheet.getByRole('heading', { name: 'Fat' })).toBeFocused();
});
