import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, addMeal, connect, login, register, serverMeals } from './app';

const PHOTO = resolve('apps/server/test-photos/crepes-salad.jpg');

test('two people connect by a link through the sign-in, then one removes the connection (OCT-1259)', async ({
  page: anna,
  browser,
}) => {
  await register(anna);
  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: 'Add a person' }).click();
  await anna.getByRole('button', { name: /^Invite/ }).click();
  // The account has no name yet.
  await anna.getByRole('textbox', { name: 'Name' }).fill('Anna');
  await anna.getByRole('button', { name: 'Continue' }).click();
  const code = await anna.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).innerText();

  const other = await browser.newContext();
  const boris = await other.newPage();
  const email = await register(boris);
  await other.clearCookies();
  await boris.goto(`/people/join#${code}`);
  await expect(boris.getByLabel('Email')).toBeVisible();
  expect(boris.url()).not.toContain(code);
  await expect(boris.getByText('Anna')).toHaveCount(0);
  await boris.getByLabel('Email').fill(email);
  await boris.getByRole('textbox', { name: 'Password' }).fill(ADMIN.password);
  await boris.getByRole('button', { name: 'Sign in' }).click();
  await boris.getByRole('textbox', { name: 'Name' }).fill('Boris');
  await boris.getByRole('button', { name: 'Continue' }).click();
  const sheet = boris.getByRole('dialog', { name: 'Connect?' });
  await expect(sheet.getByText('Anna')).toBeVisible();
  await expect(sheet.getByText('Boris')).toBeVisible();
  await sheet.getByRole('button', { name: 'Connect' }).click();
  await expect(boris.getByRole('button', { name: /^Anna/ })).toBeVisible();

  await anna.reload();
  await anna.getByRole('button', { name: /^Boris/ }).click();
  await anna.getByRole('switch', { name: /Dishes$/ }).click();
  await expect(anna.getByText('You don’t offer parts of dishes')).toBeVisible();
  // The other side sees it, but cannot change it.
  await boris.reload();
  await boris.getByRole('button', { name: /^Anna/ }).click();
  // Recipes and the fridge both ways, and her dishes.
  await expect(boris.getByText('Closed', { exact: true })).toHaveCount(5);

  await boris.getByRole('button', { name: 'Remove connection' }).click();
  await boris.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(boris.getByText('Connection removed')).toBeVisible();
  await anna.reload();
  await expect(
    anna.getByRole('heading', { name: 'Share food with people you know' }),
  ).toBeVisible();
  await other.close();
});

test('shared links open with their preview language, the code stays in the browser (OCT-1514)', async ({
  page: anna,
  browser,
}) => {
  await anna.addInitScript(() => {
    const sent: ShareData[] = [];
    Object.assign(window, { sent });
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => void sent.push(data),
    });
    // Copying fails: the sheet shows the link itself.
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await register(anna, 'ru');
  const word = 'a'.repeat(40);
  expect(
    (
      await anna.request.put('/api/account/name', { data: { name: word } })
    ).ok(),
  ).toBe(true);
  await anna.setViewportSize({ width: 320, height: 640 });
  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: 'Добавить человека' }).click();
  await anna.getByRole('button', { name: /^Пригласить/ }).click();
  await anna.getByRole('button', { name: 'Поделиться ссылкой' }).click();
  await anna.getByRole('button', { name: 'Скопировать ссылку' }).click();
  const [data] = await anna.evaluate(
    () => (window as unknown as { sent: ShareData[] }).sent,
  );
  expect(Object.keys(data!)).toEqual(['text']);
  expect(data!.text).toContain(`${word} приглашает вас`);
  const people = data!.text!.split('\n').pop()!;
  expect(people).toMatch(/^http.*\/people\/join\?lang=ru#[A-Z2-9-]{9}$/);
  await expect(anna.getByText(people)).toBeVisible();
  expect(
    await anna.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog *')]
        .filter((el) => el.scrollWidth > el.clientWidth && el.clientWidth)
        .filter((el) => getComputedStyle(el).overflowX !== 'visible')
        .map((el) => el.className),
    ),
  ).toEqual([]);

  // The two links of the admin, as the app sends them in Russian.
  const guest = await browser.newContext();
  const page = await guest.newPage();
  const user = await register(page);
  await login(page, ADMIN.email);
  const post = async (path: string, body = {}) => {
    const res = await page.request.post(path, { data: body });
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { url: string }).url.replace(
      '#',
      '?lang=ru#',
    );
  };
  const invite = await post('/api/admin/invites', {
    email: `link-${randomUUID()}@example.com`,
  });
  const users = (await (await page.request.get('/api/admin/users')).json()) as {
    id: number;
    email: string;
  }[];
  const { id } = users.find((u) => u.email === user)!;
  const recovery = await post(`/api/admin/users/${id}/recovery-link`);
  await guest.clearCookies();

  const seen: string[] = [];
  page.on('request', (r) => {
    seen.push(r.url());
  });
  for (const [link, ready] of [
    [people, page.getByLabel('Email')],
    [invite, page.getByRole('heading', { name: /invited/ })],
    [recovery, page.getByRole('heading', { name: /access/i })],
  ] as const) {
    // As a messenger reads it: a later visit of a browser gets the page from the service worker.
    const html = await (await page.request.get(link)).text();
    expect(html).toContain('Дневник питания');
    await page.goto(link);
    await expect(ready).toBeVisible();
    const code = link.split('#')[1]!;
    expect(seen.filter((u) => u.includes(code))).toEqual([]);
  }
  await guest.close();
});

