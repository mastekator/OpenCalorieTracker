import { expect, test } from '@playwright/test';

// The demo build on vite preview (ADR-0043): its server runs in the browser.
test('the demo works offline from its own origin', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('./');
  // The sample diary (seed) is on Today.
  await expect(page.getByText('Oatmeal, Banana')).toBeVisible();
  // No install from the demo (AC-4.5).
  await expect(page.locator('link[rel=manifest]')).toHaveCount(0);

  // A sample photo → edit → save.
  await page.getByRole('button', { name: 'Add food' }).last().click();
  await page.getByRole('button', { name: /Lunch plate/ }).click();
  await page.waitForURL(/meal\/new\/edit/);
  await page
    .getByRole('textbox', { name: 'Weight of Green salad' })
    .fill('200');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Crepes with salmon/)).toBeVisible();

  // Reset brings back the sample diary only.
  await page.getByRole('button', { name: 'Reset' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Reset' })
    .click();
  await expect(page.getByText('The demo has been reset')).toBeVisible();
  await expect(page.getByText('Oatmeal, Banana')).toBeVisible();
  await expect(page.getByText(/Crepes with salmon/)).toHaveCount(0);

  // AC-4.4: nothing but the demo's own static files, and no API at all.
  const foreign = requests.filter(
    (url) =>
      !url.startsWith('data:') &&
      !url.startsWith('blob:') &&
      (new URL(url).origin !== origin ||
        new URL(url).pathname.includes('/api/')),
  );
  expect(foreign).toEqual([]);
});
