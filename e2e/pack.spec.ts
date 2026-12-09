import { expect, test } from '@playwright/test';
import { recognized, saveToday, serverMeals } from './app';

// The service worker would answer /api/ai/status itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

// The server is shared by the browser projects: names of their own per run.
test('an AI package without a product is counted in pieces, saved in grams (OCT-796)', async ({
  page,
  browserName,
}) => {
  const name = `Cutlets ${browserName}`;
  await recognized(page, name, { grams: 480, packG: 480, pieces: 3 });
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('radio', { name: 'Package' })).toBeChecked();
  await sheet.getByRole('radio', { name: 'Pieces' }).click();
  await sheet.getByRole('button', { name: 'Less by 1 piece' }).click();
  await sheet.getByRole('button', { name: 'Less by 1 piece' }).click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await saveToday(page);
  await expect
    .poll(
      async () =>
        (await serverMeals(page))
          .flatMap((m) => m.items)
          .find((i) => i.name === name)?.grams,
    )
    .toBe(160);
});

// OCT-914: a package with its nutrition table read came as grams only.
test('a label dish is counted in package shares (OCT-914)', async ({
  page,
  browserName,
}) => {
  const name = `Marshmallow ${browserName}`;
  await recognized(page, name, {
    grams: 51,
    kcal: 168,
    label: true,
    confidence: 1,
    packG: 102,
  });
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('radio', { name: 'Package' })).toBeVisible();
  await sheet.getByRole('radio', { name: 'Package' }).click();
  await sheet.getByRole('button', { name: '¼', exact: true }).click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await saveToday(page);
  await expect
    .poll(
      async () =>
        (await serverMeals(page))
          .flatMap((m) => m.items)
          .find((i) => i.name === name)?.grams,
    )
    .toBe(25.5);
});

test('a label dish without its package weight gets it typed in, then shares (OCT-914)', async ({
  page,
  browserName,
}) => {
  const name = `Wafers ${browserName}`;
  await recognized(page, name, { grams: 51, label: true, confidence: 1 });
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Add package weight' }).click();
  await sheet.getByLabel('Package weight (net)').fill('102');
  await expect(sheet.getByRole('radio', { name: 'Package' })).toBeVisible();
});
