import { expect, test } from '@playwright/test';
import { register } from './app';

// The held-back sync must not be answered by the service worker.
test.use({ serviceWorkers: 'block' });

for (const { name, width, button } of [
  { name: 'desktop', width: 1280, button: 'Enter manually' },
  { name: 'phone', width: 390, button: 'Manually' },
])
  test(`Today, ${name}: data that comes while «${button}» is pressed does not lose the click (OCT-1475)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    // An account of its own: the cards that come with the data stand above the button.
    await register(page);
    const settings = await page.request.patch('/api/account/settings', {
      data: { waterEnabled: true, supplementsEnabled: true },
    });
    expect(settings.ok()).toBe(true);

    let respond!: () => void;
    const pressed = new Promise<void>((resolve) => (respond = resolve));
    await page.route('**/api/sync?*', async (r) => {
      await pressed;
      await r.continue();
    });
    await page.goto('/');
    // It comes 300 ms later and moves the button too: the press must land on the button.
    await expect(page.locator('.today__main > .skeleton')).toBeVisible();
    await page.getByRole('button', { name: button, exact: true }).hover();
    await page.mouse.down();
    const synced = page.waitForResponse('**/api/sync?*');
    respond();
    await (await synced).finished();
    // Long enough for the data to be stored and drawn; held, it leaves nothing to wait for.
    await page.waitForTimeout(1000);
    await page.mouse.up();
    await expect(page.getByLabel(/^Name/)).toBeVisible();
  });
