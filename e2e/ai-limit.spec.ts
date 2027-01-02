import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  connect,
  register,
  saveToday,
  serverMeals,
  signIn,
  unique,
} from './app';
import { startProvider } from './fake-provider';

// What needs the AI with the real server and a fake provider (OCT-1303, OCT-1318): no /api answer is
// mocked. One provider and one AI state for all, so in order; each test sets the provider itself.
test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const PHOTO = resolve('apps/server/test-photos/crepes-salad.jpg');

let provider: Awaited<ReturnType<typeof startProvider>>;
test.beforeAll(async () => {
  provider = await startProvider();
});
test.afterAll(() => provider?.close());

// A used up limit is an answer of ours, not a crash of the server (OCT-1296).
let crashed: string[];
test.beforeEach(({ page }) => {
  crashed = [];
  page.on('response', (r) => {
    if (r.status() === 500) crashed.push(r.url());
  });
});
test.afterEach(() => expect(crashed).toEqual([]));

const dish = (name: string) => ({
  name,
  grams: 320,
  unit: 'g',
  kcal: 640,
  proteinG: 30,
  fatG: 28,
  carbsG: 62,
  fiberG: 4,
  confidence: 0.86,
});

const pickPhoto = (page: Page) =>
  page.getByTestId('capture-pick').setInputFiles(PHOTO);

const saved = async (page: Page, name: string) =>
  (await serverMeals(page)).find((m) => m.items.some((i) => i.name === name));

test('a photo at the limit is entered by hand; once the limit is back it is recognized', async ({
  page,
}) => {
  const byHand = unique('Pie by hand');
  const byAi = unique('Crepes by AI');
  provider.limit();
  await signIn(page);

  await pickPhoto(page);
  await expect(page.getByText('AI request limit reached')).toBeVisible();
  await page.getByRole('button', { name: 'Enter manually' }).click();
  await page.getByLabel(/^Name/).fill(byHand);
  await page
    .getByRole('button', { name: /^Fill in (yourself|manually)/ })
    .click();
  await page.getByLabel(/^Weight/).fill('250');
  await page.getByRole('textbox', { name: /^Calories/ }).fill('120');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await saveToday(page);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect
    .poll(async () => (await saved(page, byHand))?.photo)
    .toEqual({ id: expect.any(String), full: true });
  const photo = (await saved(page, byHand))!.photo;

  // The provider answers again: the same photo, from the saved entry.
  provider.answers({ dishes: [dish(byAi)], questions: [] });
  await page.reload();
  await page.getByText(byHand).click();
  await page.getByRole('button', { name: /^Recalculate/ }).click();
  await expect(page.getByText(byAi)).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(async () => (await saved(page, byAi))?.photo)
    .toEqual(photo);
  expect(await saved(page, byHand)).toBeUndefined();
});