test('a part of a meal goes to a person: undone, withdrawn, declined and brought back (OCT-1262)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);

  await anna.goto('/');
  await addMeal(anna, 'Shared pie');
  await anna.getByText('Shared pie').click();
  const weight = anna.getByRole('textbox', { name: 'Weight of Shared pie' });
  await expect(weight).toHaveValue('250');

  const send = async () => {
    await anna.getByRole('button', { name: 'Split', exact: true }).click();
    await anna.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(anna.getByText('Sent · Boris')).toBeVisible();
    await expect(weight).toHaveValue('125');
  };
  // A phone: the toast stands above «Done», and both can be pressed (OCT-1334).
  const desktop = anna.viewportSize()!;
  await anna.setViewportSize({ width: 390, height: 844 });
  await send();
  // The split is stored already, so there is nothing to save (OCT-1578).
  const done = anna.getByRole('button', { name: 'Done', exact: true });
  const undo = anna.getByRole('button', { name: 'Undo' });
  await expect(async () => {
    const toast = (await anna.locator('.toast__inner').boundingBox())!;
    const footer = (await anna.locator('.meal-edit__footer').boundingBox())!;
    expect(toast.y + toast.height).toBeLessThanOrEqual(footer.y);
  }).toPass({ timeout: 2000 });
  await done.click({ trial: true });
  await undo.click();
  await anna.setViewportSize(desktop);
  await expect(weight).toHaveValue('250');
  await expect(anna.getByText('Taken back')).toBeVisible();

  await send();
  await anna.getByRole('button', { name: 'Withdraw: Boris' }).click();
  await anna.getByRole('button', { name: 'Keep my share' }).click();
  await expect(anna.getByText('Withdrawn', { exact: true })).toBeVisible();
  await expect(weight).toHaveValue('125');
  await anna
    .getByRole('button', { name: 'Take back what I gave: Boris' })
    .click();
  await expect(weight).toHaveValue('250');

  await send();
  const sync = await boris.request.get('/api/sync?since=0');
  const { offers } = (await sync.json()) as { offers: { id: number }[] };
  expect(offers).toHaveLength(1);
  const declined = await boris.request.post(
    `/api/offers/${offers[0]!.id}/decline`,
    { data: {} },
  );
  expect(declined.ok()).toBe(true);
  await anna.reload();
  await expect(anna.getByText('Declined', { exact: true })).toBeVisible();
  // «Split» again asks first, and the sheet shares the whole (OCT-1538).
  const sheet = anna.getByRole('dialog', { name: 'Split', exact: true });
  await anna.getByRole('button', { name: 'Split', exact: true }).click();
  await anna.getByRole('button', { name: 'Take back and split' }).click();
  await expect(sheet).toBeVisible();
  await anna.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(weight).toHaveValue('250');

  // Taken back rows go without a question, the last with its section (OCT-1537).
  const remove = anna.getByRole('button', { name: 'Remove: Boris' });
  await expect(remove).toHaveCount(3);
  for (const left of [2, 1, 0]) {
    await remove.first().click();
    await expect(remove).toHaveCount(left);
  }
  await expect(anna.getByRole('heading', { name: 'Shared' })).toHaveCount(0);

  // Not taken back: my share stays, and the row is gone after a reload and on another device.
  await send();
  await anna.getByRole('button', { name: 'Withdraw: Boris' }).click();
  await anna.getByRole('button', { name: 'Keep my share' }).click();
  await remove.click();
  await anna
    .getByRole('button', { name: 'Remove without taking back' })
    .click();
  await expect(remove).toHaveCount(0);
  await expect(weight).toHaveValue('125');
  await anna.reload();
  await expect(weight).toHaveValue('125');
  await expect(anna.getByRole('heading', { name: 'Shared' })).toHaveCount(0);
  const second = await browser.newContext({
    storageState: await anna.context().storageState(),
  });
  const phone = await second.newPage();
  await phone.goto('/');
  await phone.getByText('Shared pie').click();
  await expect(
    phone.getByRole('textbox', { name: 'Weight of Shared pie' }),
  ).toHaveValue('125');
  await expect(phone.getByRole('heading', { name: 'Shared' })).toHaveCount(0);
  await second.close();
  await other.close();
});

test('a part of a meal arrives on Today: accepted, declined, withdrawn while on screen (OCT-1263)', async ({
  page: boris,
  browser,
}) => {
  const other = await browser.newContext();
  const anna = await other.newPage();
  await connect(anna, boris);
  const post = async (
    page: typeof anna,
    path: string,
    data: object = {},
  ): Promise<unknown> => {
    const res = await page.request.post(path, { data });
    expect(res.ok()).toBe(true);
    return res.json();
  };
  await anna.goto('/');
  await addMeal(anna, 'Shared pie');

  /** Half of what Anna has left goes to Boris. */
  const send = async () => {
    const { meals, people } = (await (
      await anna.request.get('/api/sync?since=0')
    ).json()) as {
      meals: { clientId: string; editRev: number }[];
      people: { id: number }[];
    };
    const { split } = (await post(anna, '/api/splits', {
      clientId: randomUUID(),
      personId: people[0]!.id,
      mealClientId: meals[0]!.clientId,
      baseRev: meals[0]!.editRev,
      parts: 2,
      mine: 1,
      withPhoto: false,
    })) as { split: { id: number } };
    return split.id;
  };
  const card = boris.getByRole('region', { name: 'Offer: Anna' });
  const accept = card.getByRole('button', { name: 'Accept' });

  await send();
  await boris.goto('/');
  await expect(card.getByText('Shared pie')).toBeVisible();
  await expect(card.getByText(/125\sg/)).toBeVisible();
  await accept.click();
  await expect(boris.getByText(/^Logged: /)).toBeVisible();
  await expect(card).toHaveCount(0);
  await boris.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(
    boris.getByRole('textbox', { name: 'Weight of Shared pie' }),
  ).toHaveValue('125');

  // Split further from «⋯»: Anna is not offered her own part, and the focus returns to «⋯» (OCT-1541).
  const more = boris.getByRole('button', { name: 'Meal actions' });
  const split = boris.getByRole('dialog', { name: 'Split', exact: true });
  const heading = split.getByRole('heading', { name: 'Split', exact: true });
  await expect(
    boris.getByRole('button', { name: 'Split', exact: true }),
  ).toHaveCount(0);
  const openSplit = async () => {
    await more.click();
    await boris.getByRole('button', { name: 'Split', exact: true }).click();
    await expect(heading).toBeFocused();
  };
  await openSplit();
  await expect(split.getByRole('radio')).toHaveCount(1);
  await expect(
    split.getByRole('radiogroup', { name: 'Split with' }),
  ).toHaveAccessibleDescription(
    'The person who shared this with you isn’t listed.',
  );
  await boris.keyboard.press('Escape');
  await expect(split).toHaveCount(0);
  await expect(more).toBeFocused();
  await openSplit();
  await split.getByRole('button', { name: 'Keep my share' }).click();
  const weight = boris.getByRole('textbox', { name: 'Weight of Shared pie' });
  await expect(weight).toHaveValue('63');
  await expect(more).toBeFocused();
  await boris.getByRole('button', { name: 'Undo' }).click();
  await expect(weight).toHaveValue('125');
  await expect(more).toBeFocused();

  await send();
  await boris.goto('/');
  await card.getByRole('button', { name: 'Decline' }).click();
  await boris
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Decline' })
    .click();
  await expect(card).toHaveCount(0);

  const id = await send();
  await boris.reload();
  await expect(accept).toBeVisible();
  await post(anna, `/api/splits/${id}/recall`, { restore: true });
  await accept.click();
  await expect(card.getByText('Offer withdrawn')).toBeVisible();
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
  const title = boris.getByRole('heading', { level: 1 });
  await expect(title).toBeFocused();
  const { meals } = (await (
    await boris.request.get('/api/sync?since=0')
  ).json()) as { meals: unknown[] };
  expect(meals).toHaveLength(1);

  // The last one goes in the sheet: it closes, and the focus is not lost with it (OCT-1335).
  await send();
  await send();
  await boris.reload();
  await boris.getByRole('button', { name: '1 more offer' }).click();
  const sheet = boris.getByRole('dialog', { name: 'Offers' });
  const inSheet = sheet.getByRole('region', { name: 'Offer: Anna' });
  await inSheet.first().getByRole('button', { name: 'Accept' }).click();
  await expect(inSheet).toHaveCount(1);
  await inSheet.getByRole('button', { name: 'Accept' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(title).toBeFocused();
  await other.close();
});

test('recipes are opened to a person and leave their device when closed, given up or unlinked (OCT-1277)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const saved = await anna.request.post('/api/recipes', {
    data: {
      name: 'Borscht',
      cookedG: 1000,
      servings: 4,
      note: null,
      photoId: null,
      steps: [],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Beet',
          grams: 1000,
          kcal: 40,
          proteinG: 2,
          fatG: 0,
          carbsG: 9,
          source: 'manual',
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);

  const asked: string[] = [];
  boris.on('request', (r) => {
    if (r.url().includes('/shared?')) asked.push(r.url());
  });
  /** What Boris's device keeps of other people's recipes. */
  const kept = () =>
    boris.evaluate(async () => {
      const names: string[] = [];
      for (const { name } of await indexedDB.databases()) {
        if (!name?.startsWith('oct-')) continue;
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open(name);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        if (db.objectStoreNames.contains('sharedRecipes'))
          names.push(
            ...(await new Promise<string[]>((resolve) => {
              const all = db
                .transaction('sharedRecipes')
                .objectStore('sharedRecipes')
                .getAll();
              all.onsuccess = () =>
                resolve(all.result.map((r: { name: string }) => r.name));
            })),
          );
        db.close();
      }
      return names;
    });
  const row = boris.getByRole('button', { name: /^Recipes/ });
  const mine = anna.getByRole('switch', { name: /Recipes$/ });
  const share = async () => {
    await mine.click();
    await anna.getByRole('button', { name: 'Open recipes' }).click();
    await expect(mine).toBeChecked();
    await boris.reload();
    await expect(row).toBeVisible();
    await expect.poll(kept).toEqual(['Borscht']);
  };

  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: /^Boris/ }).click();
  await boris.goto('/settings/people');
  await boris.getByRole('button', { name: /^Anna/ }).click();
  await expect(boris.getByRole('heading', { name: 'Anna' })).toBeVisible();
  expect(asked).toEqual([]);

  await share();
  await mine.click();
  await anna.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(mine).not.toBeChecked();
  await boris.reload();
  await expect(boris.getByRole('heading', { name: 'Anna' })).toBeVisible();
  await expect.poll(kept).toEqual([]);

  await share();
  await row.click();
  await boris.getByRole('button', { name: 'Opt out' }).click();
  await boris
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Opt out' })
    .click();
  await expect(row).toHaveCount(0);
  await expect.poll(kept).toEqual([]);
  await anna.reload();
  await expect(mine).not.toBeChecked();

  await share();
  await anna.getByRole('button', { name: 'Remove connection' }).click();
  await anna.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(anna.getByText('Connection removed')).toBeVisible();
  await boris.reload();
  await expect(
    boris.getByRole('heading', { name: 'Share food with people you know' }),
  ).toBeVisible();
  await expect.poll(kept).toEqual([]);
  await other.close();
});

