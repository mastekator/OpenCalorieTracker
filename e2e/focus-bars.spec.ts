import { expect, test, type Page } from '@playwright/test';
import { register } from './app';

// Keyboard focus stops between the bars, whole, ring included (OCT-1387).
const BARS =
  '.navbar, .offline-bar, .tabbar, .tabbar__camera, .save-bar, .report-bar, .cook__bar';
const WIDTHS = [320, 390, 1280];
const LONG_STEP = 'Boil it slowly. '.repeat(40).trim();

/** What is wrong with the focused element's place; null when it is seen whole. */
const hidden = (page: Page) =>
  page.evaluate((bars) => {
    const el = document.activeElement;
    if (!el || el === document.body || el.closest(`${bars}, .sidebar`))
      return null;
    const RING = 4;
    const box = el.getBoundingClientRect();
    let top = 0;
    let bottom = innerHeight;
    for (const bar of document.querySelectorAll(bars)) {
      const css = getComputedStyle(bar);
      const r = bar.getBoundingClientRect();
      const camera = bar.matches('.tabbar__camera');
      if (!r.height || (css.position === 'static' && !camera)) continue;
      if (bar.matches('.navbar, .offline-bar')) top = Math.max(top, r.bottom);
      // A sticky block back in the flow covers nothing.
      else if (camera || r.bottom >= innerHeight - parseFloat(css.bottom) - 1)
        bottom = Math.min(bottom, r.top);
    }
    // Taller than the free space: its top must be seen.
    const tall = box.height + 2 * RING > bottom - top;
    const ok =
      box.top - RING >= top - 1 && (tall || box.bottom + RING <= bottom + 1);
    return ok
      ? null
      : `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 40)}" ${box.top}-${box.bottom}, free ${top}-${bottom}`;
  }, BARS);

/** Tabs from the top of the page to its end and back; returns what was hidden on the way. */
async function walk(page: Page, browserName: string) {
  // Safari's Tab skips buttons and links; with Alt it does not.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
  const bad: string[] = [];
  let down = 0;
  let up = 0;
  const step = async (key: string) => {
    await page.keyboard.press(key);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => done(null))),
    );
    const wrong = await hidden(page);
    if (wrong) bad.push(`${key}: ${wrong}`);
    return page.evaluate(() => {
      const el = document.activeElement;
      return !!el && el !== document.body;
    });
  };
  // Past the last element focus leaves the page, and from there Shift+Tab goes up the whole of it.
  while (down < 150 && (await step(tab))) down++;
  while (up < 150 && (await step(back))) up++;
  return { bad, seen: up };
}

/** Focus on each element inside the bars leaves the page where it is. */
async function barsKeepScroll(page: Page, bar: string) {
  await page.evaluate(() =>
    scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2),
  );
  const moved = await page.evaluate((selector) => {
    const from = scrollY;
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(
      `${selector} :is(a, button)`,
    )) {
      if (!el.offsetParent) continue;
      el.focus();
      if (Math.abs(scrollY - from) > 1)
        out.push(`${el.textContent}: ${from} → ${scrollY}`);
    }
    return out;
  }, bar);
  expect(moved).toEqual([]);
}

async function post(page: Page, path: string, data: unknown) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

