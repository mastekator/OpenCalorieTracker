import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { register, signIn } from './app';

// A date or time reached with the keyboard shows the focus ring at each of its parts (OCT-1400), and a
// sheet shows the whole ring of what it scrolls to (OCT-1401, OCT-1402).

/** Whether the ring is seen: a transparent field shows it on the element around it. */
const ringed = (field: Locator) =>
  field.evaluate((input) => {
    const seen =
      getComputedStyle(input).opacity === '0' ? input.parentElement! : input;
    const css = getComputedStyle(seen);
    return css.outlineStyle === 'solid' && parseFloat(css.outlineWidth) >= 2;
  });
const focused = (field: Locator) =>
  field.evaluate((el) => el === document.activeElement);

/** Tabs into the field, through its parts and out of it, then back the same way. */
async function tabThrough(page: Page, field: Locator, browserName: string) {
  // Safari's Tab skips buttons and links; with Alt it does not.
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await expect(field).toBeVisible();
  for (const key of [`${alt}Tab`, `${alt}Shift+Tab`]) {
    for (let i = 0; i < 80 && !(await focused(field)); i++)
      await page.keyboard.press(key);
    await expect(field).toBeFocused();
    for (let part = 1; await focused(field); part++) {
      expect(await ringed(field), `${key}, part ${part}`).toBe(true);
      expect(part).toBeLessThan(12);
      await page.keyboard.press(key);
    }
    expect(await ringed(field), `${key}, after the field`).toBe(false);
  }
}

/** WebKit scrolls to a focused text field only at the end of the next frame: the one after has it. */
const scrolled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );

/** How much of the ring the sheet cuts off, by side; empty when it is seen whole. */
async function cut(field: Locator) {
  await scrolled(field.page());
  return field.evaluate((input) => {
    // A text field's box shows focus itself, inside its border.
    const seen =
      input.closest('.field__box') ??
      (getComputedStyle(input).opacity === '0' ? input.parentElement! : input);
    const css = getComputedStyle(seen);
    const ring =
      css.outlineStyle === 'none'
        ? 0
        : parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
    const box = seen.getBoundingClientRect();
    const body = input.closest('.sheet__body')!;
    const view = body.getBoundingClientRect();
    const sides = {
      top: view.top - (box.top - ring),
      bottom: box.bottom + ring - view.bottom,
      left: view.left - (box.left - ring),
      right: box.right + ring - (view.left + body.clientWidth),
    };
    // Half a pixel for fractional positions.
    return Object.entries(sides)
      .filter(([, px]) => px > 0.5)
      .map(([side, px]) => `${side} ${px.toFixed(1)}`);
  });
}

/** Tabs to the field in its sheet both ways, at window heights that put it at either edge. */
async function ringInSheet(page: Page, field: Locator, browserName: string) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await expect(field).toBeVisible();
  const cuts: string[] = [];
  for (const width of [320, 390])
    for (let height = 300; height <= 620; height += 40) {
      await page.setViewportSize({ width, height });
      for (const key of [`${alt}Tab`, `${alt}Shift+Tab`]) {
        // Out of the field first, then around the sheet until it is back.
        for (let i = 0; i < 12 && (await focused(field)); i++)
          await page.keyboard.press(key);
        for (let i = 0; i < 80 && !(await focused(field)); i++)
          await page.keyboard.press(key);
        await expect(field).toBeFocused();
        for (let part = 1; await focused(field); part++) {
          expect(part).toBeLessThan(12);
          for (const side of await cut(field))
            cuts.push(`${width}x${height} ${key}, part ${part}: ${side}`);
          await page.keyboard.press(key);
        }
      }
      const wide = await page
        .locator('.sheet__body')
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(wide, `${width}x${height}`).toBe(0);
    }
  expect(cuts).toEqual([]);
}

async function post(page: Page, path: string, data: unknown) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

const RICE = {
  name: 'Rice',
  grams: 100,
  kcal: 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  source: 'manual',
};