test('another person’s recipe is found by its author, logged, and leaves with its photo when closed (OCT-1359)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const photo = await anna.request.post('/api/photos', {
    data: readFileSync(PHOTO),
    headers: { 'content-type': 'image/jpeg' },
  });
  const { photoId } = (await photo.json()) as { photoId: string };
  const saved = await anna.request.post('/api/recipes', {
    data: {
      name: 'Borscht',
      cookedG: null,
      servings: null,
      note: null,
      photoId,
      steps: [],
      per100: { kcal: 50, proteinG: 2, fatG: 1, carbsG: 8 },
      servingG: 250,
      ingredients: [],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const share = async (on: boolean) => {
    const sync = await anna.request.get('/api/sync?since=0');
    const { people } = (await sync.json()) as { people: { id: number }[] };
    const res = await anna.request.patch(`/api/people/${people[0]!.id}`, {
      data: { shareRecipes: on },
    });
    expect(res.ok(), await res.text()).toBe(true);
  };
  await share(true);

  await boris.goto('/kitchen');
  await boris.getByRole('radio', { name: /^Anna/ }).click();
  await boris.getByRole('link', { name: /Borscht.*Author: Anna/ }).click();
  const hero = boris.locator('.recipe__photo img');
  await expect
    .poll(() => hero.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  const src = (await hero.getAttribute('src'))!;
  expect(src).toMatch(/^\/api\/people\/\d+\/photos\//);
  await boris.getByRole('button', { name: 'Log a serving' }).click();
  await boris.getByRole('button', { name: /^Log to / }).click();
  await expect(boris.getByRole('dialog')).toHaveCount(0);

  const cached = () =>
    boris.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys())
        for (const r of await (await caches.open(name)).keys())
          urls.push(r.url);
      return urls.filter((u) => u.includes('/api/people/'));
    });
  expect(await cached()).toEqual([]);
  await share(false);
  await boris.reload();
  await expect(boris.getByText('Recipe unavailable')).toBeVisible();
  expect(
    await boris.evaluate(async (url) => (await fetch(url)).status, src),
  ).toBe(404);
  await boris.getByRole('button', { name: 'Back to recipes' }).click();
  await expect(boris.getByText('Borscht')).toHaveCount(0);
  // The entry stays.
  await boris.goto('/');
  await expect(boris.getByText('Borscht')).toBeVisible();
  await other.close();
});

test('a shared fridge is closed: each keeps their own, theirs leaves the device (OCT-1362)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const add = async (page: Page, name: string, person?: number) => {
    const res = await page.request.post(
      `/api/fridge/items${person === undefined ? '' : `?person=${person}`}`,
      {
        data: {
          clientId: randomUUID(),
          items: [{ name, qty: 500, unit: 'g', source: 'manual' }],
        },
      },
    );
    expect(res.ok(), await res.text()).toBe(true);
  };
  await add(anna, 'Milk');

  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: /^Boris/ }).click();
  const share = anna.getByRole('switch', { name: /Fridge$/ });
  await share.click();
  await expect(
    anna.getByText('Leftovers can hint at how much you ate'),
  ).toBeVisible();
  await anna.getByRole('button', { name: 'Share the fridge' }).click();
  await expect(share).toBeChecked();

  await boris.goto('/settings/people');
  await boris.getByRole('button', { name: /^Anna/ }).click();
  await boris.getByRole('button', { name: /^Fridge/ }).click();
  await boris.getByRole('button', { name: 'Go to the fridge' }).click();
  await expect(boris.getByRole('radio', { name: 'Anna' })).toBeChecked();
  const row = (page: Page, name: string) =>
    page.getByRole('button', { name: new RegExp(`^${name},`) });
  await expect(row(boris, 'Milk')).toBeVisible();
  const sync = await boris.request.get('/api/sync?since=0');
  const { people } = (await sync.json()) as { people: { id: number }[] };
  await add(boris, 'Oats', people[0]!.id);

  await share.click();
  const ask = anna.getByRole('dialog', { name: 'Stop sharing the fridge?' });
  await expect(ask.getByText('2 items', { exact: true })).toBeVisible();
  await expect(ask.getByText('1 item', { exact: true })).toBeVisible();
  await ask.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(ask).toHaveCount(0);
  await expect(share).not.toBeChecked();

  await boris.reload();
  await expect(boris.getByText('The shared fridge is closed')).toBeVisible();
  await expect(
    boris.getByText('What you added was copied here: 1 item.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(row(boris, 'Oats')).toBeVisible();
  await expect(row(boris, 'Milk')).toHaveCount(0);
  const theirs = () =>
    boris.evaluate(async () => {
      let left = 0;
      for (const { name } of await indexedDB.databases()) {
        if (!name?.startsWith('oct-')) continue;
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open(name);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        for (const store of ['sharedFridge', 'sharedReady'])
          if (db.objectStoreNames.contains(store))
            left += await new Promise<number>((resolve) => {
              const count = db.transaction(store).objectStore(store).count();
              count.onsuccess = () => resolve(count.result);
            });
        db.close();
      }
      return left;
    });
  await expect.poll(theirs).toBe(0);

  const saved = boris.waitForResponse(
    (r) =>
      r.url().endsWith('/api/account/settings') &&
      r.request().method() === 'PATCH',
  );
  await boris.getByRole('button', { name: 'Got it' }).click();
  expect((await saved).ok()).toBe(true);
  await boris.reload();
  await expect(row(boris, 'Oats')).toBeVisible();
  await expect(boris.getByText('The shared fridge is closed')).toHaveCount(0);
  await anna.goto('/kitchen');
  await anna.getByRole('radio', { name: 'Fridge', exact: true }).click();
  await expect(row(anna, 'Oats')).toBeVisible();
  await expect(row(anna, 'Milk')).toBeVisible();
  await other.close();
});

