import { expect, test, type Page, type Response } from '@playwright/test';
import { ADMIN, connect, login, register, serverMeals } from './app';

// The whole way of a shared fridge on two accounts (OCT-1288); its parts are in people.spec.ts.
test.setTimeout(90_000);

const macros = { kcal: 100, proteinG: 1, fatG: 1, carbsG: 1 };

async function post<T>(page: Page, path: string, data: object) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as T;
}

type Item = { name: string; qty: number; deletedAt: string | null };
type Dish = {
  id: number;
  name: string;
  poolG: number;
  discardedAt: string | null;
};
async function sync(page: Page) {
  const res = await page.request.get('/api/sync?since=0');
  expect(res.ok()).toBe(true);
  return (await res.json()) as {
    people: { id: number }[];
    fridgeItems?: Item[];
    readyDishes?: Dish[];
    meals: {
      items: {
        grams: number;
        givenG?: number | null;
        readyDishId?: number | null;
      }[];
    }[];
  };
}

/** The id of the only connection the user has. */
const personOf = async (page: Page) => (await sync(page)).people[0]!.id;

/** Item → amount and dish → grams left, as the app counts them; `person`: the fridge open to the user. */
async function stock(page: Page, person?: number) {
  const own = await sync(page);
  let items = own.fridgeItems ?? [];
  let dishes = own.readyDishes ?? [];
  if (person !== undefined) {
    const res = await page.request.get(`/api/people/${person}/shared?fridge=0`);
    expect(res.ok()).toBe(true);
    const { fridge } = (await res.json()) as {
      fridge: { items: Item[]; ready: Dish[] };
    };
    items = fridge.items;
    dishes = fridge.ready;
  }
  const eaten = (dish: Dish) =>
    own.meals
      .flatMap((m) => m.items)
      .filter((i) => i.readyDishId === dish.id)
      .reduce((sum, i) => sum + i.grams + (i.givenG ?? 0), 0);
  // A list, so that a copy made twice is seen.
  return [
    ...items.filter((i) => !i.deletedAt).map((i) => [i.name, i.qty] as const),
    ...dishes
      .filter((d) => !d.discardedAt)
      .map((d) => [d.name, Math.max(0, d.poolG - eaten(d))] as const),
  ]
    .map(([name, left]) => `${name} ${left}`)
    .sort();
}

const add = (page: Page, items: Record<string, number>, person?: number) =>
  post(
    page,
    `/api/fridge/items${person === undefined ? '' : `?person=${person}`}`,
    {
      items: Object.entries(items).map(([name, qty]) => ({
        name,
        qty,
        unit: 'g',
        source: 'manual',
      })),
    },
  );

const addRecipe = (page: Page, name: string, ingredient: string, grams = 300) =>
  post<{ id: number }>(page, '/api/recipes', {
    name,
    cookedG: 1200,
    servings: 4,
    note: null,
    photoId: null,
    steps: [],
    per100: null,
    servingG: null,
    ingredients: [{ name: ingredient, grams, ...macros, source: 'manual' }],
  });

/** 1200 g of a cooked dish in the user's own fridge. */
const addDish = async (page: Page, name: string) =>
  post<Dish>(page, '/api/ready-dishes', {
    recipeId: (await addRecipe(page, name, 'Beetroot')).id,
    cookedG: 1200,
  });

async function share(page: Page, shareFridge = true) {
  const res = await page.request.patch(`/api/people/${await personOf(page)}`, {
    data: { shareFridge },
  });
  expect(res.ok()).toBe(true);
}

