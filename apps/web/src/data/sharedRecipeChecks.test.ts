import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Person,
  RecipeCheck,
  SharedRecipe,
  SyncResponse,
} from '@oct/shared';
import {
  checkOf,
  GLUTEN_FREE,
  OTHER_PILAF,
  PILAF,
} from '../features/kitchen/fixtures';
import { checkRecipe } from './DataContext';
import { openUserDb, type Db } from './db';
import { answerRecipeChecks, storePerson } from './people';
import { pull } from './sync';
import { clearLocal } from './user';

const USER = 8;
const person = (
  id: number,
  recipes = true,
  recipeChecks: boolean | undefined = recipes,
): Person => ({
  id,
  name: `P${id}`,
  shares: { dishes: true, recipes: true, recipeChecks: null },
  sharesWithMe: { dishes: true, recipes, recipeChecks },
  lastSharedAt: null,
});
const OWN = checkOf(PILAF);
const THEIRS = checkOf(OTHER_PILAF);
const { id: RECIPE, personId: ANNA } = OTHER_PILAF;
const page = (p: Partial<SyncResponse> = {}): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});
const fail = (status: number, code: string) =>
  Response.json({ error: { code } }, { status });

let db: Db;
/** The author's recipes on the server. */
let theirs: SharedRecipe[];
let pages: SyncResponse[];
let calls: { url: string; body?: unknown }[];
const serve = (answer?: (url: string) => Response | Promise<Response>) => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/sync'))
        return Response.json(pages.shift() ?? page());
      if (url.includes('/shared?'))
        return Response.json({
          recipes: {
            cursor: 9,
            more: false,
            changed: theirs,
            ids: theirs.map((r) => r.id),
          },
        });
      calls.push({
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return answer!(url);
    }),
  );
};
const stored = async () =>
  (await db.getAll('recipeChecks')).map((c: RecipeCheck) => c.recipeId);
/** The sync loads the recipes of others in the background: joined here. */
const settled = async () => {
  await pull(db).catch(() => {});
  await new Promise((r) => setTimeout(r, 30));
};

beforeEach(async () => {
  theirs = [OTHER_PILAF];
  pages = [];
  db = await openUserDb(USER);
  await db.put('kv', Date.now(), 'fullSyncAt');
  await db.put(
    'kv',
    { profile: {}, manual: null, rev: 5, diet: GLUTEN_FREE } as never,
    'profile',
  );
  await db.put('kv', [person(ANNA)], 'people');
  await db.put('kv', { [ANNA]: 5 }, 'sharedCursors');
  await db.put('recipes', PILAF);
  await db.put('sharedRecipes', OTHER_PILAF);
  await db.put('recipeChecks', OWN);
  await db.put('recipeChecks', THEIRS);
  serve();
});
afterEach(async () => {
  await settled();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(USER);
});

describe('checks of other people’s recipes on the device (ADR-0078 §5)', () => {
  it.each([
    ['closed', [person(ANNA, false)]],
    ['opened again without the permission', [person(ANNA, true, false)]],
    ['no longer connected', []],
  ])('go when the recipes are %s, the own ones stay', async (_, people) => {
    pages = [page({ people })];
    await pull(db);
    expect(await stored()).toEqual([PILAF.id]);
  });

  it('go when the person is removed here', async () => {
    await storePerson(db, ANNA, null);
    expect(await stored()).toEqual([PILAF.id]);
  });

  it('go also when the check and the closing are on one page', async () => {
    await db.delete('recipeChecks', RECIPE);
    pages = [page({ recipeChecks: [THEIRS], people: [person(ANNA, false)] })];
    await pull(db);
    expect(await stored()).toEqual([PILAF.id]);
  });

  it('stay when the people come on a later page than the check', async () => {
    await db.delete('kv', 'fullSyncAt');
    await db.delete('kv', 'people');
    pages = [
      page({ more: true, recipeChecks: [OWN, THEIRS] }),
      page({ rev: 2, people: [person(ANNA)] }),
    ];
    await pull(db);
    await settled();
    expect(await stored()).toEqual([PILAF.id, RECIPE]);
  });

  it('go with a recipe hidden or deleted, even one that never came', async () => {
    await db.delete('sharedRecipes', [ANNA, RECIPE]);
    theirs = [];
    await settled();
    expect(await stored()).toEqual([PILAF.id]);
  });
});

