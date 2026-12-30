import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { connect, register, shellCached, signIn } from './app';

/** A dish by hand; 1 g is 1 kcal, so the numbers follow the weight. */
const food = (
  name: string,
  grams: number,
  partOf?: { id: string; name: string },
) => ({
  name,
  grams,
  kcal: grams,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  source: 'manual',
  partOf,
});

/** Logs a snack for now through the API. */
async function postMeal(page: Page, items: ReturnType<typeof food>[]) {
  const res = await page.request.post('/api/meals', {
    data: {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: await page.evaluate(() => new Date().toLocaleDateString('sv')),
      mealType: 'snack',
      items,
    },
  });
  expect(res.ok()).toBe(true);
}

/** The only meal of the user as the server has it, a row as "name, grams, kcal, its dish". */
async function onServer(page: Page) {
  const res = await page.request.get('/api/sync?since=0');
  expect(res.ok()).toBe(true);
  // The fields these tests read of SyncResponse (packages/shared).
  const { meals } = (await res.json()) as {
    meals: {
      kcal: number;
      items: {
        name: string;
        grams: number;
        kcal: number;
        partOf: { name: string } | null;
      }[];
    }[];
  };
  expect(meals).toHaveLength(1);
  return {
    kcal: meals[0]!.kcal,
    rows: meals[0]!.items.map(
      (i) => `${i.name}, ${i.grams}, ${i.kcal}, ${i.partOf?.name ?? '-'}`,
    ),
  };
}

/** Opens the meal from Today: its screen needs the meal on the device. */
async function openMeal(page: Page, name: RegExp) {
  await page.goto('/');
  await page.getByRole('button', { name }).click();
}

const toggle = (page: Page, dish: string) =>
  page.getByRole('button', { name: new RegExp(`^${dish}, `) });
const whole = (page: Page, dish: string) =>
  page.getByRole('textbox', { name: `Whole dish weight: ${dish}` });
const weight = (page: Page, name: string) =>
  page.getByRole('textbox', { name: `Weight of ${name}` });
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true }).click();
const today = (page: Page) =>
  expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();

// Only the bundle has the final order of the styles, so the stories cannot catch this (OCT-1424).
test('desktop: a dish with parts keeps its end padding, its pencil lines up with those of the parts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const tag = randomUUID().slice(0, 8);
  const name = `Siomay ${tag}`;
  const part = `Dumplings ${tag}`;
  const partOf = { id: randomUUID(), name };
  await postMeal(page, [
    food(part, 100, partOf),
    food('Peanut sauce', 100, partOf),
  ]);
  // The meal opens once the device has it.
  await page.reload();
  await page.getByRole('button', { name: new RegExp(tag) }).click();

  const row = page.locator('.dish-group');
  const toggle = page.getByRole('button', { name: new RegExp(`^${name}, `) });
  await expect(toggle).toBeVisible();
  await expect(row).toHaveCSS('padding-right', '16px');

  await toggle.click();
  await expect(row).toHaveCSS('padding-right', '16px');
  const x = async (label: string) =>
    (await page
      .getByRole('button', { name: `Edit ${label}`, exact: true })
      .boundingBox())!.x;
  expect(await x(name)).toBeCloseTo(await x(part), 0);
});

test('a dish weighed, taken apart and deleted offline reaches the server (AC-G.2)', async ({
  page,
  context,
}) => {
  await register(page);
  await page.goto('/');
  await today(page);
  const bowl = { id: 'bowl', name: 'Rice bowl' };
  const plate = { id: 'plate', name: 'Cutlet plate' };
  await postMeal(page, [
    food('Rice', 100, bowl),
    food('Egg', 50, bowl),
    food('Cutlet', 90, plate),
    food('Mash', 150, plate),
    food('Banana', 120),
  ]);
  await page.reload();
  const meal = page.getByRole('button', { name: /Cutlet plate/ });
  await expect(meal).toBeVisible();
  await shellCached(page);

  await context.setOffline(true);
  await meal.click();
  await toggle(page, 'Rice bowl').click();
  await whole(page, 'Rice bowl').fill('300');
  await press(page, 'Save');
  await today(page);

  await meal.click();
  await toggle(page, 'Rice bowl').click();
  await expect(whole(page, 'Rice bowl')).toHaveValue('300');
  await press(page, 'Edit Rice bowl');
  await press(page, /^Split into separate dishes/);
  await expect(page.getByText('Dish separated')).toBeVisible();
  await toggle(page, 'Cutlet plate').click();
  await press(page, 'Edit Cutlet plate');
  await press(page, 'Delete dish');
  await expect(page.getByText('Cutlet plate deleted')).toBeVisible();
  await press(page, 'Save');
  await today(page);
  expect((await onServer(page)).rows).toHaveLength(5);

  await context.setOffline(false);
  const rows = ['Rice, 200, 200, -', 'Egg, 100, 100, -', 'Banana, 120, 120, -'];
  await expect
    .poll(() => onServer(page), { timeout: 15_000 })
    .toEqual({ kcal: 420, rows });

  await page.reload();
  await page.getByRole('button', { name: /Rice, Egg, Banana/ }).click();
  await expect(weight(page, 'Rice')).toHaveValue('200');
  await expect(weight(page, 'Egg')).toHaveValue('100');
  await expect(weight(page, 'Banana')).toHaveValue('120');
});