const fridgeTab = async (page: Page) => {
  await page.goto('/kitchen');
  await page.getByRole('radio', { name: 'Fridge', exact: true }).click();
};
const row = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}, `) });
const save = (page: Page) =>
  page.getByRole('button', { name: 'Save', exact: true });

async function openPerson(page: Page, name: string) {
  await page.goto('/settings/people');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

/** Opens «Use up ingredients» of the recipe. */
async function openWriteOff(page: Page, recipe: string) {
  await page.goto('/kitchen');
  // The tab is kept when the same address opens again.
  await page.getByRole('radio', { name: 'Recipes', exact: true }).click();
  await page.getByRole('link', { name: new RegExp(recipe) }).click();
  await page.getByRole('button', { name: 'Cooked', exact: true }).click();
  await page.getByRole('button', { name: /Use up ingredients/ }).click();
  await expect(
    page.getByRole('button', { name: 'Use up 1 item' }),
  ).toBeVisible();
}

/** Runs `act` and waits for the server's answer to the diary change it makes. */
async function sent(page: Page, method: string, act: () => Promise<unknown>) {
  const done = page.waitForResponse(
    (r: Response) =>
      r.url().includes('/api/meals') && r.request().method() === method,
    { timeout: 20_000 },
  );
  await act();
  expect((await done).ok()).toBe(true);
}

/** Logs grams of a cooked dish from Today. */
async function logGrams(page: Page, dish: string, grams: number) {
  await row(page, dish).click();
  const sheet = page.getByRole('dialog');
  await sheet
    .getByRole('textbox', { name: new RegExp(dish) })
    .fill(String(grams));
  await sheet.getByRole('button', { name: /^Log to / }).click();
  await expect(sheet).toHaveCount(0);
}

/** The next `method` request to `path` is done by the server, and its answer is lost on the way back. */
async function loseAnswer(page: Page, path: RegExp, method = 'POST') {
  const statuses: number[] = [];
  await page.route(path, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const res = await route.fetch();
    statuses.push(res.status());
    await (statuses.length === 1
      ? route.abort('connectionreset')
      : route.fulfill({ response: res }));
  });
  return statuses;
}

test('items from the first access to the last: moved, changed and used up by both, ideas, three ways to end (OCT-1288)', async ({
  page: anna,
  browser,
}) => {
  // Under a service worker the AI status and ideas would pass by page.route.
  const other = await browser.newContext({ serviceWorkers: 'block' });
  const third = await browser.newContext();
  const [boris, vera] = [await other.newPage(), await third.newPage()];
  await connect(anna, boris);
  await register(vera);
  await add(anna, { Milk: 1000, Rice: 900 });
  await add(boris, { Oats: 500 });
  await addDish(boris, 'Borscht');
  await addRecipe(boris, 'Porridge', 'Rice', 300);
  await addRecipe(anna, 'Pudding', 'Rice', 200);
  const toAnna = await personOf(boris);
  const seesNothing = async () => {
    await fridgeTab(vera);
    await expect(vera.getByText('Your fridge is empty')).toBeVisible();
    await expect(
      vera.getByRole('radiogroup', { name: 'Whose fridge' }),
    ).toHaveCount(0);
    await expect(vera.getByText(/Anna|Boris|Milk|Borscht/)).toHaveCount(0);
    for (const path of [
      `/api/people/${toAnna}/shared?fridge=0`,
      `/api/cooks?days=7&person=${toAnna}`,
    ])
      expect((await vera.request.get(path)).status(), path).toBe(404);
    const write = await vera.request.post(
      `/api/fridge/items?person=${toAnna}`,
      {
        data: {
          items: [{ name: 'Salt', qty: 1, unit: 'g', source: 'manual' }],
        },
      },
    );
    expect(write.status()).toBe(404);
  };

  // Opened.
  await openPerson(anna, 'Boris');
  const access = anna.getByRole('switch', { name: /Fridge$/ });
  await access.click();
  await anna.getByRole('button', { name: 'Share the fridge' }).click();
  await expect(access).toBeChecked();
  expect(await stock(anna)).toEqual(['Milk 1000', 'Rice 900']);
  expect(await stock(boris)).toEqual(['Borscht 1200', 'Oats 500']);
  await seesNothing();

  // Moved.
  await fridgeTab(boris);
  await boris.getByRole('radio', { name: 'Anna' }).click();
  await boris.getByRole('button', { name: /^Move mine here/ }).click();
  await boris.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(boris.getByText('Moved: 1 item, 1 cooked dish')).toBeVisible();
  const moved = ['Borscht 1200', 'Milk 1000', 'Oats 500', 'Rice 900'];
  expect(await stock(anna)).toEqual(moved);
  expect(await stock(boris, toAnna)).toEqual(moved);
  expect(await stock(boris)).toEqual([]);

  // Both change the milk: Boris has it open while Anna saves hers.
  const have = (page: Page) => page.getByLabel('How much you have');
  await row(boris, 'Milk').click();
  await have(boris).fill('700');
  await fridgeTab(anna);
  await row(anna, 'Milk').click();
  await have(anna).fill('500');
  await save(anna).click();
  await expect(row(anna, 'Milk')).toContainText(/500\sg/);
  await save(boris).click();
  await expect(boris.getByText('The amount has changed')).toBeVisible();
  expect(await stock(anna)).toContain('Milk 500');
  await boris.getByRole('radio', { name: /^Your value/ }).click();
  await save(boris).click();
  await expect(row(boris, 'Milk')).toContainText(/700\sg/);
  expect(await stock(anna)).toContain('Milk 700');

  // Both use up the rice, and Boris takes his back.
  for (const [page, recipe, rice] of [
    [boris, 'Porridge', 600],
    [anna, 'Pudding', 400],
  ] as const) {
    await openWriteOff(page, recipe);
    await page.getByRole('button', { name: 'Use up 1 item' }).click();
    await expect(page.getByText('Fridge amounts went down')).toBeVisible();
    expect(await stock(anna)).toContain(`Rice ${rice}`);
  }
  await fridgeTab(boris);
  await boris.getByRole('button', { name: 'Cooking, last 7 days' }).click();
  const history = boris.getByRole('dialog', { name: 'Cooking, last 7 days' });
  await history.getByRole('button', { name: 'Undo' }).click();
  await expect(history.getByText('Undone')).toBeVisible();
  const left = ['Borscht 1200', 'Milk 700', 'Oats 500', 'Rice 700'];
  expect(await stock(anna)).toEqual(left);
  expect(await stock(boris, toAnna)).toEqual(left);

  // Ideas are asked from her fridge. The entry shows by the stored AI status, which the editor asks for.
  await boris.route('**/api/ai/status', (r) =>
    r.fulfill({
      json: {
        recognition: 'ready',
        interview: 'ready',
        providerName: 'Demo',
        baseUrlHost: null,
        refineLimit: null,
      },
    }),
  );
  await boris.route('**/api/ai/meal-ideas', (r) =>
    r.fulfill({
      json: {
        ideas: [
          {
            name: 'Rice pudding',
            servings: 1,
            topProtein: false,
            totals: { kcal: 300, proteinG: 9, fatG: 6, carbsG: 50 },
            ingredients: [{ name: 'Rice', grams: 300, per100: macros }],
            steps: ['Cook.'],
          },
        ],
      },
    }),
  );
  const status = boris.waitForResponse('**/api/ai/status');
  await boris.goto('/kitchen/new');
  await status;
  await fridgeTab(boris);
  const asked = boris.waitForRequest('**/api/ai/meal-ideas');
  await boris.getByRole('button', { name: 'Ideas from what I have' }).click();
  expect((await asked).postDataJSON()).toMatchObject({
    fromFridge: { person: toAnna },
  });
  await expect(boris.getByText('Rice pudding').first()).toBeVisible();
  expect(await stock(anna)).toEqual(left);

  // Each has eaten of the pot by the end: his copy is what is left of it, not a new pot.
  await boris.goto('/');
  await sent(boris, 'POST', () => logGrams(boris, 'Borscht', 200));
  await anna.goto('/');
  await sent(anna, 'POST', () => logGrams(anna, 'Borscht', 100));
  let hers = ['Borscht 900', 'Milk 700', 'Oats 500', 'Rice 700'];
  let his = ['Borscht 900', 'Oats 500'];
  expect(await stock(anna)).toEqual(hers);
  expect(await stock(boris, toAnna)).toEqual(hers);
  const closed = async (person: number) => {
    expect(await stock(anna)).toEqual(hers);
    expect(await stock(boris)).toEqual(his);
    const shared = await boris.request.get(
      `/api/people/${person}/shared?fridge=0`,
    );
    expect(shared.status()).toBe(404);
    await fridgeTab(boris);
    await expect(row(boris, 'Oats')).toBeVisible();
    await expect(row(boris, 'Milk')).toHaveCount(0);
    await expect(boris.getByRole('radio', { name: 'Anna' })).toHaveCount(0);
  };

  // Ended by its owner.
  await openPerson(anna, 'Boris');
  await access.click();
  await anna.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(access).not.toBeChecked();
  await closed(toAnna);

  // By the one who got it: only what he added since is copied.
  await share(anna);
  await add(boris, { Salt: 100 }, toAnna);
  hers = [...hers, 'Salt 100'].sort();
  expect(await stock(boris, toAnna)).toEqual(hers);
  expect(await stock(boris)).toEqual(his);
  await openPerson(boris, 'Anna');
  await boris.getByRole('button', { name: /^Fridge/ }).click();
  await boris.getByRole('button', { name: 'Opt out' }).click();
  await boris.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(boris.getByRole('button', { name: /^Fridge/ })).toHaveCount(0);
  his = [...his, 'Salt 100'].sort();
  await closed(toAnna);

  // With the connection.
  await share(anna);
  await add(boris, { Tea: 50 }, toAnna);
  hers = [...hers, 'Tea 50'].sort();
  expect(await stock(anna)).toEqual(hers);
  await openPerson(anna, 'Boris');
  const remove = anna.getByRole('button', { name: 'Remove connection' });
  await remove.click();
  await anna
    .getByRole('dialog', { name: 'Remove connection?' })
    .getByRole('button', { name: 'Remove connection' })
    .click();
  await expect(anna.getByText('Connection removed')).toBeVisible();
  his = [...his, 'Tea 50'].sort();
  await closed(toAnna);
  for (const page of [anna, boris])
    expect((await sync(page)).people).toEqual([]);

  // Both diaries are as they were eaten.
  expect((await serverMeals(anna)).flatMap((m) => m.items)).toMatchObject([
    { name: 'Borscht', grams: 100 },
  ]);
  expect((await serverMeals(boris)).flatMap((m) => m.items)).toMatchObject([
    { name: 'Borscht', grams: 200 },
  ]);
  await seesNothing();
  await other.close();
  await third.close();
});

test('one pot for two: overdrawn offline, corrected, split, and left to its owner when the other account goes (OCT-1288)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext({ serviceWorkers: 'block' });
  const boris = await other.newPage();
  const emails = await connect(anna, boris);
  await addDish(anna, 'Borscht');
  await share(anna);
  const toAnna = await personOf(boris);
  /** What is left, on both screens and by the server's numbers. */
  const left = async (grams: number) => {
    expect(await stock(anna)).toEqual([`Borscht ${grams}`]);
    expect(await stock(boris, toAnna)).toEqual([`Borscht ${grams}`]);
    for (const page of [anna, boris]) {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
      if (grams)
        await expect(row(page, 'Borscht')).toContainText(
          new RegExp(`(^|\\D)${grams.toLocaleString('en')}\\sg`),
        );
      else await expect(row(page, 'Borscht')).toHaveCount(0);
    }
  };
  const eaten = async (page: Page) =>
    (await serverMeals(page)).flatMap((m) => m.items.map((i) => i.grams));
  await left(1200);
  await sent(anna, 'POST', () => logGrams(anna, 'Borscht', 300));
  await left(900);

  // More than is left, offline: taken at once on his screen, on hers once it is sent.
  // On a scrolled page WebKit misses the first click after the offline bar comes.
  await boris.evaluate(() => scrollTo(0, 0));
  await other.setOffline(true);
  await expect(boris.getByText(/^Offline/)).toBeVisible();
  await logGrams(boris, 'Borscht', 1000);
  await expect(row(boris, 'Borscht')).toHaveCount(0);
  expect(await stock(anna)).toEqual(['Borscht 900']);
  expect(await eaten(boris)).toEqual([]);
  await sent(boris, 'POST', () => other.setOffline(false));
  await left(0);
  expect(await eaten(anna)).toEqual([300]);
  expect(await eaten(boris)).toEqual([1000]);

  // Below zero is remembered: the exact amount comes back.
  const meal = boris.locator('.meal-row').filter({ hasText: 'Borscht' });
  await meal.click();
  await boris.getByRole('textbox', { name: 'Weight of Borscht' }).fill('600');
  await sent(boris, 'PATCH', () => save(boris).click());
  await left(300);
  await meal.click();
  await sent(boris, 'DELETE', () =>
    boris.getByRole('button', { name: 'Delete entry' }).click(),
  );
  await left(900);
  await sent(boris, 'POST', () => logGrams(boris, 'Borscht', 200));
  await left(700);

  // Weighed anew by the one who does not own it.
  await boris.getByRole('button', { name: 'Actions: Borscht' }).click();
  await boris.getByRole('button', { name: /^Change leftovers/ }).click();
  const weighed = boris.getByRole('dialog', { name: 'How much is left' });
  await weighed.getByRole('textbox', { name: 'Left' }).fill('600');
  await save(boris).click();
  await expect(weighed).toHaveCount(0);
  await left(600);

  // A half of his serving goes to her: it is already out of the pot.
  await meal.click();
  await boris.getByRole('button', { name: 'Split', exact: true }).click();
  await boris.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(boris.getByText('Sent · Anna')).toBeVisible();
  await left(600);
  await anna
    .getByRole('region', { name: 'Offer: Boris' })
    .getByRole('button', { name: 'Accept' })
    .click();
  await expect(anna.getByText(/^Logged: /)).toBeVisible();
  await left(600);
  expect((await eaten(anna)).sort()).toEqual([100, 300]);
  expect(await eaten(boris)).toEqual([100]);

  // His account goes, with his diary: what he ate stays out of the pot.
  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN.email);
  const users = (await (await admin.request.get('/api/admin/users')).json()) as
    | { id: number; email: string }[]
    | { users: { id: number; email: string }[] };
  const { id } = (Array.isArray(users) ? users : users.users).find(
    (u) => u.email === emails.boris,
  )!;
  expect(
    (await admin.request.delete(`/api/admin/users/${id}`, { data: {} })).ok(),
  ).toBe(true);
  expect((await boris.request.get('/api/sync?since=0')).status()).toBe(401);
  expect((await sync(anna)).people).toEqual([]);
  expect(await stock(anna)).toEqual(['Borscht 600']);
  await anna.goto('/');
  await expect(row(anna, 'Borscht')).toContainText(/600\sg/);
  expect((await eaten(anna)).sort()).toEqual([100, 300]);
  await admin.context().close();
  await other.close();
});

test('a lost answer and an access closed on the way: nothing in a shared fridge is doubled or lost (OCT-1288)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext({ serviceWorkers: 'block' });
  const boris = await other.newPage();
  await connect(anna, boris);
  await add(anna, { Rice: 900 });
  await addDish(anna, 'Borscht');
  await addRecipe(boris, 'Porridge', 'Rice', 300);
  await share(anna);
  const toAnna = await personOf(boris);

  // Added: the first answer is lost, the second press does not add another.
  await fridgeTab(boris);
  await expect(row(boris, 'Rice')).toBeVisible();
  const added = await loseAnswer(boris, /\/api\/fridge\/items\?/);
  await boris.getByRole('button', { name: 'Add an item' }).first().click();
  await boris.getByRole('button', { name: /^(Enter|Fill in) / }).click();
  await boris.getByLabel('Name').fill('Oats');
  await boris.getByLabel('How much you have').fill('500');
  await save(boris).click();
  await expect(
    boris.getByText('Couldn’t save the item. Try again.'),
  ).toBeVisible();
  await save(boris).click();
  await expect(row(boris, 'Oats')).toBeVisible();
  expect(added).toEqual([201, 200]);
  expect(await stock(anna)).toEqual(['Borscht 1200', 'Oats 500', 'Rice 900']);

  // Moved.
  await add(boris, { Tea: 50 });
  await fridgeTab(boris);
  await boris.getByRole('radio', { name: 'Anna' }).click();
  const moved = await loseAnswer(boris, /\/api\/fridge\/transfer\?/);
  await boris.getByRole('button', { name: /^Move mine here/ }).click();
  const move = boris.getByRole('button', { name: 'Move', exact: true });
  await move.click();
  await expect(boris.getByText(/^The connection dropped/)).toBeVisible();
  await move.click();
  await expect(boris.getByText('Moved: 1 item')).toBeVisible();
  expect(moved).toHaveLength(2);
  const all = ['Borscht 1200', 'Oats 500', 'Rice 900', 'Tea 50'];
  expect(await stock(anna)).toEqual(all);
  expect(await stock(boris)).toEqual([]);

  // Used up.
  const used = await loseAnswer(boris, /\/api\/cooks\?/);
  await openWriteOff(boris, 'Porridge');
  const useUp = boris.getByRole('button', { name: 'Use up 1 item' });
  await useUp.click();
  await expect(
    boris.getByText('Couldn’t use up the ingredients. Try again.'),
  ).toBeVisible();
  await useUp.click();
  await expect(boris.getByText('Fridge amounts went down')).toBeVisible();
  expect(used).toEqual([201, 200]);
  expect(await stock(anna)).toContain('Rice 600');

  // Logged: the app sends it again by itself, at the latest on the next start.
  const logged = await loseAnswer(boris, /\/api\/meals$/);
  await boris.goto('/');
  await logGrams(boris, 'Borscht', 200);
  await expect.poll(() => logged[0]).toBe(201);
  await boris.goto('/');
  await expect.poll(() => logged.slice(0, 2)).toEqual([201, 200]);
  expect(await stock(anna)).toContain('Borscht 1000');
  expect(await stock(boris, toAnna)).toContain('Borscht 1000');

  // Closed while he is using up: refused, and his copies are the same as if he had not tried.
  await openWriteOff(boris, 'Porridge');
  await share(anna, false);
  const hers = ['Borscht 1000', 'Oats 500', 'Rice 600', 'Tea 50'];
  const refused = boris.waitForResponse(
    (r) => r.url().includes('/api/cooks') && r.request().method() === 'POST',
  );
  await useUp.click();
  expect((await refused).status()).toBe(404);
  expect(await stock(anna)).toEqual(hers);
  expect(await stock(boris)).toEqual(['Oats 500', 'Tea 50']);

  // Closed while his serving waits for the network: it stays in his diary and leaves her pot alone.
  await share(anna);
  // The copies are in his own fridge now, so hers is not chosen by itself.
  await fridgeTab(boris);
  await boris.getByRole('radio', { name: 'Anna' }).click();
  // The choice is stored by then.
  await expect(row(boris, 'Rice')).toBeVisible();
  // `route.fetch` would go past the lost network.
  await boris.unroute(/\/api\/meals$/);
  await boris.goto('/');
  await expect(row(boris, 'Borscht')).toContainText(/1,000\sg/);
  await boris.evaluate(() => scrollTo(0, 0));
  await other.setOffline(true);
  await expect(boris.getByText(/^Offline/)).toBeVisible();
  await logGrams(boris, 'Borscht', 300);
  await share(anna, false);
  await sent(boris, 'POST', () => other.setOffline(false));
  await boris.goto('/');
  await expect(
    boris.locator('.meal-row').filter({ hasText: 'Borscht' }),
  ).toHaveCount(2);
  await expect(row(boris, 'Borscht')).toHaveCount(0);
  expect(
    (await serverMeals(boris))
      .flatMap((m) => m.items.map((i) => i.grams))
      .sort(),
  ).toEqual([200, 300]);
  expect(await serverMeals(anna)).toEqual([]);
  expect(await stock(anna)).toEqual(hers);
  expect(await stock(boris)).toEqual(['Oats 500', 'Tea 50']);
  await other.close();
});
