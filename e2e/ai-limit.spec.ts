import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { register, saveToday, serverMeals, signIn, unique } from './app';
import { startProvider } from './fake-provider';

// The AI limit is used up, with the real server and a fake provider (OCT-1303): no /api answer is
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
