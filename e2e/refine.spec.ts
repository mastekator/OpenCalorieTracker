import { expect, test, type Page } from '@playwright/test';
import { recognized, saveToday, serverMeals } from './app';

// The service worker would answer /api/ai/status itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const saved = async (page: Page, name: string) =>
  expect
    .poll(async () =>
      (await serverMeals(page)).some((m) =>
        m.items.some((i) => i.name === name),
      ),
    )
    .toBe(true);

// The server is shared by the browser projects: names of their own per run.
test('Save with an empty «Refine» saves at once (OCT-777)', async ({
  page,
  browserName,
}) => {
  const name = `Crepes plain ${browserName}`;
  await recognized(page, name);
  await saveToday(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await saved(page, name);
});

test('Save with unsent «Refine» text asks first, «Save without it» saves (OCT-777)', async ({
  page,
  browserName,
}) => {
  const name = `Crepes asked ${browserName}`;
  await recognized(page, name);
  await page
    .getByRole('textbox', { name: 'What should I fix?' })
    .fill('more salmon');
  await saveToday(page);
  const ask = page.getByRole('alertdialog', { name: 'Refine first?' });
  await expect(ask).toBeVisible();
  const without = ask.getByRole('button', { name: 'Save without it' });
  await expect(without).toBeInViewport();
  await without.click();
  await saved(page, name);
});