const lunch = () => ({
  clientId: randomUUID(),
  eatenAt: new Date().toISOString(),
  tzOffsetMin: -new Date().getTimezoneOffset(),
  localDate: new Date().toLocaleDateString('sv'),
  mealType: 'lunch',
  items: [RICE],
});

test('the birth date', async ({ page, browserName }) => {
  await register(page);
  await page.goto('/profile');
  await tabThrough(page, page.getByLabel('Date of birth'), browserName);
});

test('the day in the diary', async ({ page, browserName }) => {
  await register(page);
  await page.goto('/diary');
  await tabThrough(page, page.locator('.day-pager input'), browserName);
});

test('a meal: when it was and the day to copy it to', async ({
  page,
  browserName,
}) => {
  await register(page);
  await post(page, '/api/meals', lunch());
  // The meal opens once the app has it.
  await page.goto('/');
  await page.getByText('Rice').click();
  await tabThrough(page, page.locator('.meal-edit__when input'), browserName);
  await page.getByRole('button', { name: 'Meal actions' }).click();
  await page.getByRole('button', { name: /^Copy to…/ }).click();
  await tabThrough(page, page.getByLabel('Other day'), browserName);
});

test('the time of a new meal on a past day', async ({ page, browserName }) => {
  await register(page);
  await page.goto('/meal/new/edit?date=2026-01-15');
  await tabThrough(page, page.locator('.meal-edit__when input'), browserName);
});

async function addSoup(page: Page) {
  await register(page);
  await post(page, '/api/recipes', {
    name: 'Soup',
    cookedG: null,
    servings: null,
    note: null,
    photoId: null,
    ingredients: [RICE],
    steps: [],
    per100: null,
    servingG: null,
  });
  await page.goto('/kitchen');
  await page.getByRole('link', { name: /Soup/ }).click();
}

async function openServing(page: Page) {
  await addSoup(page);
  await page.getByRole('button', { name: 'Log a serving' }).click();
  return page.locator('.portion__when input');
}

test('the time of a serving', async ({ page, browserName }) => {
  await tabThrough(page, await openServing(page), browserName);
});

test('the sheet of a serving shows the whole ring', async ({
  page,
  browserName,
}) => {
  await ringInSheet(page, await openServing(page), browserName);
});

async function openWebhook(page: Page) {
  await register(page);
  await page.goto('/settings/integrations/webhooks');
  await page.getByRole('button', { name: 'Add webhook' }).click();
  return page.getByLabel('Day closed at');
}

test('the times of a webhook, which are not transparent', async ({
  page,
  browserName,
}) => {
  await tabThrough(page, await openWebhook(page), browserName);
});

test('the sheet of a webhook shows the whole ring', async ({
  page,
  browserName,
}) => {
  await ringInSheet(page, await openWebhook(page), browserName);
});

// Nothing scrolls above the first control of a sheet (OCT-1402).
test('the first control of a serving shows the whole ring', async ({
  page,
  browserName,
}) => {
  await openServing(page);
  await ringInSheet(
    page,
    page.locator('.sheet__body button').first(),
    browserName,
  );
});

