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

/** Where the list ends before any scrolling: past the screen's edge when nothing is pinned under it. */
const listBottom = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector('.meal-edit__body')!.getBoundingClientRect()
        .bottom,
  );

test.use({ viewport: { width: 320, height: 640 } });

for (const size of [150, 175, 200])
  for (const locale of ['en', 'ru'])
    for (const demo of [false, true])
      test(`${size} % ${locale}${demo ? ' demo' : ''}: everything scrolls into view`, async ({
        page,
      }) => {
        await open(page, { size, locale, demo });
        expect(await listBottom(page)).toBeGreaterThanOrEqual(640);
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
  const { bar, header } = await boxes();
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
    // A dish with a long name is taller than the screen.
    if (now.focus.height > 640 - now.header.bottom) continue;
    expect(now.focus.top, `stop ${stops}`).toBeGreaterThanOrEqual(
      now.header.bottom - 1,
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

/** The field's height, what its hint needs in a plain box of the same width, and four lines of it. */
const hintHeight = (page: Page) =>
  page.locator('.refine__input').evaluate((el) => {
    const field = el as HTMLTextAreaElement;
    const probe = document.createElement('div');
    probe.style.font = getComputedStyle(field).font;
    probe.style.width = `${field.clientWidth}px`;
    probe.style.whiteSpace = 'pre-wrap';
    probe.style.overflowWrap = 'break-word';
    probe.textContent = field.placeholder;
    document.body.append(probe);
    const needs = probe.offsetHeight;
    probe.textContent = '1\n2\n3\n4';
    const fourLines = probe.offsetHeight;
    probe.remove();
    return {
      height: field.clientHeight,
      needs,
      fourLines,
      sideways:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });

// OCT-1542: with a photo on the edit screen, without one in the field's own story.
for (const locale of ['en', 'ru'])
  for (const textOnly of [false, true])
    test(`the refine hint is whole with large text, ${locale}${textOnly ? ', no photo' : ''}`, async ({
      page,
    }) => {
      if (textOnly)
        await page.goto(
          `iframe.html?id=ui-refinebar--text-only&viewMode=story&globals=locale:${locale}`,
        );
      else await open(page, { size: 100, locale });
      const field = page.locator('.refine__input');
      await expect(field).toBeVisible({ timeout: 20_000 });
      for (const size of [100, 125, 150, 175, 200]) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = `${size}%`;
        }, size);
        for (const focused of [false, true]) {
          const at = `${size} %${focused ? ', in focus' : ''}`;
          await (focused ? field.focus() : field.blur());
          await expect(page.locator('.refine__actions')).toHaveCount(
            focused ? 1 : 0,
          );
          const { height, needs, sideways } = await hintHeight(page);
          expect(height, at).toBeGreaterThanOrEqual(needs - 1);
          expect(sideways, at).toBe(0);
        }
      }
      // Typed text still stops at four lines.
      await field.fill('more rice and less sauce '.repeat(12));
      const { height, fourLines } = await hintHeight(page);
      expect(Math.abs(height - fourLines)).toBeLessThanOrEqual(1);
    });
