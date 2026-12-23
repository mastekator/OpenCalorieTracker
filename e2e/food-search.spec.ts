import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './app';

// The mocked search must not be hidden by the service worker.
test.use({ serviceWorkers: 'block' });

/** Holds the search back; the returned function presses `row` and lets `foods` come before the release. */
async function answerWhilePressed(page: Page, foods: object[]) {
  let respond!: () => void;
  const released = new Promise<void>((resolve) => (respond = resolve));
  await page.route('**/api/foods/search?*', async (r) => {
    await released;
    await r.fulfill({ json: { foods, more: false } });
  });
  return async (row: Locator) => {
    await row.hover();
    await page.mouse.down();
    const answered = page.waitForResponse('**/api/foods/search?*');
    respond();
    await (await answered).finished();
    // Two frames: the app has drawn whatever it does with the answer.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    await page.mouse.up();
  };
}

test('an answer that comes while «Fill in yourself» is pressed does not lose the click (OCT-1332)', async ({
  page,
}) => {
  const press = await answerWhilePressed(page, []);
  await signIn(page);
  await page.getByRole('button', { name: 'Enter manually' }).click();
  const asked = page.waitForRequest('**/api/foods/search?*');
  await page.getByLabel(/^Name/).fill('Pressed pie');
  await asked;
  await press(page.getByRole('button', { name: /^Fill in yourself/ }));
  await expect(page.getByLabel(/^Weight/)).toBeVisible();
});

test('the ingredient picker: results that come above «Enter manually» while it is pressed do not lose the click (OCT-1332)', async ({
  page,
}) => {
  const press = await answerWhilePressed(
    page,
    Array.from({ length: 20 }, (_, i) => ({
      id: `usda:${i}`,
      name: `Pressed pie ${i}`,
      kcal100: 50,
      protein100: 1,
      fat100: 1,
      carbs100: 10,
      per: 'g',
      portions: [],
      last: null,
    })),
  );
  await signIn(page);
  await page.goto('/kitchen/new');
  await page.getByRole('button', { name: 'Ingredient', exact: true }).click();
  const asked = page.waitForRequest('**/api/foods/search?*');
  await page.getByRole('searchbox').fill('Pressed pie');
  await asked;
  await press(page.getByRole('button', { name: /^Enter .*manually/ }));
  await expect(
    page.getByRole('dialog', { name: 'Ingredient, manually' }),
  ).toBeVisible();
});
