import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { register } from './app';

// A date or time reached with the keyboard shows the focus ring at each of its parts (OCT-1400).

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
  await post(page, '/api/meals', {
    clientId: randomUUID(),
    eatenAt: new Date().toISOString(),
    tzOffsetMin: -new Date().getTimezoneOffset(),
    localDate: new Date().toLocaleDateString('sv'),
    mealType: 'lunch',
    items: [RICE],
  });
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

test('the time of a serving', async ({ page, browserName }) => {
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
  await page.getByRole('button', { name: 'Log a serving' }).click();
  await tabThrough(page, page.locator('.portion__when input'), browserName);
});

test('the times of a webhook, which are not transparent', async ({
  page,
  browserName,
}) => {
  await register(page);
  await page.goto('/settings/integrations/webhooks');
  await page.getByRole('button', { name: 'Add webhook' }).click();
  await tabThrough(page, page.getByLabel('Day closed at'), browserName);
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
