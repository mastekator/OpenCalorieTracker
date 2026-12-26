import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NO_DIET, type Diet, type MeResponse, type Person } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { emitChange } from '../../data/changes';
import { openUserDb, type Db } from '../../data/db';
import { storePerson } from '../../data/people';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CHEESECAKE, FRIDGE, PILAF, SALAD, SHAKE } from './fixtures';
import { KitchenScreen } from './KitchenScreen';
import { OtherRecipeScreen } from './RecipeScreen';

const USER = 44;
const person = (id: number, name: string): Person => ({
  id,
  name,
  shares: { dishes: true },
  sharesWithMe: { dishes: true, recipes: true },
  lastSharedAt: null,
});
const ZOE = person(1, 'Zoe');
const ANNA = person(2, 'Anna');
let db: Db;
let urls: string[];
beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  history.replaceState(null, '', '/kitchen');
  urls = [];
  // Offline: everything here works from the local copy.
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    throw new TypeError('offline');
  });
  db = await openUserDb(USER);
  await db.put('kv', 1, 'fullSyncAt');
  await db.put('kv', 1, 'rev');
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(USER);
  history.replaceState(null, '', '/');
});

const share = async (of: Person, ...recipes: (typeof PILAF)[]) => {
  const people = ((await db.get('kv', 'people')) ?? []) as Person[];
  await db.put('kv', [...people, of], 'people');
  const cursors = (await db.get('kv', 'sharedCursors')) as object | undefined;
  await db.put('kv', { ...cursors, [of.id]: 5 }, 'sharedCursors');
  for (const r of recipes)
    await db.put('sharedRecipes', { ...r, personId: of.id });
};
const ME = { id: USER, email: 'a@example.com' } as MeResponse;
const show = async (ui: React.ReactNode) => {
  render(
    <I18nProvider>
      <ToastProvider>
        <SessionContext value={{ user: ME } as never}>
          <DataProvider user={ME}>{ui}</DataProvider>
        </SessionContext>
      </ToastProvider>
    </I18nProvider>,
  );
  await act(() => loadDict('en'));
};
const names = () =>
  [...document.querySelectorAll('.recipe-row__name')].map((e) => e.textContent);
const chips = () =>
  screen
    .queryAllByRole('radio')
    .map((r) => r.textContent?.replaceAll('\u00a0', ' '))
    .filter((n) => n !== 'Recipes' && n !== 'Fridge');
const pick = (name: RegExp) =>
  fireEvent.click(screen.getByRole('radio', { name }));

it('nobody shares: no filter and no authors', async () => {
  await db.put('recipes', PILAF);
  await db.put('kv', [ANNA], 'people');
  await show(<KitchenScreen />);
  await screen.findByText(PILAF.name);
  expect(chips()).toEqual([]);
  expect(screen.queryByText(/^Author/)).toBeNull();
});

it('own first, then by author and name; one chip per person; a person gone returns to «All»', async () => {
  await db.put('recipes', PILAF);
  await share(ZOE, { ...PILAF, id: 11 });
  await share(ANNA, { ...SALAD, id: 21 }, { ...CHEESECAKE, id: 22 });
  await show(<KitchenScreen />);
  await waitFor(() => expect(names()).toHaveLength(4));
  const theirs = [CHEESECAKE.name, SALAD.name].sort((a, b) =>
    a.localeCompare(b),
  );
  expect(names()).toEqual([PILAF.name, ...theirs, PILAF.name]);
  expect(chips()).toEqual(['All · 4', 'Mine · 1', 'Anna · 2', 'Zoe · 1']);
  // The same name twice: told apart by the author, read out as well.
  const same = screen.getAllByRole('link', { name: new RegExp(PILAF.name) });
  expect(same.map((a) => a.getAttribute('href'))).toEqual([
    '/kitchen/1',
    '/kitchen/people/1/11',
  ]);
  expect(within(same[0]!).queryByText(/^Author/)).toBeNull();
  within(same[1]!).getByText('Author: Zoe');

  pick(/^Mine/);
  expect(names()).toEqual([PILAF.name]);
  pick(/^Anna/);
  expect(names()).toEqual(theirs);
  await act(() => storePerson(db, ANNA.id, null));
  await waitFor(() => expect(names()).toEqual([PILAF.name, PILAF.name]));
  expect(chips()).toEqual(['All · 2', 'Mine · 1', 'Zoe · 1']);
  expect(
    screen.getByRole('radio', { name: /^All/ }).getAttribute('aria-checked'),
  ).toBe('true');
});

