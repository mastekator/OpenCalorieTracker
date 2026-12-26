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
import type {
  FridgeItem,
  MeResponse,
  Person,
  Recipe,
  RecipeInput,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FRIDGE, SALAD } from './fixtures';
import { RecipeEditorScreen } from './RecipeEditor';
import { RecipeScreen } from './RecipeScreen';

/** The chosen fridge in a recipe (OCT-1363, AC-C.3, C.13). */
const USER = 45;
const ME = { id: USER, email: 'a@example.com' } as MeResponse;
const ANNA: Person = {
  id: 1,
  name: 'Anna',
  shares: { dishes: true },
  sharesWithMe: { dishes: true, fridge: true },
  lastSharedAt: null,
};
const item = (id: number, name: string, more: Partial<FridgeItem> = {}) => ({
  ...FRIDGE[0]!,
  id,
  name,
  fridgeRev: 1,
  ...more,
});
/** Tomatoes come from Anna's fridge. */
const LINKED: Recipe = {
  ...SALAD,
  ingredients: SALAD.ingredients.map((i, n) =>
    n === 0 ? { ...i, fridgeItemId: 11 } : i,
  ),
};

let db: Db;
let people: Person[];
let sharedFails: boolean;
let sharedAsked: boolean;
let sent: RecipeInput[];

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  people = [ANNA];
  sharedFails = false;
  sharedAsked = false;
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
        people,
      });
    if (url.includes('/shared?')) sharedAsked = true;
    if (url.includes('/shared?') && !sharedFails)
      return Response.json({
        fridge: {
          cursor: 5,
          items: url.endsWith('=0')
            ? [item(11, 'Tomatoes'), item(12, 'Garlic', { per100: null })]
            : [],
          ready: [],
        },
      });
    if (url.startsWith('/api/recipes') && init?.method === 'PUT') {
      sent.push(JSON.parse(init.body as string) as RecipeInput);
      return Response.json(LINKED);
    }
    return Response.json({ error: { code: 'internal' } }, { status: 500 });
  });
  db = await openUserDb(USER);
  await db.put('kv', 1, 'fullSyncAt');
  await db.put('fridgeItems', item(1, 'Apples'));
  await db.put('recipes', LINKED);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(USER);
  history.replaceState(null, '', '/');
});

const show = async (ui = <RecipeEditorScreen id={String(LINKED.id)} />) => {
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
const choose = (choice: number | 'mine') =>
  db.put('kv', choice, 'fridgeChoice');
const openPicker = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Ingredient' }));
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  return sent[0]!.ingredients;
};
const amount = async (name: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(`${name}, grams`), {
    target: { value },
  });

it('Anna’s is chosen: her items under her name, a picked one is saved with its link', async () => {
  await choose(1);
  await show();
  await openPicker();
  await screen.findByRole('heading', { name: 'Fridge: Anna' });
  expect(screen.queryByText('Apples')).toBeNull();
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: /^Tomatoes/,
    }),
  );
  await waitFor(() =>
    expect(screen.getAllByLabelText('Tomatoes, grams')).toHaveLength(2),
  );
  const rows = await save();
  expect(rows[0]!.fridgeItemId).toBe(11);
  expect(rows.at(-1)).toMatchObject({ name: 'Tomatoes', fridgeItemId: 11 });
});

it('her item without kcal goes through «Enter manually», the link is kept', async () => {
  await choose(1);
  await show();
  await openPicker();
  fireEvent.click(await screen.findByRole('button', { name: /^Garlic/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: /^Fill in yourself/ }),
  );
  fireEvent.change(await screen.findByLabelText(/^Weight/), {
    target: { value: '20' },
  });
  fireEvent.change(screen.getByLabelText(/^Calories ·/), {
    target: { value: '30' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await screen.findByLabelText('Garlic, grams');
  expect((await save()).at(-1)).toMatchObject({
    name: 'Garlic',
    source: 'manual',
    fridgeItemId: 12,
  });
});

it('«Mine» is chosen: the own items; a link to Anna’s item survives an edit', async () => {
  await choose('mine');
  await show();
  await openPicker();
  await screen.findByRole('heading', { name: 'Fridge: Mine' });
  expect(screen.getByText('Apples')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Garlic/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await amount('Tomatoes', '250');
  expect((await save())[0]).toMatchObject({ grams: 250, fridgeItemId: 11 });
});

it('Anna’s did not load: no group, the own items do not stand in for hers', async () => {
  sharedFails = true;
  await choose(1);
  await show();
  await openPicker();
  await screen.findByRole('searchbox');
  await waitFor(() => expect(sharedAsked).toBe(true));
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: /fridge/i })).toBeNull(),
  );
  expect(screen.queryByText('Apples')).toBeNull();
});

it('nobody shares or the access was closed: «From the fridge» as before, the recipe opens and saves', async () => {
  people = [];
  await choose(1);
  await show();
  await openPicker();
  await screen.findByRole('heading', { name: 'From the fridge' });
  expect(screen.getByText('Apples')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await amount('Tomatoes', '250');
  expect((await save())[0]).toMatchObject({ name: 'Tomatoes', grams: 250 });
});

it.each<[string, number | 'mine', RegExp]>([
  ['Anna’s', 1, /^1 of 4 at home/],
  ['«Mine»', 'mine', /^0 of 4 at home/],
])(
  '«Cooked» on the recipe counts by the chosen fridge: %s',
  async (_, c, text) => {
    await choose(c);
    await show(<RecipeScreen id={String(LINKED.id)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cooked' }));
    expect(await screen.findByText(text)).toBeTruthy();
  },
);