test('another person’s recipe is cooked and copied, and leaves when its author hides it (OCT-1360)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const saved = await anna.request.post('/api/recipes', {
    data: {
      name: 'Solyanka',
      cookedG: 1200,
      servings: 4,
      note: null,
      photoId: null,
      steps: [{ text: 'Simmer for an hour', photoId: null }],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Beetroot',
          grams: 600,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { id } = (await saved.json()) as { id: number };
  const { people } = (await (
    await anna.request.get('/api/sync?since=0')
  ).json()) as { people: { id: number }[] };
  const access = await anna.request.patch(`/api/people/${people[0]!.id}`, {
    data: { shareRecipes: true },
  });
  expect(access.ok()).toBe(true);
  const item = await boris.request.post('/api/fridge/items', {
    data: {
      items: [
        {
          name: 'Beetroot',
          qty: 1000,
          unit: 'g',
          source: 'manual',
          kcal: 40,
          proteinG: 1,
          fatG: 0,
          carbsG: 9,
        },
      ],
    },
  });
  expect(item.ok(), await item.text()).toBe(true);
  type Synced = {
    recipes: { id: number; cookedG: number; copiedFrom?: number | null }[];
    fridgeItems: { qty: number }[];
    readyDishes: { poolG: number; recipeId: number | null }[];
  };
  const synced = async (page: Page) =>
    (await (await page.request.get('/api/sync?since=0')).json()) as Synced;

  // He cooks it: his fridge goes down, the leftovers are his, her recipe stays as it was.
  await boris.goto('/kitchen');
  await boris.getByRole('link', { name: /Solyanka.*Author: Anna/ }).click();
  await boris.getByRole('link', { name: 'Cook', exact: true }).click();
  await boris.getByRole('button', { name: 'Done' }).click();
  await boris.getByRole('textbox', { name: 'Cooked weight' }).fill('1000');
  await boris.getByRole('button', { name: /^Use up ingredients/ }).click();
  await boris.getByRole('button', { name: 'Use up 1 item' }).click();
  await expect(boris.getByText('Fridge amounts went down')).toBeVisible();
  await boris.getByRole('button', { name: 'Save and close' }).click();
  await expect(boris.getByText(/^Solyanka\s— kept$/)).toBeVisible();
  const his = await synced(boris);
  expect(his.fridgeItems.map((i) => i.qty)).toEqual([400]);
  expect(his.readyDishes).toMatchObject([{ poolG: 1000, recipeId: null }]);
  expect((await synced(anna)).recipes.find((r) => r.id === id)?.cookedG).toBe(
    1200,
  );

  await boris.getByRole('button', { name: /^Save to my recipes/ }).click();
  await expect(boris.getByText('Recipe saved')).toBeVisible();
  await expect(
    boris.getByRole('button', { name: /^You already have a copy/ }),
  ).toBeVisible();
  expect((await synced(boris)).recipes.map((r) => r.copiedFrom)).toEqual([id]);

  // She hides it: gone for him, the copy stays.
  await anna.goto('/kitchen');
  await anna.getByRole('link', { name: /Solyanka/ }).click();
  await anna.getByRole('button', { name: 'More' }).click();
  await anna.getByRole('button', { name: 'Hide from others' }).click();
  await expect(
    anna.getByText('Hidden from others', { exact: true }),
  ).toBeVisible();
  await boris.reload();
  await expect(boris.getByText('Recipe unavailable')).toBeVisible();
  await boris.getByRole('button', { name: 'Back to recipes' }).click();
  await expect(boris.getByRole('link', { name: /Solyanka/ })).toHaveCount(1);
  await anna.getByRole('button', { name: 'More' }).click();
  await anna.getByRole('button', { name: 'Show to others again' }).click();
  await expect(
    anna.getByText('Hidden from others', { exact: true }),
  ).toHaveCount(0);
  await boris.reload();
  await expect(boris.getByRole('link', { name: /Solyanka/ })).toHaveCount(2);
  await other.close();
});

