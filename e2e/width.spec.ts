import { expect, test } from '@playwright/test';
import { expectFitsWidth } from './width';

const WIDE = 'height: 10px; width: 900px';
const check = { screen: 'sample', locale: 'ru' };

test.beforeEach(({ page }) =>
  page.setViewportSize({ width: 320, height: 640 }),
);

test('the width check names what sticks out, clipped or not', async ({
  page,
}) => {
  for (const [html, message] of [
    [
      `<div style="overflow: hidden"><p class="cut off" style="${WIDE}"></p></div>`,
      'p.cut.off: 580px past the right edge',
    ],
    [
      `<div style="position: relative; overflow: hidden"><p style="position: absolute; left: -50px; ${WIDE}"></p></div>`,
      'p: 50px past the left edge',
    ],
    [`<div style="${WIDE}"></div>`, 'the page scrolls sideways by 580px'],
    // A sideways scroller is itself checked.
    [
      `<style>.s { overflow-x: auto; width: 400px }</style><div style="overflow: hidden"><div class="s"><p style="${WIDE}"></p></div></div>`,
      'div.s: 80px past the right edge',
    ],
    // A vertical scroller is not meant to scroll sideways.
    [
      `<style>.s { overflow-y: auto }</style><div class="s"><p style="${WIDE}"></p></div>`,
      'p: 580px past the right edge',
    ],
    // Under the tolerance the page still scrolls: the deepest box past the edge is named.
    [
      `<style>.e::after { content: ''; position: absolute; left: 320px; width: 1px; height: 1px }</style><div class="e" style="position: relative"></div>`,
      'div.e::after: reaches 1.00px past the right edge',
    ],
  ] as const) {
    await page.setContent(`<style>body { margin: 0 }</style>${html}`);
    const error = await expectFitsWidth(page, check).then(
      () => '',
      (e: Error) => e.message,
    );
    expect(error).toContain('sample at 320px (ru) fits the window');
    expect(error).toContain(message);
  }
});

test('the width check passes sideways scrollers and what is not seen', async ({
  page,
}) => {
  await page.setContent(`
    <style>
      body { margin: 0 }
      @media (min-width: 1px) { .s { overflow-x: auto } }
    </style>
    <div class="s"><p style="${WIDE}"></p></div>
    <div style="overflow: hidden">
      <p style="opacity: 0; ${WIDE}"></p>
      <p style="visibility: hidden; ${WIDE}"></p>
      <p class="sr-only" style="${WIDE}"></p>
      <svg width="10" height="10"><rect x="-50" width="900" height="5" /></svg>
      <p style="margin: 0 -1px"><i>a pixel of rounding</i></p>
    </div>`);
  await expectFitsWidth(page, check);
});
