import { expect, test, type Page } from '@playwright/test';

// OCT-1476: WebKit first laid the calendar's rows out lower than its square days, so the sheet
// scrolled past the start of the period; reopened, the rows overlapped. A retry would hide it.
test.describe.configure({ retries: 0 });

const ID = 'report-rangepickersheet--range';

const setOpen = (page: Page, open: boolean) =>
  page.evaluate(
    ([storyId, value]) =>
      (
        globalThis as unknown as {
          __STORYBOOK_ADDONS_CHANNEL__: {
            emit: (event: string, arg: unknown) => void;
          };
        }
      ).__STORYBOOK_ADDONS_CHANNEL__.emit('updateStoryArgs', {
        storyId,
        updatedArgs: { open: value },
      }),
    [ID, open] as const,
  );

/** The calendar as it stays: the sheet's opening is over and the frame after it is drawn. */
const measure = async (page: Page) => {
  await expect(page.locator('.range--start')).toBeAttached();
  return page.evaluate(async () => {
    await Promise.allSettled(
      document.getAnimations().map((animation) => animation.finished),
    );
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    const grid = document.querySelector('.range__grid')!;
    const box = grid.getBoundingClientRect();
    const start = grid.querySelector('.range--start')!.getBoundingClientRect();
    const heads = grid.querySelector('.pcal__weekday')!.getBoundingClientRect();
    const days = [...grid.querySelectorAll('.range__day')].map((day) =>
      day.getBoundingClientRect(),
    );
    // The next day in the same column starts under this one.
    const overlap = Math.max(
      ...days.map((day) => {
        const below = days.find(
          (d) => d.top > day.top + 1 && Math.abs(d.left - day.left) < 1,
        );
        return below ? day.bottom - below.top : -Infinity;
      }),
    );
    return {
      scrolled: grid.scrollTop > 0,
      hiddenAbove: Math.max(0, Math.round(heads.bottom - start.top)),
      hiddenBelow: Math.max(0, Math.round(start.bottom - box.bottom)),
      overlap: Math.max(0, Math.round(overlap)),
    };
  });
};

const GOOD = { scrolled: true, hiddenAbove: 0, hiddenBelow: 0, overlap: 0 };

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [1280, 800],
] as const) {
  test.describe(`custom period at ${width} px`, () => {
    test.use({ viewport: { width, height } });

    test('the first opening shows the start of the period', async ({
      page,
    }) => {
      await page.goto(`iframe.html?id=${ID}&viewMode=story`);
      expect(await measure(page)).toEqual(GOOD);
    });

    test('every later opening shows it too', async ({ page }) => {
      await page.goto(`iframe.html?id=${ID}&viewMode=story`);
      await measure(page);
      const seen = [];
      for (let i = 0; i < 5; i++) {
        await setOpen(page, false);
        await expect(page.locator('.range__grid')).toHaveCount(0);
        await setOpen(page, true);
        seen.push(await measure(page));
      }
      expect(seen).toEqual(Array(5).fill(GOOD));
    });
  });
}
