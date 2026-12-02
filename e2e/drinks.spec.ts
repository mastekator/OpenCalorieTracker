import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { saveToday, signIn } from './app';

const AI_READY = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Demo',
  baseUrlHost: null,
  refineLimit: null,
};

// The service worker would answer /api/ai/status itself, past page.route.
test.use({ serviceWorkers: 'block' });

test('recognise → save to my drinks → the tile in the drinks row (OCT-660)', async ({
  page,
  browserName,
}) => {
  // The server is shared by the browser projects: a name of its own per run.
  const name = `Coconut latte ${browserName}`;
  await signIn(page);
  const on = await page.request.patch('/api/account/settings', {
    data: { waterEnabled: true },
  });
  expect(on.ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Water' })).toBeVisible();

  // What the mocked AI "recognizes"; no provider is called.
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: AI_READY }));
  await page.route('**/api/photos/*/recognize', (r) =>
    r.fulfill({
      json: {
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
            name,
            grams: 350,
            unit: 'ml',
            kcal: 210,
            proteinG: 4,
            fatG: 11,
            carbsG: 15,
            confidence: 0.8,
            drink: true,
          },
        ],
      },
    }),
  );
  await page
    .getByTestId('capture-pick')
    .setInputFiles(resolve('apps/server/test-photos/crepes-salad.jpg'));

  await page
    .getByRole('button', { name: `Save to my drinks: ${name}` })
    .click();
  const sheet = page.getByRole('dialog', { name: 'To my drinks' });
  await expect(sheet.getByLabel('Name')).toHaveValue(name);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/api/drinks') && r.request().method() === 'POST',
  );
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  const drink = (await (await saved).json()) as { photoId: string | null };
  // Its own copy of the shot (ADR-0008).
  expect(drink.photoId).toEqual(expect.any(String));
  await expect(page.getByText('In my drinks')).toBeVisible();

  await saveToday(page);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  const tile = page.getByRole('button', { name: new RegExp(`^${name}, add`) });
  await expect(tile).toBeVisible();
  await expect(tile.locator('img')).toHaveAttribute(
    'src',
    `/api/photos/${drink.photoId}`,
  );
});
