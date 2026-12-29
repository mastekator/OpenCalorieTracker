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
    // The app is waiting for the data, the button is where it stays until then (OCT-1478).
    await expect(page.locator('.today__loading > .skeleton')).toBeVisible();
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

test('Today, phone: the loading placeholder does not move the add buttons (OCT-1478)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page);
  // Never answered: the screen keeps loading.
  await page.route('**/api/sync?*', () => {});
  await page.addInitScript(() => {
    const frames: { top: number; shown: boolean }[] = [];
    Object.assign(window, { frames });
    const record = () => {
      const date = document.querySelector('.today__date');
      const tiles = document.querySelector('.today__capture');
      if (date && tiles)
        frames.push({
          // From the date: the screen itself may slide in.
          top: Math.round(
            tiles.getBoundingClientRect().top -
              date.getBoundingClientRect().top,
          ),
          shown: !!document.querySelector('.today__main .skeleton'),
        });
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  await page.goto('/');
  await expect(page.locator('.today__main .skeleton').first()).toBeVisible();
  const frames = await page.evaluate(
    () =>
      new Promise<{ top: number; shown: boolean }[]>((resolve) =>
        // Two frames: the recorder has seen the placeholder too.
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve(
              (
                window as unknown as {
                  frames: { top: number; shown: boolean }[];
                }
              ).frames,
            ),
          ),
        ),
      ),
  );
  const tops = (shown: boolean) => [
    ...new Set(frames.filter((f) => f.shown === shown).map((f) => f.top)),
  ];
  // Still delayed: there are frames without it.
  expect(tops(false)).toHaveLength(1);
  expect(tops(true)).toEqual(tops(false));
});
