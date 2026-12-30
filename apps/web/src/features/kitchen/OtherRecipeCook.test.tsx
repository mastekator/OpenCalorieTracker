import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  type MeResponse,
  type Person,
  type Recipe,
  type SharedRecipe,
} from '@oct/shared';
import { Route, Switch } from 'wouter';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FRIDGE_PILAF, PILAF, PILAF_READY } from './fixtures';
import {
  OtherCookScreen,
  OtherRecipeScreen,
  RecipeScreen,
} from './RecipeScreen';

const USER = 45;
const ANNA: Person = {
  id: 2,
  name: 'Anna',
  shares: { dishes: true, recipes: true },
  sharesWithMe: { dishes: true, recipes: true },
  lastSharedAt: null,
};
const THEIRS = { ...PILAF, id: 21 };

let db: Db;
let people: Person[];
/** The user's recipes and Anna's, as the server has them. */
let own: Recipe[];
let theirs: SharedRecipe[];
let calls: { method: string; url: string; body: Record<string, unknown> }[];
/** Answers first; nothing: the server below. */
let answer: (url: string, method: string) => Response | undefined;
const error = (status: number, code: string, details?: object) =>
  Response.json({ error: { code, details } }, { status });
const sent = (part: string) => calls.filter((c) => c.url.includes(part));

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  people = [ANNA];
  own = [];
  theirs = [THEIRS];
  calls = [];
  answer = () => undefined;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET')
      calls.push({ method, url, body: JSON.parse(String(init!.body)) });
    const first = answer(url, method);
    if (first) return first;
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
        more: false,
        meals: [],
        deletedMealClientIds: [],
        recipes: own,
        people,
      });
    if (url.includes('/shared?'))
      return Response.json({
        recipes: {
          cursor: 5,
          more: false,
          ids: theirs.map((r) => r.id),
          changed: theirs,
        },
      });
    if (url.endsWith('/copy')) {
      const id = 50 + own.length;
      own = [...own, { ...PILAF, id, copiedFrom: THEIRS.id }];
      return Response.json({ recipeId: id }, { status: 201 });
    }
    if (url.endsWith('/hidden')) {
      const { hidden } = calls.at(-1)!.body as { hidden: boolean };
      own = own.map((r) => ({ ...r, hidden }));
      return Response.json(own[0]);
    }
    if (url.startsWith('/api/ready-dishes'))
      return Response.json(
        {
          ...PILAF_READY,
          recipeId: null,
          servingG: Number(calls.at(-1)!.body.cookedG) / PILAF.servings!,
          poolG: calls.at(-1)!.body.cookedG,
        },
        { status: 201 },
      );
    if (url.startsWith('/api/cooks') && method === 'POST')
      return Response.json(
        {
          id: 7,
          recipeId: THEIRS.id,
          name: PILAF.name,
          times: 1,
          cookedAt: new Date().toISOString(),
          undoneAt: null,
          writeoffs: 3,
          by: 'me',
          products: [],
        },
        { status: 201 },
      );
    if (url.startsWith('/api/cooks')) return Response.json([]);
    return error(500, 'internal');
  });
  db = await openUserDb(USER);
  await db.put('kv', 1, 'fullSyncAt');
  await db.put('kv', people, 'people');
  await db.put('kv', { [ANNA.id]: 5 }, 'sharedCursors');
  await db.put('sharedRecipes', { ...THEIRS, personId: ANNA.id });
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(USER);
  history.replaceState(null, '', '/');
});

const ME = { id: USER, email: 'a@example.com' } as MeResponse;
const show = async (path = `/kitchen/people/${ANNA.id}/${THEIRS.id}`) => {
  history.replaceState(null, '', path);
  render(
    <I18nProvider>
      <ToastProvider>
        <SessionContext value={{ user: ME } as never}>
          <DataProvider user={ME}>
            <Switch>
              <Route path="/kitchen/people/:person/:id/cook">
                {(p) => <OtherCookScreen person={p.person} id={p.id} />}
              </Route>
              <Route path="/kitchen/people/:person/:id">
                {(p) => <OtherRecipeScreen person={p.person} id={p.id} />}
              </Route>
              <Route path="/kitchen/:id">
                {(p) => <RecipeScreen id={p.id} />}
              </Route>
            </Switch>
          </DataProvider>
        </SessionContext>
      </ToastProvider>
    </I18nProvider>,
  );
  await act(() => loadDict('en'));
};
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) =>
  fireEvent.click(await button(name));
