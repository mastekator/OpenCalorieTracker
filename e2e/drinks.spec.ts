import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { saveToday, signIn, unique } from './app';

const AI_READY = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Demo',
  baseUrlHost: null,
  refineLimit: null,
};

// The service worker would answer /api/ai/status itself, past page.route.
test.use({ serviceWorkers: 'block' });

test('recognise → save to my drinks → the tile in the drinks row (OCT-660)', async ({
  page,
}) => {
  const name = unique('Coconut latte');
  await signIn(page);
  const on = await page.request.patch('/api/account/settings', {
    data: { waterEnabled: true },
  });
  expect(on.ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Water' })).toBeVisible();

  // What the mocked AI "recognizes"; no provider is called.
  await page.route('**/api/ai/status', (r) => r.fulfill({ json: AI_READY }));
  await page.route('**/api/photos/*/recognize', (r) =>
    r.fulfill({
      json: {
        dishes: [
          {
            name: 'Crepes with salmon',
            grams: 320,
            kcal: 640,
            proteinG: 30,
            fatG: 28,
            carbsG: 62,
            confidence: 0.86,
          },
          {
            name,
            grams: 350,
            unit: 'ml',
            kcal: 210,
            proteinG: 4,
            fatG: 11,
            carbsG: 15,
            confidence: 0.8,
            drink: true,
          },
        ],
      },
    }),
  );
  await page
    .getByTestId('capture-pick')
    .setInputFiles(resolve('apps/server/test-photos/crepes-salad.jpg'));

  await page
    .getByRole('button', { name: `Save to my drinks: ${name}` })
    .click();
  const sheet = page.getByRole('dialog', { name: 'To my drinks' });
  await expect(sheet.getByLabel('Name')).toHaveValue(name);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/api/drinks') && r.request().method() === 'POST',
  );
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  const drink = (await (await saved).json()) as { photoId: string | null };
  // Its own copy of the shot (ADR-0008).
  expect(drink.photoId).toEqual(expect.any(String));
  await expect(page.getByText('In my drinks')).toBeVisible();

  await saveToday(page);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  const tile = page.getByRole('button', { name: new RegExp(`^${name}, add`) });
  await expect(tile).toBeVisible();
  await expect(tile.locator('img')).toHaveAttribute(
    'src',
    `/api/photos/${drink.photoId}`,
  );
});

/** Today's drink entries as the server has them, by their unique names. */
const serverDrinks = async (page: Page, names: string[]) => {
  const res = await page.request.get('/api/sync?since=0');
  expect(res.ok()).toBe(true);
  const { drinkEntries } = (await res.json()) as {
    drinkEntries: {
      name: string | null;
      deleted: boolean;
      photo: { id: string } | null;
    }[];
  };
  return drinkEntries.filter((e) => !e.deleted && names.includes(e.name ?? ''));
};

const answer = (names: string[]) => ({
  dishes: names.map((name) => ({
    name,
    grams: 200,
    unit: 'ml',
    kcal: 90,
    proteinG: 4,
    fatG: 4,
    carbsG: 8,
    confidence: 0.9,
    drink: true,
  })),
});

for (const offline of [false, true])
  test(`two coffees of one shot: seen, opened and deleted (${offline ? 'offline' : 'online'}, OCT-1409)`, async ({
    page,
  }) => {
    const names = [unique('Latte'), unique('Mocha')] as const;
    const shot = resolve('apps/server/test-photos/coffee-milk.jpg');
    await signIn(page);
    const on = await page.request.patch('/api/account/settings', {
      data: { waterEnabled: true },
    });
    expect(on.ok()).toBe(true);
    await page.route('**/api/ai/status', (r) => r.fulfill({ json: AI_READY }));
    await page.route('**/api/photos/*/recognize', (r) =>
      r.fulfill({ json: answer([...names]) }),
    );
    await page.route('**/api/ai/refine', (r) =>
      r.fulfill({ json: { ...answer([...names]), left: null } }),
    );
    await page.reload();
    await expect(page.getByRole('region', { name: 'Water' })).toBeVisible();

    if (offline) {
      // Described first, so the shot is added with no network and waits on the device.
      await page.getByRole('button', { name: 'Enter manually' }).click();
      await page.keyboard.press('Escape');
      const said = page.getByRole('textbox', { name: 'What should I fix?' });
      await said.fill('two coffees');
      await page.getByRole('button', { name: 'Refine', exact: true }).click();
      await expect(page.getByText(names[1])).toBeVisible();
      await page.context().setOffline(true);
      await page.getByTestId('edit-photo').setInputFiles(shot);
      await expect(page.locator('.meal-edit__thumb img')).toBeVisible();
    } else {
      await page.getByTestId('capture-pick').setInputFiles(shot);
      await expect(page.getByText(names[1])).toBeVisible();
    }
    await saveToday(page);
    await expect(
      page.getByRole('heading', { name: 'Today', exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: /^Drinks/ }).click();
    const row = (name: string) =>
      page.getByRole('button', { name: new RegExp(`^Edit: ${name},`) });
    /** The picture is there and drawn, not a broken one. */
    const drawn = (img: ReturnType<Page['locator']>) =>
      expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
    for (const name of names) await drawn(row(name).locator('img'));

    await row(names[0]).click();
    const sheet = page.getByRole('dialog', { name: 'Drink', exact: true });
    const photo = sheet.getByRole('button', {
      name: `Open photo full screen: ${names[0]}`,
    });
    await photo.click();
    const viewer = page.getByRole('dialog', {
      name: `Drink photo: ${names[0]}`,
    });
    await drawn(viewer.locator('.viewer__full'));
    await expect(viewer.getByRole('note')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    await expect(photo).toBeFocused();

    if (offline) {
      await page.context().setOffline(false);
      await expect
        .poll(async () => (await serverDrinks(page, [...names])).length, {
          timeout: 15_000,
        })
        .toBe(2);
      // Sent with the sheet open: the picture stays.
      await drawn(photo.locator('img'));
    }
    const sent = async () => await serverDrinks(page, [...names]);
    await expect.poll(async () => (await sent()).length).toBe(2);
    const [a, b] = await sent();
    const id = a!.photo!.id;
    expect(b!.photo!.id).toBe(id);
    const status = async () =>
      (await page.request.get(`/api/photos/${id}`)).status();

    // The delete goes once «Undo» is over, 5 s.
    const drop = async (left: number) => {
      await sheet.getByRole('button', { name: 'Delete entry' }).click();
      await expect
        .poll(async () => (await sent()).length, { timeout: 15_000 })
        .toBe(left);
    };
    await drop(1);
    expect(await status()).toBe(200);
    await drawn(row(names[1]).locator('img'));
    await row(names[1]).click();
    await drop(0);
    await expect.poll(status).toBe(404);
  });