/** Another person's recipes with a photo and a step, as their author saved them; the ids in the same order. */
async function recipesOf(page: Page, names: string[]) {
  const ids: number[] = [];
  for (const name of names) {
    const photo = await page.request.post('/api/photos', {
      data: readFileSync(PHOTO),
      headers: { 'content-type': 'image/jpeg' },
    });
    const { photoId } = (await photo.json()) as { photoId: string };
    const saved = await page.request.post('/api/recipes', {
      data: {
        name,
        cookedG: null,
        servings: null,
        note: null,
        photoId,
        steps: [{ text: 'Simmer for an hour', photoId: null }],
        per100: { kcal: 50, proteinG: 2, fatG: 1, carbsG: 8 },
        servingG: 250,
        ingredients: [],
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    ids.push(((await saved.json()) as { id: number }).id);
  }
  return ids;
}

/** The photo of the recipe on screen has loaded; its address. */
async function heroPhoto(page: Page) {
  const hero = page.locator('.recipe__photo img');
  await expect
    .poll(() => hero.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  return (await hero.getAttribute('src'))!;
}

async function logServing(page: Page) {
  await page.getByRole('button', { name: 'Log a serving' }).click();
  await page.getByRole('button', { name: /^Log to / }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function saveCopy(page: Page) {
  await page.getByRole('button', { name: /^Save to my recipes/ }).click();
  await expect(
    page.getByRole('button', { name: /^You already have a copy/ }),
  ).toBeVisible();
}

/** The person's own recipes and diary entries, as the server has them. */
async function ownOf(page: Page) {
  const res = await page.request.get('/api/sync?since=0');
  expect(res.ok()).toBe(true);
  const { recipes, meals } = (await res.json()) as {
    recipes: { name: string; per100: { kcal: number } | null }[];
    meals: { items: { name: string; kcal: number }[] }[];
  };
  return {
    recipes: recipes.map((r) => [r.name, r.per100?.kcal]),
    entries: meals.flatMap((m) => m.items.map((i) => [i.name, i.kcal])),
  };
}

test('shared recipes from the first look to the closed access; a third person sees nothing (OCT-1279)', async ({
  page: anna,
  browser,
}) => {
  const others = [await browser.newContext(), await browser.newContext()];
  const [boris, vera] = [
    await others[0]!.newPage(),
    await others[1]!.newPage(),
  ];
  await connect(anna, boris);
  await register(vera);
  const [goulash] = await recipesOf(anna, ['Goulash', 'Pelmeni']);
  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: /^Boris/ }).click();
  const access = anna.getByRole('switch', { name: /Recipes$/ });
  await access.click();
  await anna.getByRole('button', { name: 'Open recipes' }).click();
  await expect(access).toBeChecked();

  // Boris looks at both, logs a serving and saves a copy of each, and cooks one.
  const theirs = (name: string) =>
    boris.getByRole('link', { name: new RegExp(`^${name}.*Author: Anna`) });
  const photos: string[] = [];
  for (const name of ['Goulash', 'Pelmeni']) {
    await boris.goto('/kitchen');
    await theirs(name).click();
    photos.push(await heroPhoto(boris));
    await logServing(boris);
    await saveCopy(boris);
  }
  const pelmeniUrl = boris.url();
  await boris.goto('/kitchen');
  await theirs('Goulash').click();
  const goulashUrl = boris.url();
  await boris.getByRole('link', { name: 'Cook', exact: true }).click();
  await boris.getByRole('button', { name: 'Done' }).click();
  await boris.getByRole('textbox', { name: 'Cooked weight' }).fill('1000');
  await boris.getByRole('button', { name: 'Save and close' }).click();
  await expect(boris.getByText(/^Goulash\s— kept$/)).toBeVisible();
  const his = await ownOf(boris);
  expect(his.recipes.sort()).toEqual([
    ['Goulash', 50],
    ['Pelmeni', 50],
  ]);
  expect(his.entries.sort()).toEqual([
    ['Goulash', 125],
    ['Pelmeni', 125],
  ]);
  const hisStays = async () => {
    const now = await ownOf(boris);
    expect(now.recipes.sort()).toEqual(his.recipes);
    expect(now.entries.sort()).toEqual(his.entries);
  };

  // Vera is linked to nobody: an empty kitchen, and every address is a missing one.
  const link = /\/people\/(\d+)\//.exec(photos[0]!)![1]!;
  await vera.goto('/kitchen');
  await expect(vera.getByRole('heading', { name: 'Kitchen' })).toBeVisible();
  await expect(vera.getByText(/Goulash|Pelmeni|Anna/)).toHaveCount(0);
  await vera.goto(new URL(goulashUrl).pathname);
  await expect(vera.getByText('Recipe unavailable')).toBeVisible();
  for (const url of [
    `/api/people/${link}/shared?recipes=0`,
    photos[0]!,
    photos[0]!.replace(/^\/api\/people\/\d+/, '/api'),
  ])
    expect((await vera.request.get(url)).status(), url).toBe(404);
  const copy = await vera.request.post(
    `/api/people/${link}/recipes/${goulash}/copy`,
    { data: { clientId: randomUUID() } },
  );
  expect(copy.status()).toBe(404);

  // Anna edits it: Boris sees the new recipe, his entry and copy stay as they were.
  await anna.goto(`/kitchen/${goulash}/edit`);
  await anna.getByRole('textbox', { name: 'Name' }).fill('Spicy goulash');
  await anna.getByRole('textbox', { name: /^Calories per 100/ }).fill('90');
  await anna.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    anna.getByRole('main').getByRole('heading', { name: 'Spicy goulash' }),
  ).toBeVisible();
  await boris.goto(goulashUrl);
  await expect(
    boris.getByRole('main').getByRole('heading', { name: 'Spicy goulash' }),
  ).toBeVisible();
  await hisStays();

  // Hides it, shows it again, deletes it.
  const menu = async (action: string) => {
    await anna.getByRole('button', { name: 'More' }).click();
    await anna.getByRole('button', { name: action }).click();
  };
  const badge = anna.getByText('Hidden from others', { exact: true });
  const gone = boris.getByText('Recipe unavailable');
  await menu('Hide from others');
  await expect(badge).toBeVisible();
  await boris.reload();
  await expect(gone).toBeVisible();
  await menu('Show to others again');
  await expect(badge).toHaveCount(0);
  await boris.goto('/kitchen');
  await theirs('Spicy goulash').click();
  await expect(
    boris.getByRole('main').getByRole('heading', { name: 'Spicy goulash' }),
  ).toBeVisible();
  await menu('Delete recipe');
  await anna
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(anna).toHaveURL(/\/kitchen$/);
  await boris.reload();
  await expect(gone).toBeVisible();
  await hisStays();

  // Closes the access: the other recipe leaves with its photo.
  await boris.goto(pelmeniUrl);
  await heroPhoto(boris);
  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: /^Boris/ }).click();
  await access.click();
  await anna.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(access).not.toBeChecked();
  await boris.reload();
  await expect(gone).toBeVisible();
  for (const url of photos)
    expect(
      await boris.evaluate(async (u) => (await fetch(u)).status, url),
    ).toBe(404);
  await boris.goto('/kitchen');
  await expect(boris.getByRole('link', { name: /^Goulash/ })).toHaveCount(1);
  await boris.getByRole('link', { name: /^Pelmeni/ }).click();
  expect(await heroPhoto(boris)).toMatch(/^\/api\/photos\//);
  await boris.goto('/');
  for (const name of ['Goulash', 'Pelmeni'])
    await expect(
      boris.getByRole('button', { name: new RegExp(`${name} 125`) }),
    ).toBeVisible();
  await hisStays();
  for (const context of others) await context.close();
});

test('a serving of another person’s recipe logged offline is saved once and outlives their account (OCT-1279)', async ({
  page: anna,
  browser,
}) => {
  // WebKit does not route requests of a page under a service worker.
  const other = await browser.newContext({ serviceWorkers: 'block' });
  const boris = await other.newPage();
  const emails = await connect(anna, boris);
  await recipesOf(anna, ['Ramen']);
  const { people } = (await (
    await anna.request.get('/api/sync?since=0')
  ).json()) as { people: { id: number }[] };
  const opened = await anna.request.patch(`/api/people/${people[0]!.id}`, {
    data: { shareRecipes: true },
  });
  expect(opened.ok()).toBe(true);

  await boris.goto('/kitchen');
  await boris.getByRole('link', { name: /Ramen.*Author: Anna/ }).click();
  await heroPhoto(boris);
  await saveCopy(boris);

  // The first answer is lost on the way back: the server has the entry, the app does not know.
  let online = false;
  const answers: number[] = [];
  await boris.route('**/api/meals', async (route) => {
    if (!online) return route.abort('internetdisconnected');
    const res = await route.fetch();
    answers.push(res.status());
    await (answers.length === 1
      ? route.abort('connectionreset')
      : route.fulfill({ response: res }));
  });
  // On a scrolled page WebKit moves the scroll by the height of the offline bar only at the next
  // press, and that click misses the button.
  await boris.evaluate(() => scrollTo(0, 0));
  await other.setOffline(true);
  await expect(boris.getByText(/^Offline/)).toBeVisible();
  await logServing(boris);
  expect((await ownOf(boris)).entries).toEqual([]);
  online = true;
  await other.setOffline(false);
  await expect.poll(() => answers[0]).toBe(201);
  // The next start sends it again, sooner than the retry timer. An attempt begun offline can take
  // the lost answer: then coming online has already sent it again.
  const entry = boris.getByText('Ramen', { exact: true });
  await boris.goto('/');
  await expect.poll(() => answers.slice(0, 2)).toEqual([201, 200]);
  await expect(entry).toHaveCount(1);
  await boris.reload();
  await expect(entry).toHaveCount(1);
  const his = {
    recipes: [['Ramen', 50]],
    entries: [['Ramen', 125]],
  };
  expect(await ownOf(boris)).toEqual(his);

  // The admin deletes Anna's account, found by her address: other tests have an Anna too.
  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN.email);
  await admin.goto('/settings/admin/users');
  const account = admin.getByRole('button', { name: emails.anna });
  await account.click();
  await expect(
    admin.getByRole('dialog', { name: 'Anna' }).getByText(emails.anna),
  ).toBeVisible();
  await admin.getByRole('button', { name: 'Delete user' }).click();
  await admin
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete user' })
    .click();
  await expect(account).toHaveCount(0);
  await boris.goto('/kitchen');
  await expect(boris.getByRole('link', { name: /Ramen/ })).toHaveCount(1);
  await expect(boris.getByText('Anna')).toHaveCount(0);
  await boris.getByRole('link', { name: /Ramen/ }).click();
  expect(await heroPhoto(boris)).toMatch(/^\/api\/photos\//);
  await boris.goto('/');
  await expect(entry).toHaveCount(1);
  expect(await ownOf(boris)).toEqual(his);
  await admin.context().close();
  await other.close();
});

/** What waits for the person's answer, as the server has it. */
async function offersOf(page: Page) {
  const res = await page.request.get('/api/sync?since=0');
  expect(res.ok()).toBe(true);
  const { offers } = (await res.json()) as {
    offers: { photo: { id: string } | null }[];
  };
  return offers;
}

/** The answer to the photo's address, as a preview of an offer and whole. */
const photoStatus = (page: Page, id: string) =>
  Promise.all(
    ['?size=preview&offer=1', '?size=full'].map(async (size) =>
      (await page.request.get(`/api/photos/${id}${size}`)).status(),
    ),
  );

test('from the code to the diary: a part with a photo is accepted and outlives the meal it came from (OCT-1264)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await register(anna);
  await register(boris);

  const title = 'Share food with people you know';
  await anna.goto('/settings/people');
  // The first sync redraws the screen, and an earlier click would hit a button that is gone.
  await expect(anna.getByRole('heading', { name: title })).toBeVisible();
  await anna.getByRole('button', { name: 'Add a person' }).click();
  await anna.getByRole('button', { name: /^Invite/ }).click();
  await anna.getByRole('textbox', { name: 'Name' }).fill('Anna');
  await anna.getByRole('button', { name: 'Continue' }).click();
  const code = await anna.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).innerText();

  await boris.goto('/settings/people');
  await expect(boris.getByRole('heading', { name: title })).toBeVisible();
  await boris.getByRole('button', { name: 'Add a person' }).click();
  await boris.getByRole('textbox', { name: 'Invitation code' }).fill(code);
  await boris.getByRole('button', { name: 'Continue' }).click();
  await boris.getByRole('textbox', { name: 'Name' }).fill('Boris');
  await boris.getByRole('button', { name: 'Continue' }).click();
  await boris.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(boris.getByRole('button', { name: /^Anna/ })).toBeVisible();

  await anna.goto('/');
  await addMeal(anna, 'Shared pie', true, PHOTO);
  await anna.getByText('Shared pie').click();
  await anna.getByRole('button', { name: 'Split', exact: true }).click();
  await anna.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(anna.getByText('Sent · Boris')).toBeVisible();

  await boris.goto('/');
  const card = boris.getByRole('region', { name: 'Offer: Anna' });
  await expect(card.getByText(/125\sg/)).toBeVisible();
  await expect(card.locator('.split-offer__photo img')).toBeVisible();
  await card.getByRole('button', { name: 'Accept' }).click();
  await expect(boris.getByText(/^Logged: /)).toBeVisible();

  await anna.reload();
  await expect(anna.getByText('Accepted', { exact: true })).toBeVisible();
  await anna.getByRole('button', { name: 'Delete entry' }).click();
  await expect
    .poll(() => serverMeals(anna), { timeout: 20_000 })
    .toHaveLength(0);

  const [meal, ...rest] = await serverMeals(boris);
  expect(rest).toHaveLength(0);
  expect(meal!.items).toMatchObject([{ name: 'Shared pie', grams: 125 }]);
  const full = await boris.request.get(
    `/api/photos/${meal!.photo!.id}?size=full`,
  );
  expect(full.status()).toBe(200);
  await boris.reload();
  await expect(
    boris.getByRole('button', { name: /Shared pie.*From: Anna/ }),
  ).toBeVisible();
  await boris.getByText('Shared pie').click();
  await expect(
    boris
      .getByRole('listitem')
      .filter({ hasText: 'Shared part of a meal with you' }),
  ).toContainText('Anna');
  await expect(
    boris.getByRole('textbox', { name: 'Weight of Shared pie' }),
  ).toHaveValue('125');
  await other.close();
});

