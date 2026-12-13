import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './app';

// The service worker would answer the API itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const PHOTO = resolve('apps/server/test-photos/crepes-salad.jpg');

/** Signs in with supplements on, AI «ready» and the photo answered by `reply`; opens «Add». */
async function openAdd(page: Page, reply: Record<string, unknown>) {
  await signIn(page);
  const settings = await page.request.patch('/api/account/settings', {
    data: { supplementsEnabled: true },
  });
  expect(settings.ok()).toBe(true);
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
  await page.route('**/api/supplements/photo?*', (r) =>
    r.fulfill({ json: reply }),
  );
  await page.goto('/supplements');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

/** «Take a photo» opens the system picker at once; the test answers it. */
async function takePhoto(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Take a photo').click();
  await (await chooser).setFiles(PHOTO);
}

test('a supplement photo opens the filled form, Save adds it (OCT-931)', async ({
  page,
  browserName,
}) => {
  const name = `Vitamin D3 ${browserName} ${Date.now()}`;
  await openAdd(page, {
    draft: { name, doseAmount: 2000, doseUnit: 'iu' },
    source: 'base',
    barcode: { code: '4006381333931', status: 'found' },
    label: 'label',
  });
  await takePhoto(page);
  await expect(
    page.getByText('Name from the database by barcode, doses from the label'),
  ).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(name)).toBeVisible();
});

test('nothing read: «Enter manually» opens a blank form (OCT-931)', async ({
  page,
}) => {
  await openAdd(page, {
    draft: { name: null, doseAmount: null, doseUnit: null },
    source: 'none',
    barcode: { code: null, status: 'unread' },
    label: 'not_found',
  });
  await takePhoto(page);
  await expect(page.getByText('Couldn’t read the bottle')).toBeVisible();
  await page.getByRole('button', { name: 'Enter manually' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('');
});
