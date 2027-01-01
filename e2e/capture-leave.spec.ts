import { expect, test, type Page } from '@playwright/test';
import { signIn, unique } from './app';

// Only a real browser knows whether the tap still opens a picker (OCT-1575).
test.use({ viewport: { width: 390, height: 844 } });

const PHOTO = 'apps/web/public/pwa-192x192.png';

async function editRecipe(page: Page) {
  await signIn(page);
  const soup = unique('Soup');
  const res = await page.request.post('/api/recipes', {
    data: {
      name: soup,
      cookedG: null,
      servings: 2,
      note: null,
      photoId: null,
      ingredients: [
        {
          name: 'Potato',
          grams: 200,
          kcal: 150,
          proteinG: 4,
          fatG: 0,
          carbsG: 33,
          source: 'manual',
        },
      ],
      steps: [],
      per100: null,
      servingG: null,
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { id } = (await res.json()) as { id: number };
  // The editor opens from the local copy: wait until the recipe is in it.
  await page.goto('/kitchen');
  await expect(page.getByText(soup)).toBeVisible();
  await page.goto(`/kitchen/${id}/edit`);
  const name = unique('Borscht');
  await page.getByLabel('Name', { exact: true }).fill(name);
  return name;
}

test('the camera over an unsaved recipe: Stay, Don’t save', async ({
  page,
}) => {
  const name = await editRecipe(page);
  let choosers = 0;
  page.on('filechooser', () => choosers++);
  await page.getByRole('button', { name: 'Take a photo of food' }).click();
  await page.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  expect(choosers).toBe(0);

  await page.getByRole('button', { name: 'Take a photo of food' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Don’t save' }).click(),
  ]);
  // Until a photo is chosen the recipe is still there.
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  await chooser.setFiles(PHOTO);
  await expect(page).toHaveURL(/\/meal\/new/);
  await expect(page.getByRole('alertdialog')).toBeHidden();
});

test('the camera over an unsaved recipe: Save and leave', async ({ page }) => {
  const name = await editRecipe(page);
  await page.getByRole('button', { name: 'Take a photo of food' }).click();
  const put = page.waitForResponse((r) => r.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Save and leave' }).click();
  expect(await (await put).json()).toMatchObject({ name });
  const menu = page.getByRole('dialog').getByText('Take photo');
  await expect(menu).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    menu.click(),
  ]);
  await chooser.setFiles(PHOTO);
  await expect(page).toHaveURL(/\/meal\/new/);
  await expect(page.getByRole('alertdialog')).toBeHidden();
});