test('the picture and photo of a new drink show the whole ring', async ({
  page,
  browserName,
}) => {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await register(page);
  await page.goto('/settings/drinks');
  await page.getByRole('button', { name: 'Your drink' }).click();
  const sheet = page.getByRole('dialog');
  const close = sheet.getByRole('button', { name: 'Close' });
  const picture = sheet.getByRole('button', { name: /^Illustration: / });
  const photo = sheet.getByRole('button', { name: 'Add photo' });
  await page.keyboard.press(`${alt}Tab`);
  for (const width of [320, 390])
    for (const height of [300, 460, 620]) {
      await page.setViewportSize({ width, height });
      await expect(close).toBeFocused();
      for (const [key, to] of [
        ['Tab', picture],
        ['Tab', photo],
        ['Shift+Tab', picture],
      ] as const) {
        await page.keyboard.press(`${alt}${key}`);
        await expect(to).toBeFocused();
        expect(await ringed(to)).toBe(true);
        expect(await cut(to), `${width}x${height} ${key}`).toEqual([]);
      }
      expect(
        await page
          .locator('.sheet__body')
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
      await page.keyboard.press(`${alt}Shift+Tab`);
    }
});

// WebKit scrolls to the caret, not to the field (OCT-1402).
for (const name of ['Name', 'URL'])
  test(`a webhook shows the whole text field: ${name}`, async ({
    page,
    browserName,
  }) => {
    await openWebhook(page);
    await ringInSheet(
      page,
      page.getByRole('dialog').getByRole('textbox', { name }),
      browserName,
    );
  });

test('a nutrient from the package shows the whole field', async ({
  page,
  browserName,
}) => {
  await register(page);
  const res = await page.request.patch('/api/account/settings', {
    data: { microsEnabled: true },
  });
  expect(res.ok(), await res.text()).toBe(true);
  await post(page, '/api/meals', lunch());
  await page.goto('/');
  await page.getByText('Rice').click();
  await page.getByRole('button', { name: 'Edit Rice' }).click();
  await page.getByRole('button', { name: 'Add from the package' }).click();
  await ringInSheet(page, page.getByLabel(/^Calcium, /), browserName);
});

test('the cooked weight shows the whole field', async ({
  page,
  browserName,
}) => {
  await addSoup(page);
  await page.getByRole('button', { name: 'Cooked', exact: true }).click();
  await ringInSheet(
    page,
    page.getByRole('textbox', { name: 'Cooked weight' }),
    browserName,
  );
});

test.describe('the model search', () => {
  // The service worker would answer /api/admin/ai itself, past page.route.
  test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 600 } });

  test('focus in it leaves the list where it is', async ({
    page,
    browserName,
  }) => {
    await signIn(page);
    await page.route('**/api/admin/ai', async (r) => {
      const response = await r.fetch();
      await r.fulfill({
        response,
        json: {
          ...(await response.json()),
          provider: 'openai',
          providerName: 'OpenAI',
          model: 'gpt-4o-mini',
          keySet: true,
          source: 'admin',
          keyLast4: '1234',
          keyUnreadable: false,
          savedInactive: false,
        },
      });
    });
    await page.route('**/api/admin/ai/models', (r) =>
      r.fulfill({
        json: {
          models: Array.from({ length: 40 }, (_, i) => ({
            id: `model-${i}`,
            vision: true,
          })),
        },
      }),
    );
    await page.goto('/settings/admin/ai');
    await page.getByRole('button', { name: /^Model gpt-4o-mini/ }).click();
    const search = page.getByRole('searchbox', { name: 'Search models' });
    await search.fill('model');
    const clear = page.getByRole('button', { name: 'Clear search' });
    const body = page.locator('.sheet__body');
    const alt = browserName === 'webkit' ? 'Alt+' : '';
    const scroll = () => body.evaluate((el) => el.scrollTop);

    // From the field to the button, then back.
    for (const [key, to] of [
      [`${alt}Tab`, clear],
      [`${alt}Shift+Tab`, search],
    ] as const) {
      await body.evaluate((el) => el.scrollTo(0, 300));
      expect(await scroll()).toBe(300);
      await page.keyboard.press(key);
      await expect(to).toBeFocused();
      await scrolled(page);
      expect(await scroll(), key).toBe(300);
      expect(await cut(to), key).toEqual([]);
    }
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0,
    );
  });
});

test('a click shows no ring', async ({ page }) => {
  await register(page);
  await page.goto('/profile');
  const field = page.getByLabel('Date of birth');
  // A key first: the click takes the ring away.
  await page.keyboard.press('Shift');
  await field.click();
  await expect(field).toBeFocused();
  expect(await ringed(field)).toBe(false);
});

test.describe('a touch screen', () => {
  test.use({ hasTouch: true });

  test('a tap shows no ring', async ({ page }) => {
    await register(page);
    await page.goto('/profile');
    const field = page.getByLabel('Date of birth');
    await page.keyboard.press('Shift');
    await field.tap();
    await expect(field).toBeFocused();
    expect(await ringed(field)).toBe(false);
  });
});
