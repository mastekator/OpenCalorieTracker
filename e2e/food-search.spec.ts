import { expect, test } from '@playwright/test';
import { signIn } from './app';

// The mocked search must not be hidden by the service worker.
test.use({ serviceWorkers: 'block' });

test('an answer that comes while «Fill in yourself» is pressed does not lose the click (OCT-1332)', async ({
  page,
}) => {
  let respond!: () => void;
  const released = new Promise<void>((resolve) => (respond = resolve));
  await page.route('**/api/foods/search?*', async (r) => {
    await released;
    await r.fulfill({ json: { foods: [], more: false } });
  });
  await signIn(page);
  await page.getByRole('button', { name: 'Enter manually' }).click();
  const asked = page.waitForRequest('**/api/foods/search?*');
  await page.getByLabel(/^Name/).fill('Pressed pie');
  await asked;

  await page.getByRole('button', { name: /^Fill in yourself/ }).hover();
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
  await expect(page.getByLabel(/^Weight/)).toBeVisible();
});