test('a client that knows no dishes with parts loses no row and no number (AC-G.3)', async ({
  page,
  browser,
}) => {
  await register(page);
  await page.goto('/');
  await today(page);
  const bowl = { id: 'bowl', name: 'Rice bowl' };
  await postMeal(page, [
    food('Rice', 100, bowl),
    food('Egg', 50, bowl),
    food('Tea', 2),
  ]);
  await openMeal(page, /Rice bowl/);
  await expect(toggle(page, 'Rice bowl')).toBeVisible();

  // The same account on a device whose app never sees `partOf`; no worker, so every request is routed.
  const other = await browser.newContext({
    serviceWorkers: 'block',
    storageState: await page.context().storageState(),
  });
  await other.route(/\/api\/(sync|days|meals)/, async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    await route.fulfill({
      response,
      body: text && JSON.stringify(JSON.parse(text, noPartOf)),
    });
  });
  const old = await other.newPage();
  await openMeal(old, /Rice, Egg, Tea/);
  await expect(weight(old, 'Rice')).toHaveValue('100');
  await expect(weight(old, 'Egg')).toHaveValue('50');
  await expect(toggle(old, 'Rice bowl')).toHaveCount(0);
  await weight(old, 'Egg').fill('70');
  const sent = old.waitForRequest(
    (r) => r.method() === 'PATCH' && r.url().includes('/api/meals/'),
  );
  await press(old, 'Save');
  const body = (await sent).postData()!;
  expect(body).toContain('"items"');
  expect(body).not.toContain('partOf');

  const rows = ['Rice, 100, 100, -', 'Egg, 70, 70, -', 'Tea, 2, 2, -'];
  await expect.poll(() => onServer(page)).toEqual({ kcal: 172, rows });
  await other.close();

  // The up-to-date device shows the same rows, each a dish of its own.
  await openMeal(page, /Rice, Egg, Tea/);
  await expect(weight(page, 'Rice')).toHaveValue('100');
  await expect(weight(page, 'Egg')).toHaveValue('70');
  await expect(weight(page, 'Tea')).toHaveValue('2');
  await expect(toggle(page, 'Rice bowl')).toHaveCount(0);
});

const noPartOf = (key: string, value: unknown) =>
  key === 'partOf' ? undefined : value;

test('a dish with parts is split, restored whole, split again and accepted (AC-F.1)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const bowl = { id: 'bowl', name: 'Rice bowl' };
  await anna.goto('/');
  await today(anna);
  await postMeal(anna, [
    food('Rice', 200, bowl),
    food('Egg', 100, bowl),
    food('Tea', 2),
  ]);
  await openMeal(anna, /Rice bowl/);
  await toggle(anna, 'Rice bowl').click();

  const send = async () => {
    await press(anna, 'Edit Rice bowl');
    await press(anna, 'Split this dish');
    await press(anna, 'Send');
    await expect(anna.getByText('Sent · Boris')).toBeVisible();
    await expect(whole(anna, 'Rice bowl')).toHaveValue('150');
  };
  const before = await onServer(anna);
  expect(before.rows[0]).toBe('Rice, 200, 200, Rice bowl');
  await send();
  await press(anna, 'Withdraw: Boris');
  await press(anna, 'Take back what I gave');
  await expect(whole(anna, 'Rice bowl')).toHaveValue('300');
  await expect.poll(() => onServer(anna)).toEqual(before);

  await send();
  await boris.goto('/');
  const card = boris.getByRole('region', { name: 'Offer: Anna' });
  await expect(card.getByText('Rice bowl')).toBeVisible();
  await card.getByRole('button', { name: /^Where to log/ }).click();
  const parts = boris
    .getByRole('dialog')
    .getByRole('list', { name: '2 parts' });
  await expect(parts.getByText('Rice', { exact: true })).toBeVisible();
  await expect(parts.getByText('Egg', { exact: true })).toBeVisible();
  await boris.keyboard.press('Escape');
  await press(boris, 'Accept');
  await expect(boris.getByText(/^Logged: /)).toBeVisible();

  const half = ['Rice, 100, 100, Rice bowl', 'Egg, 50, 50, Rice bowl'];
  expect(await onServer(boris)).toEqual({ kcal: 150, rows: half });
  expect(await onServer(anna)).toEqual({
    kcal: 152,
    rows: [...half, 'Tea, 2, 2, -'],
  });
  await press(boris, 'Open');
  await toggle(boris, 'Rice bowl').click();
  await expect(whole(boris, 'Rice bowl')).toHaveValue('150');
  await other.close();
});