test('the photo goes with a declined and a withdrawn offer, and is not sent when switched off (OCT-1264)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  await anna.goto('/');
  await addMeal(anna, 'Shared pie', true, PHOTO);
  const weight = anna.getByRole('textbox', { name: 'Weight of Shared pie' });
  const openMeal = () => anna.getByText('Shared pie').click();
  const send = async (photo = true) => {
    await anna.getByRole('button', { name: 'Split', exact: true }).click();
    const withPhoto = anna.getByRole('switch', { name: 'Include photo' });
    await expect(withPhoto).toBeChecked();
    if (!photo) {
      await withPhoto.click();
      await expect(withPhoto).not.toBeChecked();
    }
    await anna.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(weight).toHaveValue('125');
  };
  /** The address of the photo Boris was offered; it works while the offer waits. */
  const offered = async () => {
    const offers = await offersOf(boris);
    expect(offers).toHaveLength(1);
    const { id } = offers[0]!.photo!;
    expect(await photoStatus(boris, id)).toEqual([200, 200]);
    return id;
  };
  const card = boris.getByRole('region', { name: 'Offer: Anna' });
  const photo = card.locator('.split-offer__photo img');

  await openMeal();
  await send();
  const declined = await offered();
  await boris.goto('/');
  await expect(photo).toBeVisible();
  await card.getByRole('button', { name: 'Decline' }).click();
  await boris
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Decline' })
    .click();
  await expect(card).toHaveCount(0);
  expect(await photoStatus(boris, declined)).toEqual([404, 404]);

  await anna.goto('/');
  const news = anna.getByRole('region', { name: 'Boris · offer declined' });
  await news.getByRole('button', { name: 'Take back what I gave' }).click();
  await expect(news).toHaveCount(0);
  await openMeal();
  await expect(weight).toHaveValue('250');

  await send();
  const withdrawn = await offered();
  await anna.getByRole('button', { name: 'Withdraw: Boris' }).click();
  await anna.getByRole('button', { name: 'Take back what I gave' }).click();
  await expect(weight).toHaveValue('250');
  expect(await photoStatus(boris, withdrawn)).toEqual([404, 404]);

  await send(false);
  expect(await offersOf(boris)).toMatchObject([{ photo: null }]);
  await boris.reload();
  await expect(card.getByText('Shared pie')).toBeVisible();
  await expect(photo).toHaveCount(0);
  await other.close();
});