/** «Log a serving» of «Cooked», not the one on the recipe under it. */
const logInSheet = async () =>
  fireEvent.click(
    (await screen.findAllByRole('button', { name: 'Log a serving' })).find(
      (b) => b.closest('dialog'),
    )!,
  );
const weigh = async (value: string) => {
  const field = await screen.findByRole('textbox', { name: 'Cooked weight' });
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const meals = async () => (await db.getAll('meals')).map((m) => m.items[0]!);
const offline = () =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

it('«Cooked»: the leftovers count from the weight of this cooking, the recipe is not saved (AC-B.6)', async () => {
  await show();
  await press('Cooked');
  await weigh('1000');
  await screen.findByText(/^For this cooking only/);
  expect(screen.queryByRole('button', { name: 'Save weight' })).toBeNull();
  await logInSheet();
  await press(/^Log to /);
  await waitFor(async () => expect(await meals()).toHaveLength(1));
  expect(sent('/api/ready-dishes')[0]!.body).toMatchObject({
    recipeId: THEIRS.id,
    recipePersonId: ANNA.id,
    cookedG: 1000,
  });
  expect(sent('/api/recipes')).toEqual([]);
  const [item] = await meals();
  expect(item).toMatchObject({
    grams: Math.round(1000 / PILAF.servings!),
    readyDishId: PILAF_READY.id,
  });
  expect((item as { recipeId?: number }).recipeId ?? null).toBeNull();
});

it('without leftovers the serving counts from that weight once, the next one from the author’s', async () => {
  await show();
  await press('Cooked');
  await weigh('1000');
  fireEvent.click(
    await screen.findByRole('switch', { name: 'Keep leftovers' }),
  );
  await screen.findByText('No leftovers kept');
  await logInSheet();
  await press(/^Log to /);
  await waitFor(async () => expect(await meals()).toHaveLength(1));
  expect((await meals())[0]!.grams).toBe(Math.round(1000 / PILAF.servings!));
  await waitFor(() =>
    expect(document.querySelector('dialog[open]')).toBeNull(),
  );
  await press('Log a serving');
  await press(/^Log to /);
  await waitFor(async () => expect(await meals()).toHaveLength(2));
  expect((await meals()).map((i) => i.grams).sort()).toContain(
    Math.round(PILAF.cookedG! / PILAF.servings!),
  );
  expect(sent('/api/recipes')).toEqual([]);
});

it('uses up from the fridge by another person’s recipe', async () => {
  for (const i of FRIDGE_PILAF) await db.put('fridgeItems', i);
  await show();
  await press('Cooked');
  await press(/^Use up ingredients/);
  await press(/^Use up \d items/);
  await waitFor(() => expect(sent('/api/cooks')).toHaveLength(1));
  expect(sent('/api/cooks')[0]!.body).toMatchObject({
    recipeId: THEIRS.id,
    recipePersonId: ANNA.id,
  });
  await screen.findByText('Fridge amounts went down');
});

it('the recipe goes while cooking: said so, the weight stays and the serving is logged (AC-B.10)', async () => {
  await show(`/kitchen/people/${ANNA.id}/${THEIRS.id}/cook`);
  for (let i = 1; i < PILAF.steps.length; i++) await press('Next');
  await press('Done');
  await weigh('1000');
  theirs = [];
  answer = (url, method) =>
    method === 'POST' && url.startsWith('/api/ready-dishes')
      ? error(404, 'not_found')
      : undefined;
  await press('Log a serving');
  await screen.findByText(
    'You can still log this serving from the data already loaded.',
  );
  expect(screen.queryByText(/fridge is no longer open/)).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(
    screen.getByRole<HTMLInputElement>('textbox', { name: 'Cooked weight' })
      .value,
  ).toMatch(/^1.?000$/);
  await press('Log a serving');
  await press(/^Log to /);
  await screen.findByText('Recipe unavailable');
  expect((await meals())[0]!.grams).toBe(Math.round(1000 / PILAF.servings!));
});

it('«Save to my recipes»: the row opens the copy; one more only after a question (AC-B.5)', async () => {
  await show();
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  await press(/^Save to my recipes/);
  await screen.findByText('Recipe saved');
  await button(/^You already have a copy/);
  expect(sent('/copy')).toHaveLength(1);
  expect(sent('/copy')[0]!.body.again).toBeUndefined();

  await press('More');
  await press('Save to my recipes');
  await screen.findByRole('alertdialog', { name: 'You already have a copy' });
  expect(sent('/copy')).toHaveLength(1);
  await press('Save another');
  await waitFor(() => expect(own).toHaveLength(2));
  expect(sent('/copy')[1]!.body.again).toBe(true);
  expect(sent('/copy')[1]!.body.clientId).not.toBe(
    sent('/copy')[0]!.body.clientId,
  );
  await waitFor(async () => expect(await db.count('recipes')).toBe(2));
  await press(/^You already have a copy/);
  expect(location.pathname).toBe('/kitchen/51');
});

it('a lost answer: the next press is the same request, not a second copy', async () => {
  answer = (url) => {
    if (url.endsWith('/copy')) throw new TypeError('lost');
    return undefined;
  };
  await show();
  await press(/^Save to my recipes/);
  await screen.findByText('Couldn’t save the recipe. Try again.');
  answer = () => undefined;
  await press(/^Save to my recipes/);
  await button(/^You already have a copy/);
  const ids = sent('/copy').map((c) => c.body.clientId);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});

it('changed by the author meanwhile: said in its own words, the new version comes', async () => {
  answer = (url) =>
    url.endsWith('/copy') ? error(409, 'recipe_changed') : undefined;
  await show();
  await button(/^Save to my recipes/);
  theirs = [{ ...THEIRS, name: 'Pilaf with quince' }];
  await press(/^Save to my recipes/);
  await screen.findByText(/^The author has just changed this recipe/);
  await screen.findByRole('heading', { level: 2, name: 'Pilaf with quince' });
});

it('all access is closed while copying: said so, not «try again»', async () => {
  await show();
  await button(/^Save to my recipes/);
  answer = (url) =>
    url.endsWith('/copy') || url.includes('/shared?')
      ? error(404, 'not_found')
      : undefined;
  await press(/^Save to my recipes/);
  await screen.findByText('Recipe unavailable');
  await screen.findByText('This recipe is no longer available');
  expect(screen.queryByText(/^Couldn’t save the recipe/)).toBeNull();
});

it('copied on another device: the row opens that copy', async () => {
  answer = (url) =>
    url.endsWith('/copy')
      ? error(409, 'already_copied', { recipeId: 60 })
      : undefined;
  await show();
  await button(/^Save to my recipes/);
  own = [{ ...PILAF, id: 60, copiedFrom: THEIRS.id }];
  await press(/^Save to my recipes/);
  await press(/^You already have a copy/);
  expect(location.pathname).toBe('/kitchen/60');
});

it('offline: no copy and no «Cooked», both say why (AC-B.13)', async () => {
  offline();
  await show();
  const cooked = await button('Cooked');
  expect(cooked).toHaveProperty('disabled', true);
  expect(
    document.getElementById(cooked.getAttribute('aria-describedby')!)
      ?.textContent,
  ).toMatch(/needs a connection/);
  const save = await button(/^Save to my recipes.*Needs a connection/);
  fireEvent.click(save);
  expect(calls).toEqual([]);
  expect(screen.getByRole('link', { name: 'Cook' })).toBeTruthy();
});

const mine = async (recipe: Partial<Recipe> = {}) => {
  own = [{ ...PILAF, ...recipe }];
  await db.put('recipes', own[0]!);
  await show(`/kitchen/${PILAF.id}`);
  await press('More');
  await button('Edit');
};

it('«Hide from others» at once, «Undo» brings it back (AC-B.9)', async () => {
  await mine();
  await press('Hide from others');
  await screen.findByText('Recipe hidden from others');
  await screen.findByText('Hidden from others');
  await press('Undo');
  await waitFor(() =>
    expect(screen.queryByText('Hidden from others')).toBeNull(),
  );
  expect(sent('/hidden').map((c) => [c.url, c.body.hidden])).toEqual([
    [`/api/recipes/${PILAF.id}/hidden`, true],
    [`/api/recipes/${PILAF.id}/hidden`, false],
  ]);
});

it.each([
  ['open to nobody', false, null],
  ['open to nobody but hidden', true, 'Show to others again'],
])('the item with recipes %s', async (_, hidden, item) => {
  people = [{ ...ANNA, shares: { dishes: true, recipes: false } }];
  await db.put('kv', people, 'people');
  await mine({ hidden });
  expect(
    screen.queryByRole('button', { name: /others/ })?.textContent ?? null,
  ).toBe(item);
});

it('a failure to hide changes nothing; offline it is off with the reason (A.9)', async () => {
  answer = (url) =>
    url.endsWith('/hidden') ? error(500, 'internal') : undefined;
  await mine();
  await press('Hide from others');
  await screen.findByText(/^That didn’t work\. Nothing changed/);
  expect(screen.queryByText('Hidden from others')).toBeNull();
  cleanup();
  offline();
  await mine();
  expect(await button('Hide from others')).toHaveProperty('disabled', true);
  screen.getByText(/when you’re back online/);
});