test.describe('focus and the bars', () => {
  test.slow();

  for (const width of WIDTHS) {
    test.describe(`${width}px`, () => {
      test.use({ viewport: { width, height: 700 } });

      test('the fridge', async ({ page, browserName }) => {
        // A notch and a home indicator, where the browser can fake them.
        if (browserName === 'chromium')
          await (
            await page.context().newCDPSession(page)
          ).send('Emulation.setSafeAreaInsetsOverride', {
            insets: { top: 59, bottom: 34 },
          });
        await register(page);
        await post(page, '/api/fridge/items', {
          items: Array.from({ length: 25 }, (_, i) => ({
            name: `Product ${i + 1}`,
            qty: 100,
            unit: 'g',
            source: 'manual',
          })),
        });
        await page.goto('/kitchen');
        await page.getByRole('radio', { name: 'Fridge', exact: true }).click();
        await page.getByRole('button', { name: '19 more items' }).click();
        await expect(page.getByText('Product 25')).toBeVisible();
        await page.evaluate(() => {
          (document.activeElement as HTMLElement).blur();
          scrollTo(0, 0);
        });
        const { bad, seen } = await walk(page, browserName);
        expect(seen).toBeGreaterThan(25);
        expect(bad).toEqual([]);
        await barsKeepScroll(page, ':is(.navbar, .tabbar)');
      });

      test('the profile with its Save block', async ({ page, browserName }) => {
        await register(page);
        const res = await page.request.put('/api/profile', {
          data: {
            profile: {
              sex: 'male',
              birthDate: '1990-01-01',
              heightCm: 180,
              weightKg: 80,
              activity: 'moderate',
              goal: 'lose',
              targetWeightKg: null,
              deadline: null,
            },
            manual: null,
          },
        });
        expect(res.ok()).toBe(true);
        await page.goto('/profile');
        await page.getByLabel(/^Height/).fill('181');
        await expect(page.locator('.save-bar')).toBeVisible();
        await page.evaluate(() => {
          (document.activeElement as HTMLElement).blur();
          scrollTo(0, 0);
        });
        const { bad, seen } = await walk(page, browserName);
        expect(seen).toBeGreaterThan(10);
        expect(bad).toEqual([]);
        await barsKeepScroll(page, ':is(.navbar, .tabbar)');
        if (width < 1024) await barsKeepScroll(page, '.save-bar');
      });

      test('the diary with its date field', async ({ page, browserName }) => {
        await register(page);
        // Low enough for an empty day to scroll.
        await page.setViewportSize({ width, height: 480 });
        await page.goto('/diary');
        await expect(page.locator('.day-pager__input')).toBeVisible();
        const { bad, seen } = await walk(page, browserName);
        expect(seen).toBeGreaterThan(3);
        expect(bad).toEqual([]);
      });

      test('cook mode', async ({ page }) => {
        await register(page);
        const recipe = await post(page, '/api/recipes', {
          name: 'Long soup',
          cookedG: null,
          servings: null,
          note: null,
          photoId: null,
          ingredients: [
            {
              name: 'Rice',
              grams: 100,
              kcal: 100,
              proteinG: 1,
              fatG: 1,
              carbsG: 1,
              source: 'manual',
            },
          ],
          steps: [
            { text: LONG_STEP, photoId: null },
            { text: LONG_STEP, photoId: null },
          ],
          per100: null,
          servingG: null,
        });
        const { id } = (await recipe.json()) as { id: number };
        // The cook screen opens for a recipe the app already has.
        await page.goto('/kitchen');
        await page.getByRole('link', { name: /Long soup/ }).waitFor();
        await page.goto(`/kitchen/${id}/cook`);
        await page.locator('.cook__bar').waitFor();
        await barsKeepScroll(page, ':is(.navbar, .cook__bar)');
        // The next step takes focus. The window has just enough room for its text between the bars.
        const height = await page.evaluate(() =>
          ['.navbar', '.cook__text', '.cook__bar']
            .map((s) => document.querySelector<HTMLElement>(s)!.offsetHeight)
            .reduce((sum, h) => sum + h, 40),
        );
        await page.setViewportSize({ width, height });
        await page.evaluate(() => scrollTo(0, 1e6));
        await page.getByRole('button', { name: 'Next' }).focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('.cook__text')).toBeFocused();
        await expect.poll(() => hidden(page)).toBeNull();
      });
    });
  }

  test.describe('a touch screen', () => {
    test.use({
      viewport: { width: 390, height: 700 },
      hasTouch: true,
      isMobile: true,
    });

    test('a tapped field scrolls as before', async ({ page }) => {
      await register(page);
      await page.goto('/profile');
      const field = page.getByLabel(/^Height/);
      await field.tap();
      await expect(field).toBeFocused();
      expect(
        await field.evaluate((el) => [
          getComputedStyle(el).scrollMarginTop,
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ]),
      ).toEqual(['0px', 'auto']);
    });
  });
});
