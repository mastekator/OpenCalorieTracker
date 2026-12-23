import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { addMeal, serverMeals, shellCached, signIn } from './app';

async function open(page: Page, meal: string) {
  await page.getByText(meal).click();
  await expect(
    page.getByRole('textbox', { name: `Weight of ${meal}` }),
  ).toBeVisible();
}

async function remove(page: Page, meal: string) {
  await open(page, meal);
  await page.getByRole('button', { name: 'Delete entry' }).click();
  // The delete is queued once the undo toast is gone.
  await expect(page.getByText(/ deleted$/)).toBeVisible();
  await expect(page.getByText(/ deleted$/)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText(meal)).toHaveCount(0);
}

test('meals added, edited and deleted offline reach the server once', async ({
  page,
  context,
  browserName,
}) => {
  const kept = `Queue Kept ${browserName}`;
  const sent = `Queue Sent ${browserName}`;
  const gone = `Queue Gone ${browserName}`;
  await signIn(page);
  await addMeal(page, sent);
  await shellCached(page);

  await context.setOffline(true);
  await addMeal(page, kept, false);
  await open(page, kept);
  await page.getByRole('textbox', { name: `Weight of ${kept}` }).fill('400');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await remove(page, sent);
  await addMeal(page, gone, false);
  await remove(page, gone);

  await context.setOffline(false);
  // Other specs log meals for the same user today.
  const names = async () =>
    (await serverMeals(page))
      .flatMap((m) => m.items)
      .filter((i) => [kept, sent, gone].includes(i.name))
      .map((i) => `${i.name} ${i.grams}`);
  await expect.poll(names, { timeout: 15_000 }).toEqual([`${kept} 400`]);

  // A resend after the sync (a reload flushes the outbox again) adds nothing.
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.getByText(kept)).toBeVisible();
  }
  expect(await names()).toEqual([`${kept} 400`]);
});

test('a meal split offline and undone reaches the server as it was, then as the share', async ({
  page,
  context,
}) => {
  const name = `Split ${randomUUID().slice(0, 8)}`;
  await signIn(page);
  await addMeal(page, name);
  await shellCached(page);

  await context.setOffline(true);
  await open(page, name);
  const weight = page.getByRole('textbox', { name: `Weight of ${name}` });
  const split = async () => {
    await page.getByRole('button', { name: 'Split', exact: true }).click();
    await page.getByRole('button', { name: 'Keep my share' }).click();
    await expect(weight).toHaveValue('125');
  };
  await split();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(weight).toHaveValue('250');

  const onServer = async () =>
    (await serverMeals(page))
      .flatMap((m) => m.items)
      .filter((i) => i.name === name)
      .map((i) => i.grams);
  await context.setOffline(false);
  await expect.poll(onServer, { timeout: 15_000 }).toEqual([250]);
  await context.setOffline(true);
  await split();
  await context.setOffline(false);
  await expect.poll(onServer, { timeout: 15_000 }).toEqual([125]);
});
