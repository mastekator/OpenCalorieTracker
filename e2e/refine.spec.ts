import { expect, test, type Page } from '@playwright/test';
import { recognized, saveToday, serverMeals, unique } from './app';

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

test('Save with an empty «Refine» saves at once (OCT-777)', async ({
  page,
}) => {
  const name = unique('Crepes plain');
  await recognized(page, name);
  await saveToday(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await saved(page, name);
});

test('Save with unsent «Refine» text asks first, «Save without it» saves (OCT-777)', async ({
  page,
}) => {
  const name = unique('Crepes asked');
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

// A real key press: the question opened by Esc must not take the same press as its own (OCT-1578).
test('Esc on a saved meal opens the leave question and leaves it open', async ({
  page,
}) => {
  const name = unique('Crepes escaped');
  await recognized(page, name);
  await saveToday(page);
  await saved(page, name);
  await page.getByText(name).click();
  await expect(page).toHaveURL(/\/meal\//);
  const refine = page.getByRole('textbox', { name: 'What should I fix?' });
  await refine.fill('more salmon');
  await refine.press('Escape');
  const ask = page.getByRole('alertdialog');
  const staysOpen = async (title: string) => {
    await expect(ask).toHaveAccessibleName(title);
    // Closing, if it comes, comes with the same press.
    await page.waitForTimeout(300);
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
  };
  await staysOpen('Refine first?');

  await refine.fill('');
  const weight = page.getByRole('textbox', { name: /^Weight/ }).first();
  const was = await weight.inputValue();
  await weight.fill('100');
  await weight.press('Escape');
  await staysOpen('Save changes?');

  // A dish from a photo put back as it was: nothing to save.
  await weight.fill(was);
  await expect(
    page.getByRole('button', { name: 'Done', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/\/meal\//);
  await expect(ask).toHaveCount(0);
});