describe('checkRecipe of another person', () => {
  const later = { ...THEIRS, checkedAt: '2026-11-19T10:00:00.000Z' };

  it('asks by the person and stores the answer', async () => {
    serve(() => Response.json(later));
    await checkRecipe(db, RECIPE, ANNA);
    expect(calls.map((c) => c.url)).toEqual([
      `/api/ai/people/${ANNA}/recipes/${RECIPE}/check`,
    ]);
    expect(await db.get('recipeChecks', RECIPE)).toEqual(later);
  });

  it('an answer for newer ingredients waits for that recipe', async () => {
    const newer = {
      ...OTHER_PILAF,
      ingredients: OTHER_PILAF.ingredients.slice(1),
    };
    theirs = [newer];
    serve(() => Response.json(checkOf(newer)));
    await checkRecipe(db, RECIPE, ANNA);
    expect(
      (await db.get('sharedRecipes', [ANNA, RECIPE]))!.ingredients,
    ).toEqual(newer.ingredients);
  });

  it('closed while it was asked: nothing is kept or shown', async () => {
    serve(async () => {
      await storePerson(db, ANNA, person(ANNA, false));
      return Response.json(later);
    });
    await expect(checkRecipe(db, RECIPE, ANNA)).rejects.toMatchObject({
      status: 404,
    });
    expect(await stored()).toEqual([PILAF.id]);
  });

  it('refused by the server: the closed access is brought', async () => {
    serve(() => fail(404, 'not_found'));
    pages = [page({ people: [person(ANNA, false)] })];
    await expect(checkRecipe(db, RECIPE, ANNA)).rejects.toMatchObject({
      status: 404,
    });
    expect(await stored()).toEqual([PILAF.id]);
    expect(await db.count('sharedRecipes')).toBe(0);
  });
});

describe('answerRecipeChecks', () => {
  const mine = (id: number, recipeChecks: boolean | null, recipes = true) => {
    const p = person(id);
    return { ...p, shares: { ...p.shares, recipes, recipeChecks } };
  };
  const people = () => db.get('kv', 'people') as Promise<Person[]>;
  const idOf = (url: string) => Number(url.split('/').at(-1));

  it('one request per person; only those left after a failure', async () => {
    await db.put(
      'kv',
      [mine(1, null), mine(2, null), mine(3, false)],
      'people',
    );
    let broken = true;
    serve((url) =>
      broken && idOf(url) === 2
        ? fail(500, 'internal')
        : Response.json(mine(idOf(url), true)),
    );
    await expect(answerRecipeChecks(db, [1, 2], true)).rejects.toMatchObject({
      status: 500,
    });
    expect(calls).toEqual(
      [1, 2].map((id) => ({
        url: `/api/people/${id}`,
        body: { recipeChecks: true },
      })),
    );
    broken = false;
    calls = [];
    expect(await answerRecipeChecks(db, [1, 2], true)).toBe(true);
    expect(calls.map((c) => c.url)).toEqual(['/api/people/2']);
    expect((await people()).map((p) => p.shares.recipeChecks)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it.each([400, 404])(
    '%i: answered or closed elsewhere, the list is brought',
    async (status) => {
      await db.put('kv', [mine(1, null)], 'people');
      serve(() =>
        fail(status, status === 400 ? 'validation_failed' : 'not_found'),
      );
      pages = [page({ people: [mine(1, null, false)] })];
      expect(await answerRecipeChecks(db, [1], false)).toBe(false);
      expect((await people())[0]!.shares.recipes).toBe(false);
    },
  );
});