it('«Can cook» counts the recipes of others (AC-B.7)', async () => {
  const rice = { ...PILAF, ingredients: [PILAF.ingredients[0]!] };
  await db.put('fridgeItems', {
    ...FRIDGE[0]!,
    name: rice.ingredients[0]!.name,
    qty: 5000,
    unit: 'g',
  });
  await share(ANNA, { ...rice, id: 21 });
  await show(<KitchenScreen />);
  await waitFor(() =>
    expect(chips()).toEqual([
      'All · 1',
      'Can cook · 1',
      'Mine · 0',
      'Anna · 1',
    ]),
  );
  pick(/^Can cook/);
  await screen.findByText('Everything’s at home');
  expect(names()).toEqual([PILAF.name]);
  // The own list is empty: the ways to add a recipe are there.
  pick(/^Mine/);
  await screen.findByRole('button', { name: 'New recipe' });
});

const open = (id: number, of = ANNA) =>
  show(<OtherRecipeScreen person={String(of.id)} id={String(id)} />);
const log = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Log a serving' }));
const setDiet = (diet: Diet) =>
  db.put('kv', { profile: {}, manual: null, diet, rev: 1 } as never, 'profile');

it('shows everything but no way to change it or to ask the AI', async () => {
  await db.put(
    'kv',
    { locale: 'en', microsEnabled: true } as never,
    'settings',
  );
  await setDiet({ ...NO_DIET, avoid: ['gluten_free'] });
  await share(ANNA, { ...PILAF, id: 21, note: 'Better the next day' });
  await open(21);
  await screen.findByRole('heading', { level: 2, name: PILAF.name });
  await screen.findByText('Author: Anna');
  screen.getByText('Only the author can change this recipe');
  screen.getByText('Better the next day');
  screen.getByText('Ingredients · 8');
  screen.getByText('Steps · 3');
  await screen.findByText(/hasn’t been checked against your food/);
  expect(
    document.querySelector('.recipe__photo img')?.getAttribute('src'),
  ).toBe('/api/people/2/photos/pilaf.jpg');
  for (const name of [/More/, /Cook/, /lighter/, /Estimate/, /ingredients/])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByRole('link', { name: /Cook|lighter/ })).toBeNull();
});

it('without restrictions says nothing of them', async () => {
  await setDiet(NO_DIET);
  await share(ANNA, { ...CHEESECAKE, id: 21 });
  await open(21);
  await screen.findByText('Author: Anna');
  expect(screen.queryByText(/food restrictions/)).toBeNull();
  expect(screen.queryByText('Add ingredients')).toBeNull();
});

it.each([
  ['with ingredients', PILAF],
  ['without ingredients', CHEESECAKE],
])(
  'a serving %s goes to the queue offline without a tie to the recipe',
  async (_, r) => {
    await share(ANNA, { ...r, id: 21 });
    await open(21);
    await log();
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await waitFor(async () => expect(await db.count('outbox')).toBe(1));
    const [op] = await db.getAll('outbox');
    const [item] = (op as { body: { items: Record<string, unknown>[] } }).body
      .items;
    expect(item).toMatchObject({ name: r.name, source: 'recipe' });
    expect(item!.recipeId).toBeUndefined();
    const [meal] = await db.getAll('meals');
    expect(
      (meal!.items[0] as { recipeId?: number }).recipeId ?? null,
    ).toBeNull();
  },
);

it('a drink goes to Drinks as a snapshot without the recipe’s key (E-5)', async () => {
  await db.put('kv', { locale: 'en', waterEnabled: true } as never, 'settings');
  await share(ANNA, { ...SHAKE, id: 21, isDrink: true });
  await open(21);
  await log();
  fireEvent.click(await screen.findByRole('button', { name: 'Log to Drinks' }));
  await waitFor(async () => expect(await db.count('drinkEntries')).toBe(1));
  const [entry] = await db.getAll('drinkEntries');
  expect(entry).toMatchObject({ name: SHAKE.name, drinkKey: null });
  expect(entry!.kcal).toBeGreaterThan(0);
  expect(JSON.stringify(await db.getAll('outbox'))).not.toContain('recipe:');
});

it('gone while a serving is being logged: said so, the amount stays and is logged, the photo is not asked for', async () => {
  await share(ANNA, { ...PILAF, id: 21 });
  await open(21);
  await log();
  fireEvent.click(await screen.findByRole('button', { name: '2 servings' }));
  await act(async () => {
    await db.delete('sharedRecipes', [ANNA.id, 21]);
    emitChange();
  });
  await screen.findByText('This recipe is no longer available');
  expect(document.querySelector('img[src*="/api/people/"]')).toBeNull();
  urls = [];
  fireEvent.click(screen.getByRole('button', { name: /^Log to / }));
  await screen.findByText('Recipe unavailable');
  const [meal] = await db.getAll('meals');
  expect(meal!.items[0]).toMatchObject({ name: PILAF.name, grams: 700 });
  expect(urls.filter((u) => u.includes('/photos/'))).toEqual([]);
});

it('an old address: one text, whatever the reason', async () => {
  await share(ANNA, { ...PILAF, id: 21 });
  await open(99);
  await screen.findByText('Recipe unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Back to recipes' }));
  expect(location.pathname).toBe('/kitchen');
  cleanup();
  await open(21, person(77, 'Nobody'));
  await screen.findByText('Recipe unavailable');
});
