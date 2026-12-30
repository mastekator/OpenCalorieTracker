import { expect, test } from '@playwright/test';
import { saveToday } from './app';

// The demo build on vite preview (ADR-0043): its server runs in the browser.
test('the demo works offline from its own origin', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('./');
  // The sample diary (seed) is on Today.
  await expect(page.getByText('Oatmeal, Banana')).toBeVisible();
  // No install from the demo (AC-4.5).
  await expect(page.locator('link[rel=manifest]')).toHaveCount(0);

  // A sample photo → edit → save.
  await page.getByRole('button', { name: 'Add food' }).last().click();
  await page.getByRole('button', { name: /Lunch plate/ }).click();
  await page.waitForURL(/meal\/new\/edit/);
  // One plate is one dish: its parts are inside (OCT-1430).
  await page
    .getByRole('button', { name: /^Crepes with salmon and salad, / })
    .click();
  await page
    .getByRole('textbox', { name: 'Weight of Green salad' })
    .fill('200');
  // OCT-673: the bar above the app leaves Save in the window.
  await expect
    .poll(() =>
      page
        .getByRole('button', { name: 'Save' })
        .evaluate(
          (n) => n.getBoundingClientRect().bottom <= window.innerHeight,
        ),
    )
    .toBe(true);
  await saveToday(page);
  // The edit screen lists the dish too: check Today, not the screen being left.
  await page.waitForURL((url) => !url.pathname.includes('/edit'));
  await expect(page.getByText(/Crepes with salmon/)).toBeVisible();

  // Reset brings back the sample diary only.
  await page.getByRole('button', { name: 'Reset' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Reset' })
    .click();
  await expect(page.getByText('The demo has been reset')).toBeVisible();
  await expect(page.getByText('Oatmeal, Banana')).toBeVisible();
  await expect(page.getByText(/Crepes with salmon/)).toHaveCount(0);

  // AC-4.4: nothing but the demo's own static files, and no API at all.
  const foreign = requests.filter(
    (url) =>
      !url.startsWith('data:') &&
      !url.startsWith('blob:') &&
      (new URL(url).origin !== origin ||
        new URL(url).pathname.includes('/api/')),
  );
  expect(foreign).toEqual([]);
});

// ADR-0084: the parts follow the weight of the dish by the rules of packages/shared.
test('a dish with parts in the demo is opened and weighed as a whole (OCT-1430)', async ({
  page,
}) => {
  await page.goto('./');
  const dish = 'Chicken with rice and salad';
  const open = async () => {
    await page
      .getByRole('button', { name: new RegExp(dish) })
      .first()
      .click();
    await page.getByRole('button', { name: new RegExp(`^${dish}, `) }).click();
  };
  const whole = page.getByRole('textbox', {
    name: `Whole dish weight: ${dish}`,
  });
  await open();
  await expect(whole).toHaveValue('450');
  await whole.fill('900');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('/meal/'));
  await open();
  await expect(whole).toHaveValue('900');
  for (const [part, grams] of [
    ['Chicken breast', '300'],
    ['Rice', '400'],
    ['Green salad', '200'],
  ])
    await expect(
      page.getByRole('textbox', { name: `Weight of ${part}` }),
    ).toHaveValue(grams!);
});

// OCT-673: in the site's phone frame the app fits under the demo bar, bottom buttons included.
test('the framed demo fits its frame', async ({ page, baseURL }) => {
  const host = new URL('/host.html', baseURL).href;
  await page.route(host, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${baseURL}" style="width:392px;height:700px;border:0"></iframe>`,
    }),
  );
  await page.goto(host);
  const frame = page.frameLocator('iframe');
  const app = page.frames()[1]!;
  // The element's bottom edge, against the frame's window.
  const fits = (el: import('@playwright/test').Locator) =>
    el.evaluate((n) => n.getBoundingClientRect().bottom <= window.innerHeight);
  const noScroll = () =>
    app.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );

  await expect(frame.getByText('Oatmeal, Banana')).toBeVisible();
  expect(
    await app.evaluate(
      () => getComputedStyle(document.documentElement).scrollbarWidth,
    ),
  ).toBe('none');

  await frame.getByRole('button', { name: 'Take a photo of food' }).click();
  const sheet = frame.getByRole('dialog');
  await expect(sheet).toBeVisible();
  // The sheet slides in: its bottom edge settles on the frame's.
  await expect.poll(() => fits(sheet)).toBe(true);

  await sheet.getByRole('button', { name: /Lunch plate/ }).click();
  const save = frame.getByRole('button', { name: 'Save' });
  await expect(save).toBeVisible();
  await expect.poll(() => fits(save)).toBe(true);
  expect(await noScroll()).toBe(true);

  // OCT-1388: with large text the bar grows by a row; the app takes what it leaves.
  const bar = frame.locator('.demo-bar');
  const height = () => bar.evaluate((n) => n.getBoundingClientRect().height);
  const before = await height();
  await app.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect.poll(height).toBeGreaterThan(before + 30);
  // OCT-1474: Save scrolls with the dishes here, so reach it first.
  await save.scrollIntoViewIfNeeded();
  await expect.poll(() => fits(save)).toBe(true);
  await expect.poll(noScroll).toBe(true);
  expect(
    await app.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const [barBox, back] = [
    await bar.boundingBox(),
    await frame.locator('.navbar').first().boundingBox(),
  ];
  expect(back!.y).toBeGreaterThanOrEqual(barBox!.y + barBox!.height - 1);
  await expect(
    bar.getByRole('button', { name: 'Get your own' }),
  ).toBeInViewport({ ratio: 1 });
  await bar.getByRole('button', { name: 'Reset' }).click();
  await expect(frame.getByRole('alertdialog')).toBeVisible();
});
