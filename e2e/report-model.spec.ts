import { expect, test } from '@playwright/test';
import { signIn } from './app';

// The service worker would answer /api/admin/ai itself, past page.route.
test.use({ serviceWorkers: 'block' });

// A 40-character model id without spaces may not widen the AI settings (OCT-942).
const ID = 'm'.repeat(40);

test('a long report model id and its check keep the AI settings within the window (OCT-942, OCT-959)', async ({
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
  // OCT-959: a complete report check of that model, the second line under the id.
  await page.route('**/api/admin/ai/tests', (r) =>
    r.fulfill({
      json: [
        {
          id: 1,
          kind: 'report',
          provider: 'openai',
          model: ID,
          status: 'done',
          stopReason: null,
          appVersion: '0.8.0',
          promptVersion: 2,
          testSet: 2,
          currentSet: 2,
          startedAt: Date.now(),
          finishedAt: Date.now(),
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          passed: 5,
          total: 7,
          msPerPhoto: null,
        },
      ],
    }),
  );
  await page.goto('/settings/admin/ai');
  const check = page.getByText(/^Report check: 5 of 7 · /);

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
    // Only the id is cut: the check line is whole and inside the window.
    await expect(check).toBeVisible();
    const line = (await check.boundingBox())!;
    expect(
      line.x + line.width,
      `check right edge at ${width}px`,
    ).toBeLessThanOrEqual(inner);
    expect(
      await check.evaluate((e) => e.scrollWidth <= e.clientWidth),
      `check not clipped at ${width}px`,
    ).toBe(true);
  }
  // At 320 px the id does not fit: an ellipsis, the full id in title.
  await page.setViewportSize({ width: 320, height: 800 });
  expect(
    await page.getByTitle(ID).evaluate((e) => e.scrollWidth > e.clientWidth),
  ).toBe(true);
});
