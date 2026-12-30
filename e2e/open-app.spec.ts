import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { addMeal, connect } from './app';

const macros = { kcal: 100, proteinG: 1, fatG: 1, carbsG: 1 };

test('what another person opens, closes and sends comes to an open app by itself (OCT-1523)', async ({
  page: boris,
  browser,
}) => {
  const other = await browser.newContext();
  const anna = await other.newPage();
  await connect(anna, boris);
  const post = async (page: Page, path: string, data: object) => {
    const res = await page.request.post(path, { data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json() as Promise<unknown>;
  };
  const synced = async (page: Page) =>
    (await (await page.request.get('/api/sync?since=0')).json()) as {
      meals: { clientId: string; editRev: number }[];
      people: { id: number }[];
    };
  const items = (names: string[]) => ({
    items: names.map((name) => ({
      name,
      qty: 500,
      unit: 'g',
      source: 'manual',
    })),
  });
  await post(anna, '/api/fridge/items', items(['Butter']));
  await post(
    boris,
    '/api/fridge/items',
    items(Array.from({ length: 30 }, (_, i) => `Item ${i + 10}`)),
  );
  await post(anna, '/api/recipes', {
    name: 'Borscht',
    cookedG: 1200,
    servings: 4,
    note: null,
    photoId: null,
    steps: [],
    per100: null,
    servingG: null,
    ingredients: [
      { name: 'Beetroot', grams: 300, ...macros, source: 'manual' },
    ],
  });
  const boriss = (await synced(anna)).people[0]!.id;
  const access = async (data: object) => {
    const res = await anna.request.patch(`/api/people/${boriss}`, { data });
    expect(res.ok()).toBe(true);
  };

  // Boris's app stays open: no reload and no hiding from here on.
  await boris.clock.install();
  await boris.goto('/kitchen');
  await boris.evaluate(() => Object.assign(window, { sameApp: true }));
  /** The minute an open app has to catch up in. */
  const minute = async () => {
    const pulled = boris.waitForResponse(/\/api\/sync/);
    await boris.clock.fastForward(56_000);
    await pulled;
  };
  const tab = (name: string) =>
    boris.getByRole('radio', { name, exact: true }).click();
  const annas = boris.getByRole('radio', { name: 'Anna' });
  const recipe = boris.getByRole('link', { name: /Borscht/ });

  // Opened while he types in a sheet over a scrolled list: neither moves.
  await tab('Fridge');
  await boris.getByRole('button', { name: /more items$/ }).click();
  await boris.getByRole('button', { name: /^Item 35, / }).click();
  const amount = boris.getByLabel('How much you have');
  await amount.fill('123');
  // The list behind an open sheet is held by its offset.
  const scroll = () => boris.evaluate(() => document.body.style.top);
  const before = await scroll();
  expect(parseInt(before)).toBeLessThan(-100);
  await access({ shareRecipes: true });
  await minute();
  await access({ shareFridge: true });
  await minute();
  await expect(annas).toBeAttached();
  await expect(amount).toHaveValue('123');
  await expect(amount).toBeFocused();
  expect(await scroll()).toBe(before);
  await boris.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(boris.getByRole('button', { name: /^Item 35, / })).toContainText(
    /123\sg/,
  );

  // Closed while her fridge is open: his own one, and why.
  await annas.click();
  await expect(boris.getByText('Butter')).toBeVisible();
  await access({ shareFridge: false });
  await minute();
  await expect(boris.getByText('Butter')).toHaveCount(0);
  await expect(annas).toHaveCount(0);
  await expect(boris.getByText('The shared fridge is closed')).toBeVisible();
  await expect(boris.getByText('Item 10')).toBeVisible();

  // Closed while her recipe is open.
  await tab('Recipes');
  await recipe.click();
  await expect(
    boris.getByRole('heading', { name: 'Borscht' }).last(),
  ).toBeVisible();
  await access({ shareRecipes: false });
  await minute();
  await expect(boris.getByText('Recipe unavailable')).toBeVisible();
  await boris.goBack();
  await expect(boris.getByRole('heading', { name: 'Kitchen' })).toBeVisible();
  await expect(recipe).toHaveCount(0);

  // A part of a dish arrives on Today.
  await boris.getByRole('link', { name: 'Today' }).first().click();
  await expect(
    boris.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await anna.goto('/');
  await addMeal(anna, 'Shared pie');
  const meal = (await synced(anna)).meals[0]!;
  await post(anna, '/api/splits', {
    clientId: randomUUID(),
    personId: boriss,
    mealClientId: meal.clientId,
    baseRev: meal.editRev,
    parts: 2,
    mine: 1,
    withPhoto: false,
  });
  await minute();
  await expect(
    boris.getByRole('region', { name: 'Offer: Anna' }).getByText('Shared pie'),
  ).toBeVisible();
  expect(await boris.evaluate(() => 'sameApp' in window)).toBe(true);
  await other.close();
});