test('a shared fridge is run by two: added, edited, removed and undone there, gone when closed (OCT-1361)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const item = (name: string) => ({
    items: [{ name, qty: 500, unit: 'g', source: 'manual' }],
  });
  expect(
    (await anna.request.post('/api/fridge/items', { data: item('Milk') })).ok(),
  ).toBe(true);
  const synced = (await (
    await anna.request.get('/api/sync?since=0')
  ).json()) as { people: { id: number }[] };
  const share = async (shareFridge: boolean) => {
    const res = await anna.request.patch(
      `/api/people/${synced.people[0]!.id}`,
      {
        data: { shareFridge },
      },
    );
    expect(res.ok()).toBe(true);
  };
  await share(true);

  const row = (page: Page, name: string) =>
    page.getByRole('button', { name: new RegExp(`^${name}, `) });
  const openFridge = async (page: Page) => {
    await page.goto('/kitchen');
    await page.getByRole('radio', { name: 'Fridge', exact: true }).click();
  };
  // The own one is empty and there is one other: it opens by itself.
  await openFridge(boris);
  await expect(boris.getByRole('radio', { name: 'Anna' })).toBeChecked();
  await expect(row(boris, 'Milk')).toHaveAccessibleName(/Added by: Anna$/);

  await boris.getByRole('button', { name: 'Add an item' }).first().click();
  await boris.getByRole('button', { name: /^(Enter|Fill in) / }).click();
  await boris.getByLabel('Name').fill('Rice');
  await boris.getByLabel('How much you have').fill('900');
  await boris.getByRole('button', { name: 'Save' }).click();
  await expect(row(boris, 'Rice')).toBeVisible();

  await row(boris, 'Milk').click();
  await boris.getByLabel('How much you have').fill('400');
  await boris.getByRole('button', { name: 'Save' }).click();
  await expect(row(boris, 'Milk')).toHaveAccessibleName(/400\sg/);

  await row(boris, 'Milk').click();
  await boris.getByRole('button', { name: 'Delete item' }).click();
  await expect(boris.getByText('Removed: Milk')).toBeVisible();
  await expect(row(boris, 'Milk')).toHaveCount(0);
  await boris.getByRole('button', { name: 'Undo' }).click();
  await expect(row(boris, 'Milk')).toHaveAccessibleName(/400\sg/);

  // The owner sees the same list, who added what and who else runs it.
  await openFridge(anna);
  await expect(row(anna, 'Milk')).toHaveAccessibleName(/400\sg$/);
  await expect(row(anna, 'Rice')).toHaveAccessibleName(/Added by: Boris$/);
  await expect(
    anna.getByRole('link', { name: /together.*Boris/ }),
  ).toBeVisible();

  // Nothing went into the own one; the choice is remembered.
  await boris.getByRole('radio', { name: 'Mine' }).click();
  await expect(boris.getByText('Your fridge is empty')).toBeVisible();
  await boris.getByRole('radio', { name: 'Anna' }).click();
  await expect(row(boris, 'Milk')).toBeVisible();
  await openFridge(boris);
  await expect(boris.getByRole('radio', { name: 'Anna' })).toBeChecked();

  // Offline: read only, with the reason.
  await other.setOffline(true);
  await expect(boris.getByText(/fridge as of/)).toBeVisible();
  await expect(row(boris, 'Milk')).toHaveAttribute('aria-disabled', 'true');
  await other.setOffline(false);
  await expect(row(boris, 'Milk')).not.toHaveAttribute('aria-disabled');

  // Closed: «Mine» with a copy of what he added, no choice any more.
  await share(false);
  await openFridge(boris);
  await expect(row(boris, 'Rice')).toBeVisible();
  await expect(row(boris, 'Milk')).toHaveCount(0);
  await expect(boris.getByRole('radio', { name: 'Anna' })).toHaveCount(0);
  await other.close();
});

test('cooking from another person’s fridge: a change on the way, who cooked, undo by the cook only (OCT-1369)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const macros = { kcal: 100, proteinG: 1, fatG: 1, carbsG: 1 };
  const post = async (page: Page, path: string, data: object) => {
    const res = await page.request.post(path, { data });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()) as unknown;
  };
  const [rice, milk] = (await post(anna, '/api/fridge/items', {
    items: ['Rice', 'Milk'].map((name) => ({
      name,
      qty: 900,
      unit: 'g',
      source: 'manual',
    })),
  })) as { id: number }[];
  await post(boris, '/api/recipes', {
    name: 'Porridge',
    cookedG: 500,
    servings: 2,
    note: null,
    photoId: null,
    steps: [],
    per100: null,
    servingG: null,
    ingredients: ['Rice', 'Milk'].map((name) => ({
      name,
      grams: 300,
      ...macros,
      source: 'manual',
    })),
  });
  const sync = async () =>
    (await (await anna.request.get('/api/sync?since=0')).json()) as {
      people: { id: number }[];
      fridgeItems: { id: number; qty: number; deletedAt: string | null }[];
    };
  const shared = await anna.request.patch(
    `/api/people/${(await sync()).people[0]!.id}`,
    { data: { shareFridge: true } },
  );
  expect(shared.ok()).toBe(true);
  const riceLeft = async () =>
    (await sync()).fridgeItems.find((i) => i.id === rice!.id)!.qty;

  // His own fridge is empty: hers is taken by itself, and the step says whose it is.
  await boris.goto('/kitchen');
  await boris.getByRole('link', { name: /Porridge/ }).click();
  const openStep = async () => {
    await boris.getByRole('button', { name: 'Cooked', exact: true }).click();
    await boris.getByRole('button', { name: /Use up ingredients/ }).click();
    await expect(
      boris.getByRole('button', { name: /^Fridge\s*Anna/ }),
    ).toBeVisible();
  };
  await openStep();
  // Her list must be here before it changes.
  await expect(
    boris.getByRole('button', { name: 'Use up 2 items' }),
  ).toBeVisible();
  const removed = await anna.request.delete(`/api/fridge/items/${milk!.id}`, {
    data: {},
  });
  expect(removed.ok()).toBe(true);
  await boris.getByRole('button', { name: 'Use up 2 items' }).click();
  await expect(boris.getByText(/^The fridge has changed/)).toBeVisible();
  await expect(
    boris.getByText('Already removed from the fridge'),
  ).toBeVisible();
  expect(await riceLeft()).toBe(900);
  await boris.getByRole('button', { name: 'Use up 1 item' }).click();
  await expect(boris.getByText('Fridge amounts went down')).toBeVisible();
  expect(await riceLeft()).toBe(600);

  await boris.getByRole('button', { name: 'Close', exact: true }).click();
  await openStep();
  await expect(boris.getByText(/already used up: you, today at/)).toBeVisible();

  const history = async (page: Page) => {
    await page.goto('/kitchen');
    await page.getByRole('radio', { name: 'Fridge', exact: true }).click();
    await page.getByRole('button', { name: 'Cooking, last 7 days' }).click();
    const sheet = page.getByRole('dialog', { name: 'Cooking, last 7 days' });
    await expect(sheet.getByText(/^Rice\s300\sg$/)).toBeVisible();
    return sheet;
  };
  const hers = await history(anna);
  await expect(hers.getByText('Boris')).toBeVisible();
  await expect(
    hers.getByRole('listitem').filter({ hasText: /^Cooking/ }),
  ).toHaveCount(1);
  await expect(hers.getByText('Porridge')).toHaveCount(0);
  await expect(hers.getByRole('button', { name: 'Undo' })).toHaveCount(0);

  const his = await history(boris);
  await expect(his.getByText('Fridge: Anna')).toBeVisible();
  await expect(his.getByText('Porridge')).toBeVisible();
  await his.getByRole('button', { name: 'Undo' }).click();
  await expect(his.getByText('Undone')).toBeVisible();
  expect(await riceLeft()).toBe(900);
  await other.close();
});

