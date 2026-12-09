import { expect, test } from '@playwright/test';
import { signIn } from './app';

// The service worker would answer /api/admin/ai itself, past page.route.
test.use({ serviceWorkers: 'block' });

// A 40-character model id without spaces may not widen the AI settings (OCT-942).
const ID = 'm'.repeat(40);

test('a long report model id keeps the AI settings within the window (OCT-942)', async ({
  page,
}) => {
  await signIn(page);
  // Saving a report model needs a provider that lists it: the saved state is mocked instead.
  await page.route('**/api/admin/ai', async (r) => {
    const res = await r.fetch();
    r.fulfill({
      response: res,
      json: {
        ...(await res.json()),
        provider: 'openai',
        providerName: 'OpenAI',
        model: 'gpt-4o-mini',
        keySet: true,
        source: 'admin',
        keyLast4: '1234',
        keyUnreadable: false,
        savedInactive: false,
        reportModel: ID,
      },
    });
  });
  await page.goto('/settings/admin/ai');

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const id = page.getByTitle(ID);
    await expect(id).toBeVisible();
    const { scroll, inner } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(scroll, `scrollWidth at ${width}px`).toBe(inner);
    // The list clips a widened row, hiding it from scrollWidth: the line around the id stays inside.
    const box = (await id.locator('..').boundingBox())!;
    expect(
      box.x + box.width,
      `id line right edge at ${width}px`,
    ).toBeLessThanOrEqual(inner);
  }
});