test('«AI provider» says the limit is reached, «Settings → AI» opens', async ({
  page,
}) => {
  provider.limit();
  await signIn(page);
  await pickPhoto(page);
  await expect(page.getByText('AI request limit reached')).toBeVisible();

  await page.goto('/settings/admin/ai');
  await expect(
    page.getByRole('heading', { name: 'AI provider' }),
  ).toBeVisible();
  await expect(page.getByText('Request limit reached')).toBeVisible();

  await page.goto('/settings/ai');
  await expect(
    page.getByRole('heading', { name: 'AI', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('«Refine» at the limit: the list and the text stay, the entry is saved', async ({
  page,
}) => {
  const name = unique('Crepes refined');
  provider.answers({ dishes: [dish(name)], questions: [] });
  await signIn(page);
  await pickPhoto(page);
  await expect(page.getByText(name)).toBeVisible();

  provider.limit();
  const note = page.getByRole('textbox', { name: 'What should I fix?' });
  await note.fill('more salmon');
  await page.getByRole('button', { name: 'Refine', exact: true }).click();
  await expect(
    page.getByText('AI request limit reached. Try again later'),
  ).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
  await expect(note).toHaveValue('more salmon');

  await saveToday(page);
  await page
    .getByRole('alertdialog', { name: 'Refine first?' })
    .getByRole('button', { name: 'Save without it' })
    .click();
  await expect.poll(async () => !!(await saved(page, name))).toBe(true);
});

test('an own drink picked in the question is logged with its own volume and numbers (OCT-1453)', async ({
  page,
}) => {
  const magic = unique('Magic coffee');
  await signIn(page);
  const water = await page.request.patch('/api/account/settings', {
    data: { waterEnabled: true },
  });
  expect(water.ok()).toBe(true);
  const own = await page.request.post('/api/drinks', {
    data: {
      name: magic,
      illustration: 'coffee',
      kcal: 56.25,
      proteinG: 3,
      fatG: 3,
      carbsG: 4,
      countsWater: true,
      defaultMl: 160,
    },
  });
  expect(own.ok(), await own.text()).toBe(true);
  const { id } = (await own.json()) as { id: number };

  const cappuccino = {
    ...dish('Cappuccino'),
    grams: 220,
    unit: 'ml',
    kcal: 110,
    drink: true,
  };
  const option = (label: string, kcal: number) => ({
    label,
    name: label,
    grams: 220,
    kcal,
    proteinG: 6,
    fatG: 6,
    carbsG: 9,
  });
  provider.answers({
    dishes: [cappuccino],
    questions: [
      {
        dish: 0,
        text: 'What is it?',
        what: true,
        guess: 0,
        options: [
          option('Cappuccino', 110),
          { ...option(magic, 110), ownDrink: magic },
        ],
      },
    ],
  });
  await page.goto('/');
  await pickPhoto(page);
  await page.getByRole('radio', { name: new RegExp(`^${magic}`) }).click();
  await expect(page.getByText('In my drinks')).toBeVisible();
  const sent = page.waitForResponse(
    (r) =>
      r.url().endsWith('/api/drink-entries') && r.request().method() === 'POST',
  );
  await saveToday(page);
  expect(await (await sent).json()).toMatchObject({
    drinkKey: `custom:${id}`,
    ml: 160,
    kcal: 90,
  });
  await page
    .getByRole('region', { name: 'Water' })
    .getByRole('button', { name: /^Water \d/ })
    .click();
  const day = page.getByRole('dialog', { name: 'Water today' });
  const entry = day.getByRole('listitem').filter({ hasText: magic });
  await expect(entry).toContainText(/160\sml/);
  await expect(entry).toContainText(/90\skcal/);
});

test('the goal chat opens after a 429, says about the limit and fills in the form', async ({
  page,
}) => {
  // The chat opens although the last request met the limit (OCT-1298).
  provider.limit();
  await signIn(page);
  await pickPhoto(page);
  await expect(page.getByText('AI request limit reached')).toBeVisible();
  // A user without a profile, whatever an earlier attempt left.
  await register(page);

  provider.answers({
    extracted: { height: { value: 183, unit: 'cm' } },
    reply: 'And your weight?',
  });
  await page.goto('/profile');
  await page.getByRole('button', { name: /^With the assistant/ }).click();
  const chat = page.getByRole('dialog', { name: 'Goal assistant' });
  await chat.getByRole('textbox').fill('I am 183 cm tall');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.getByText('And your weight?')).toBeVisible();

  provider.limit();
  await chat.getByRole('textbox').fill('About 85');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(
    chat.getByText('The AI provider’s limit is reached. Try later'),
  ).toBeVisible();
  await chat.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(chat).toBeHidden();
  await expect(page.getByLabel(/^Height/)).toHaveValue('183');
});

test('another person’s recipe: allowed by the author, checked, changed, closed (OCT-1318)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const send = async (
    page: Page,
    method: 'POST' | 'PUT' | 'PATCH',
    path: string,
    data: object,
  ) => {
    const res = await page.request.fetch(`/api${path}`, { method, data });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()) as { id: number; updatedAt: string };
  };
  const recipe = (...names: string[]) => ({
    name: 'Pasta',
    cookedG: null,
    servings: 2,
    note: null,
    photoId: null,
    steps: [],
    per100: null,
    servingG: null,
    ingredients: names.map((name) => ({
      name,
      grams: 200,
      kcal: 300,
      proteinG: 5,
      fatG: 5,
      carbsG: 40,
      source: 'manual',
    })),
  });
  const saved = await send(
    anna,
    'POST',
    '/recipes',
    recipe('Spaghetti', 'Tomatoes'),
  );
  const sync = await anna.request.get('/api/sync?since=0');
  const { people } = (await sync.json()) as { people: { id: number }[] };
  // Opened as before the checks were there: without an answer about them.
  await send(anna, 'PATCH', `/people/${people[0]!.id}`, { shareRecipes: true });
  await send(boris, 'PUT', '/profile', {
    profile: {
      sex: 'male',
      birthDate: '1990-01-01',
      heightCm: 180,
      weightKg: 80,
      activity: 'moderate',
      goal: 'maintain',
      targetWeightKg: null,
      deadline: null,
    },
    manual: null,
    diet: { type: 'none', avoid: ['gluten_free'], custom: null },
  });

  const unchecked = boris.getByText(/hasn’t been checked against your dietary/);
  const button = boris.getByRole('button', {
    name: /^Check against my restrictions/,
  });
  const openRecipe = async () => {
    await boris.goto('/kitchen');
    await boris.getByRole('link', { name: /Pasta.*Author: Anna/ }).click();
  };
  await openRecipe();
  await expect(unchecked).toBeVisible();
  await expect(boris.getByText('Ingredients · 2')).toBeVisible();
  await expect(button).toHaveCount(0);

  await anna.goto('/kitchen');
  await anna.getByRole('button', { name: 'Learn more' }).click();
  await expect(
    anna.getByText('Ingredient names may go to the other person’s AI'),
  ).toBeVisible();
  await anna.getByRole('button', { name: 'Allow checks' }).click();
  await expect(anna.getByText('Recipe checks allowed')).toBeVisible();
  await expect(anna.getByRole('button', { name: 'Learn more' })).toHaveCount(0);

  const row = (index: number, ...keys: string[]) => ({
    index,
    keys,
    custom: [],
    unclear: false,
  });
  provider.answers({ items: [row(0, 'gluten'), row(1)] });
  await openRecipe();
  await button.click();
  await expect(
    boris.getByRole('heading', { name: 'Possible conflicts: 1' }),
  ).toBeVisible();
  await expect(boris.getByText(/May contain/)).toHaveCount(1);
  await expect(unchecked).toHaveCount(0);

  await send(anna, 'PUT', `/recipes/${saved.id}`, {
    ...recipe('Rice noodles', 'Tomatoes'),
    updatedAt: saved.updatedAt,
  });
  await openRecipe();
  await expect(boris.getByText('Rice noodles')).toBeVisible();
  await expect(unchecked).toBeVisible();
  await expect(button).toContainText('The ingredients have changed');
  await expect(boris.getByText(/May contain/)).toHaveCount(0);
  provider.answers({ items: [row(0), row(1)] });
  await button.click();
  await expect(
    boris.getByRole('heading', { name: 'No obvious conflicts found' }),
  ).toBeVisible();

  const checks = () =>
    boris.evaluate(async () => {
      let left = 0;
      for (const { name } of await indexedDB.databases()) {
        if (!name?.startsWith('oct-')) continue;
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open(name);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        if (db.objectStoreNames.contains('recipeChecks'))
          left += await new Promise<number>((resolve) => {
            const count = db
              .transaction('recipeChecks')
              .objectStore('recipeChecks')
              .count();
            count.onsuccess = () => resolve(count.result);
          });
        db.close();
      }
      return left;
    });
  expect(await checks()).toBe(1);
  await send(anna, 'PATCH', `/people/${people[0]!.id}`, {
    shareRecipes: false,
  });
  await boris.reload();
  await expect(boris.getByText('Recipe unavailable')).toBeVisible();
  await expect.poll(checks).toBe(0);
  await other.close();
});

test('another person’s recipe and cooked dish picked in the question, until the access is closed (OCT-1568)', async ({
  page: anna,
  browser,
}) => {
  test.setTimeout(60_000);
  const other = await browser.newContext({ serviceWorkers: 'block' });
  const boris = await other.newPage();
  await connect(anna, boris);
  type Synced = {
    people: { id: number }[];
    recipes: { id: number; lastLoggedAt: string | null }[];
    readyDishes: { id: number; poolG: number }[];
  };
  const sync = async (page: Page) =>
    (await (await page.request.get('/api/sync?since=0')).json()) as Synced;
  const send = async (method: 'POST' | 'PATCH', path: string, data: object) => {
    const res = await anna.request.fetch(`/api${path}`, { method, data });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()) as { id: number };
  };
  const addRecipe = (name: string) =>
    send('POST', '/recipes', {
      name,
      cookedG: 1200,
      servings: 4,
      note: null,
      photoId: null,
      steps: [],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Rice',
          grams: 400,
          kcal: 2400,
          proteinG: 60,
          fatG: 40,
          carbsG: 400,
          source: 'manual',
        },
      ],
    });
  const pie = await addRecipe('Salmon pie');
  const crepes = await addRecipe('Salmon crepes');
  const pot = await send('POST', '/ready-dishes', {
    recipeId: crepes.id,
    cookedG: 1200,
  });
  const access = async (open: boolean) =>
    send('PATCH', `/people/${(await sync(anna)).people[0]!.id}`, {
      shareRecipes: open,
      shareFridge: open,
    });
  await access(true);

  const option = (name: string, recipe?: string) => ({
    label: name,
    name,
    grams: 320,
    kcal: 640,
    proteinG: 30,
    fatG: 28,
    carbsG: 62,
    ...(recipe && { recipe }),
  });
  provider.answers({
    dishes: [dish('Crepes')],
    questions: [
      {
        dish: 0,
        text: 'Which one is it?',
        guess: 0,
        options: [
          option('Crepes'),
          option('Pie', 'Salmon pie'),
          option('Crepes', 'Salmon crepes'),
        ],
      },
    ],
  });
  const recognize = async () => {
    await boris.goto('/');
    await pickPhoto(boris);
    await expect(boris.getByRole('button', { name: /^Edit / })).toBeVisible();
  };

  await recognize();
  const theirs = boris.getByRole('radio', {
    name: /^Salmon pie, recipe, author Anna/,
  });
  const cooked = boris.getByRole('radio', {
    name: /^Salmon crepes, from cooked, .*fridge: Anna$/,
  });
  // The answer needs no connection.
  await other.setOffline(true);
  await cooked.click();
  await expect(boris.getByRole('switch')).toBeChecked();
  await theirs.click();
  await expect(boris.getByRole('switch')).toHaveCount(0);
  await other.setOffline(false);
  await saveToday(boris);
  await expect
    .poll(async () => !!(await saved(boris, 'Salmon pie')))
    .toBe(true);
  expect((await saved(boris, 'Salmon pie'))!.items[0]).toMatchObject({
    grams: 320,
    recipeId: null,
  });
  const mine = (await sync(anna)).recipes.find((r) => r.id === pie.id);
  expect(mine!.lastLoggedAt).toBeNull();

  await recognize();
  await cooked.click();
  await saveToday(boris);
  await expect
    .poll(
      async () =>
        (await sync(anna)).readyDishes.find((d) => d.id === pot.id)!.poolG,
    )
    .toBe(880);
  await boris.goto('/kitchen');
  await boris.getByRole('radio', { name: 'Fridge', exact: true }).click();
  await expect(
    boris.getByRole('button', { name: /^Salmon crepes, .*880/ }),
  ).toBeVisible();

  await access(false);
  await recognize();
  await expect(boris.locator('.ai-question')).toHaveCount(0);
  await other.close();
});