test('two fridges become one: moved, undone, and the same item edited by both at once (OCT-1370)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const add = async (page: Page, name: string) => {
    const res = await page.request.post('/api/fridge/items', {
      data: { items: [{ name, qty: 900, unit: 'g', source: 'manual' }] },
    });
    expect(res.ok()).toBe(true);
  };
  await add(anna, 'Milk');
  await add(boris, 'Rice');
  await add(boris, 'Oats');
  const recipe = await boris.request.post('/api/recipes', {
    data: {
      name: 'Borscht',
      cookedG: 800,
      servings: 2,
      note: null,
      photoId: null,
      steps: [],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Beetroot',
          grams: 300,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    },
  });
  expect(recipe.ok(), await recipe.text()).toBe(true);
  const dish = await boris.request.post('/api/ready-dishes', {
    data: {
      recipeId: ((await recipe.json()) as { id: number }).id,
      cookedG: 800,
    },
  });
  expect(dish.ok(), await dish.text()).toBe(true);
  type Fridge = {
    people: { id: number }[];
    fridgeItems: {
      id: number;
      name: string;
      qty: number;
      deletedAt?: string;
    }[];
    readyDishes: { name: string; discardedAt: string | null }[];
  };
  const sync = async (page: Page) =>
    (await (await page.request.get('/api/sync?since=0')).json()) as Fridge;
  const has = async (page: Page) => {
    const { fridgeItems, readyDishes } = await sync(page);
    return [
      ...fridgeItems.filter((i) => !i.deletedAt),
      ...readyDishes.filter((d) => !d.discardedAt),
    ]
      .map((i) => i.name)
      .sort();
  };
  for (const page of [anna, boris]) {
    const shared = await page.request.patch(
      `/api/people/${(await sync(page)).people[0]!.id}`,
      { data: { shareFridge: true } },
    );
    expect(shared.ok()).toBe(true);
  }
  const row = (page: Page, name: string) =>
    page.getByRole('button', { name: new RegExp(`^${name},`) });

  await boris.goto('/kitchen');
  await boris.getByRole('radio', { name: 'Fridge', exact: true }).click();
  await expect(boris.getByText(/^You’ve shared your fridges/)).toBeVisible();
  await boris.getByRole('button', { name: 'Got it' }).click();
  await expect(boris.getByText(/^You’ve shared your fridges/)).toHaveCount(0);

  await boris.getByRole('radio', { name: 'Anna' }).click();
  const moveRow = boris.getByRole('button', { name: /^Move mine here/ });
  await expect(moveRow).toContainText('2 items, 1 cooked dish');
  const move = async () => {
    await moveRow.click();
    await boris.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(
      boris.getByText('Moved: 2 items, 1 cooked dish'),
    ).toBeVisible();
    await expect(row(boris, 'Rice')).toBeVisible();
    await expect(moveRow).toHaveCount(0);
    await expect(boris.getByRole('radio', { name: 'Anna' })).toBeFocused();
  };
  await move();
  expect(await has(anna)).toEqual(['Borscht', 'Milk', 'Oats', 'Rice']);
  expect(await has(boris)).toEqual([]);

  await boris.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    boris.getByText('Back in your fridge: 2 items, 1 cooked dish'),
  ).toBeVisible();
  await expect(moveRow).toBeVisible();
  await expect(boris.getByRole('radio', { name: 'Anna' })).toBeFocused();
  expect(await has(anna)).toEqual(['Milk']);
  expect(await has(boris)).toEqual(['Borscht', 'Oats', 'Rice']);
  await move();

  // He has the milk open while she changes it.
  await row(boris, 'Milk').click();
  const left = boris.getByLabel('How much you have');
  await left.fill('700');
  await anna.goto('/kitchen');
  await anna.getByRole('radio', { name: 'Fridge', exact: true }).click();
  await row(anna, 'Milk').click();
  await anna.getByLabel('How much you have').fill('500');
  await anna.getByRole('button', { name: 'Save' }).click();
  await expect(row(anna, 'Milk')).toContainText(/500\sg/);
  await boris.getByRole('button', { name: 'Save' }).click();
  await expect(boris.getByText('The amount has changed')).toBeVisible();
  await expect(
    boris.getByRole('radio', { name: /^In the fridge now\s+500\sg$/ }),
  ).toBeChecked();
  await boris.getByRole('button', { name: 'Back to editing' }).click();
  await expect(left).toHaveValue('700');
  await boris.getByRole('button', { name: 'Save' }).click();
  await expect(row(boris, 'Milk')).toContainText(/700\sg/);
  const milk = (await sync(anna)).fridgeItems.find((i) => i.name === 'Milk');
  expect(milk!.qty).toBe(700);
  await other.close();
});

test('one pot for two: servings, an edit, a deletion, throwing out and undo change what is left for both (OCT-1372)', async ({
  page: anna,
  browser,
}) => {
  const other = await browser.newContext();
  const boris = await other.newPage();
  await connect(anna, boris);
  const recipe = await anna.request.post('/api/recipes', {
    data: {
      name: 'Borscht',
      cookedG: 1200,
      servings: 4,
      note: null,
      photoId: null,
      steps: [],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Beetroot',
          grams: 600,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    },
  });
  expect(recipe.ok(), await recipe.text()).toBe(true);
  const { people } = (await (
    await anna.request.get('/api/sync?since=0')
  ).json()) as { people: { id: number }[] };
  const access = await anna.request.patch(`/api/people/${people[0]!.id}`, {
    data: { shareFridge: true },
  });
  expect(access.ok()).toBe(true);

  // She keeps the leftovers in her own fridge, which he uses too.
  await anna.goto('/kitchen');
  await anna.getByRole('link', { name: /Borscht/ }).click();
  await anna.getByRole('button', { name: 'Cooked', exact: true }).click();
  await expect(
    anna.getByText('Everyone in this fridge will see the dish and leftovers'),
  ).toBeVisible();
  await anna.getByRole('button', { name: 'Save and close' }).click();
  await expect(anna.getByText(/^Borscht\s— kept$/)).toBeVisible();

  const row = (page: Page) => page.getByRole('button', { name: /^Borscht, / });
  /** What is left on Today of both, read from the server anew. */
  const left = async (grams: string) => {
    for (const page of [anna, boris]) {
      await page.goto('/');
      await expect(row(page)).toContainText(new RegExp(`${grams}\\sg`));
    }
  };
  /** Runs `act` and waits until the server has the change of the diary. */
  const sent = async (
    page: Page,
    method: string,
    act: () => Promise<unknown>,
  ) => {
    const done = page.waitForResponse(
      (r) => r.url().includes('/api/meals') && r.request().method() === method,
    );
    await act();
    expect((await done).ok()).toBe(true);
  };
  const log = async (page: Page, grams: string) => {
    await row(page).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('textbox', { name: /Borscht/ }).fill(grams);
    await sent(page, 'POST', () =>
      sheet.getByRole('button', { name: /^Log to / }).click(),
    );
  };
  await left('1,200');
  await expect(
    boris.getByRole('heading', { name: /^Cooked at home\s·\sAnna$/ }),
  ).toBeVisible();
  await expect(row(boris)).toHaveAccessibleName(/Cooked by: Anna/);
  await log(boris, '300');
  await log(anna, '400');
  await left('500');

  // He corrects his serving, then deletes it.
  const meal = boris
    .getByRole('link', { name: /Borscht/ })
    .or(boris.locator('.meal-row').filter({ hasText: 'Borscht' }));
  await meal.first().click();
  await boris.getByRole('textbox', { name: 'Weight of Borscht' }).fill('200');
  await sent(boris, 'PATCH', () =>
    boris.getByRole('button', { name: 'Save', exact: true }).click(),
  );
  await left('600');
  await meal.first().click();
  await boris.getByRole('button', { name: 'Delete entry' }).click();
  await boris.getByRole('button', { name: 'Undo' }).click();
  await left('600');
  await meal.first().click();
  await sent(boris, 'DELETE', () =>
    boris.getByRole('button', { name: 'Delete entry' }).click(),
  );
  await left('800');

  // He throws it out: gone for both, and back for both.
  await boris.getByRole('button', { name: 'Actions: Borscht' }).click();
  await boris.getByRole('button', { name: /^Throw out leftovers/ }).click();
  await expect(boris.getByText('Borscht removed from cooked')).toBeVisible();
  await anna.goto('/');
  await expect(anna.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(row(anna)).toHaveCount(0);
  await boris.getByRole('button', { name: 'Undo' }).click();
  await expect(row(boris)).toBeVisible();
  await left('800');
  await other.close();
});
