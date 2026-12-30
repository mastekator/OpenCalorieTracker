import { expect, test, type Page } from '@playwright/test';

// OCT-1474: with large text on a low screen the refine field and Save scroll with the dishes.
const ID = 'meals-mealeditscreen--refine-largest-text';
/** About the height of the demo's top bar with large text on two lines. */
const DEMO_BAR = 96;

type Case = { size: number; locale?: string; demo?: boolean; bar?: boolean };

const open = async (
  page: Page,
  { size, locale = 'ru', demo = false, bar = true }: Case,
) => {
  // A server that does not answer shows the connection bar: the least room.
  await page.route('**/api/**', (route) =>
    bar ? route.fulfill({ status: 502 }) : route.fulfill({ json: {} }),
  );
  await page.goto(
    `iframe.html?id=${ID}&viewMode=story&globals=locale:${locale}`,
  );
  await expect(page.locator('.refine__input')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.offline-bar')).toHaveCount(bar ? 1 : 0);
  // The demo's bar stands above the app and takes its height off (DemoBar.css).
  await page.evaluate(
    ([fontSize, bar]) => {
      const root = document.documentElement;
      root.style.fontSize = `${fontSize}%`;
      if (!bar) return;
      root.style.setProperty('--app-height', `calc(100dvh - ${bar}px)`);
      const el = document.createElement('div');
      el.style.height = `${bar}px`;
      document.body.prepend(el);
    },
    [size, demo ? DEMO_BAR : 0] as const,
  );
};

/** Brings the top and the bottom edge of each part to the middle of the screen; what stays cut or covered. */
const unreachable = (page: Page) =>
  page.evaluate(() => {
    const scroller = [
      ...document.querySelectorAll('.meal-edit__window, .meal-edit__body'),
    ].find((el) => getComputedStyle(el).overflowY === 'auto')!;
    const parts = [
      ...document.querySelectorAll(
        '.dish-row, .refine__field, .meal-edit__actions .button',
      ),
    ].filter((el) => el.getClientRects().length);
    const out: string[] = [];
    for (const part of parts)
      for (const edge of ['top', 'bottom'] as const) {
        const at = () =>
          part.getBoundingClientRect()[edge] + (edge === 'top' ? 2 : -2);
        scroller.scrollTop += at() - innerHeight / 2;
        const { left, width } = part.getBoundingClientRect();
        if (!part.contains(document.elementFromPoint(left + width / 2, at())))
          out.push(`${edge} of ${part.className} at ${at().toFixed()}`);
      }
    for (const el of [document.documentElement, scroller])
      if (el.scrollWidth > el.clientWidth) out.push('scrolls sideways');
    return { parts: parts.length, out };
  });

/** The room the dishes have on the screen at once. */
const listRoom = (page: Page) =>
  page.evaluate(() => {
    const scroller = [
      ...document.querySelectorAll<HTMLElement>(
        '.meal-edit__window, .meal-edit__body',
      ),
    ].find((el) => getComputedStyle(el).overflowY === 'auto')!;
    scroller.scrollTop = 0;
    const header = document.querySelector('.navbar')!.getBoundingClientRect();
    const box = document
      .querySelector('.meal-edit__body')!
      .getBoundingClientRect();
    return Math.min(box.bottom, innerHeight) - Math.max(box.top, header.bottom);
  });

test.use({ viewport: { width: 320, height: 640 } });

for (const size of [150, 175, 200])
  for (const locale of ['en', 'ru'])
    for (const demo of [false, true])
      test(`${size} % ${locale}${demo ? ' demo' : ''}: everything scrolls into view`, async ({
        page,
      }) => {
        await open(page, { size, locale, demo });
        expect(await listRoom(page)).toBeGreaterThan(300);
        const { parts, out } = await unreachable(page);
        expect(parts).toBeGreaterThan(9);
        expect(out).toEqual([]);
      });

for (const demo of [false, true])
  test(`a toast is whole and off Save${demo ? ', demo' : ''}`, async ({
    page,
  }) => {
    await open(page, { size: 200, demo });
    // A tall footer: the refine answer with «Undo» takes about this much.
    await page.addStyleTag({
      content: '.refine { min-height: 330px } .toast { transition: none }',
    });
    for (const shown of [0, 0.5, 1]) {
      await page.locator('.dish-row__delete').first().dispatchEvent('click');
      const undo = page.locator('.toast__action');
      await expect(undo).toBeVisible();
      await page.evaluate((part) => {
        const win = document.querySelector('.meal-edit__window')!;
        const footer = document.querySelector('.meal-edit__footer')!;
        win.scrollTop =
          win.scrollHeight -
          win.clientHeight -
          (part ? (1 - part) * footer.clientHeight : win.scrollHeight);
      }, shown);
      await page.evaluate(
        () =>
          new Promise((done) => requestAnimationFrame(() => setTimeout(done))),
      );
      const { toast, save } = await page.evaluate(() => {
        const box = (selector: string) => {
          const { top, bottom } = document
            .querySelector(selector)!
            .getBoundingClientRect();
          return { top, bottom };
        };
        return { toast: box('.toast'), save: box('.meal-edit__actions') };
      });
      expect(toast.top, `${shown} shown`).toBeGreaterThanOrEqual(0);
      expect(toast.bottom, `${shown} shown`).toBeLessThanOrEqual(640);
      // Save is under the edge, or the toast stands above it.
      expect(toast.bottom, `${shown} shown`).toBeLessThanOrEqual(
        Math.max(save.top, 0) || 640,
      );
      await undo.click();
      await expect(undo).toHaveCount(0);
    }
  });

test('the header stands right under the connection bar, and focus stops under it', async ({
  page,
  browserName,
}) => {
  await open(page, { size: 200 });
  const boxes = () =>
    page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      return {
        bar: box(document.querySelector('.offline-bar')!).bottom,
        header: box(document.querySelector('.navbar')!),
        focus: box(document.activeElement!),
        scrolled: document.querySelector('.meal-edit__window')!.scrollTop,
      };
    });
  await page.evaluate(() => {
    const win = document.querySelector('.meal-edit__window')!;
    win.scrollTop = win.scrollHeight;
  });
  let { bar, header } = await boxes();
  expect(Math.abs(header.top - bar)).toBeLessThan(1);
  // Backwards from Save: each stop is in view, up to the header's own button.
  await page.locator('.meal-edit__actions .button').last().focus();
  const back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
  let stops = 0;
  for (; stops < 60; stops++) {
    const before = (await boxes()).scrolled;
    await page.keyboard.press(back);
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const now = await boxes();
    if (
      await page.evaluate(() => !!document.activeElement!.closest('.navbar'))
    ) {
      expect(now.scrolled, 'the header does not move the page').toBe(before);
      break;
    }
    ({ header } = now);
    // A dish with a long name is taller than the screen.
    if (now.focus.height > 640 - header.bottom) continue;
    expect(now.focus.top, `stop ${stops}`).toBeGreaterThanOrEqual(
      header.bottom - 1,
    );
  }
  expect(stops).toBeGreaterThan(9);
  expect(stops).toBeLessThan(60);
});

for (const height of [640, 844])
  test(`default text: only the dishes scroll, Save is pinned at ${height} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: height === 640 ? 320 : 390, height });
    await open(page, { size: 100, bar: false, demo: height === 640 });
    const save = page.locator('.meal-edit__footer');
    const bottom = async () => {
      const box = (await save.boundingBox())!;
      return Math.round(box.y + box.height);
    };
    expect(await bottom()).toBe(height);
    const scrolled = await page.evaluate(() => {
      const at = (selector: string) => {
        const el = document.querySelector(selector)!;
        el.scrollTop = el.scrollHeight;
        return el.scrollTop > 0;
      };
      return [at('.meal-edit__body'), at('.meal-edit__window')];
    });
    expect(scrolled).toEqual([true, false]);
    expect(await bottom()).toBe(height);
  });

test('the keyboard opens and closes: the field keeps its focus and text, Save is pinned again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { size: 100, bar: false });
  const field = page.locator('.refine__input');
  await field.fill('more rice');
  await page.setViewportSize({ width: 390, height: 420 });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('more rice');
  await expect(field).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(field).toBeFocused();
  const box = (await page.locator('.meal-edit__footer').boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(844);
});
