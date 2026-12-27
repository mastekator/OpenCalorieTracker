import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import type { ProfileResponse, SyncResponse } from '@oct/shared';
import {
  checkOf,
  GLUTEN_FREE,
  PILAF,
  SALAD,
} from '../features/kitchen/fixtures';
import { checkRecipe, deleteRecipe } from './DataContext';
import { DB_VERSION, dbName, openUserDb, type Db } from './db';
import { flush, putWeighing } from './outbox';
import { pull, storeProfile } from './sync';
import { clearLocal } from './user';

const NONE = { type: 'none', avoid: [], custom: null } as const;
const profile = (rev: number, diet: unknown = GLUTEN_FREE) =>
  ({ profile: { weightKg: 80 }, manual: null, rev, diet }) as ProfileResponse;
const page = (p: Partial<SyncResponse> = {}): SyncResponse => ({
  rev: 1,
  more: false,
  meals: [],
  deletedMealClientIds: [],
  ...p,
});
const CHECK = checkOf(PILAF, { Cumin: 'unclear' });
const at = (time: string) => ({ ...CHECK, checkedAt: `2026-11-19T${time}Z` });

/** Sync pages in order, then empty ones; `check` answers the AI request. */
function serve(pages: SyncResponse[], check?: () => Response) {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url);
      if (url.endsWith('/check')) return check!();
      if (url.startsWith('/api/sync'))
        return Response.json(pages.shift() ?? page());
      if (url.startsWith('/api/weighings'))
        return Response.json({ profile: profile(9, NONE), weighing: null });
      return new Response(null, { status: 204 });
    }),
  );
  return urls;
}

let db: Db;
/** Synced before, with the recipe, the restrictions and its check. */
const open = async () => {
  db = await openUserDb(7);
  await db.put('kv', Date.now(), 'fullSyncAt');
  await db.put('kv', profile(5), 'profile');
  await db.put('recipes', PILAF);
  await db.put('recipeChecks', CHECK);
};
const stored = () => db.getAll('recipeChecks');

afterEach(async () => {
  await pull(db).catch(() => {}); // storeProfile starts one of its own
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(7);
});

describe('recipe checks on the device (ADR-0078 §5)', () => {
  it('come with a sync and go with their recipe, even on the same page', async () => {
    await open();
    const salad = checkOf(SALAD);
    serve([
      page({ recipeChecks: [at('09:00:00.000'), salad] }),
      page({ recipeChecks: [salad], deletedRecipeIds: [SALAD.id] }),
    ]);
    await pull(db);
    expect(await stored()).toEqual([at('09:00:00.000'), salad]);
    await pull(db);
    expect(await stored()).toEqual([at('09:00:00.000')]);
  });

  it('a page read before the answer does not replace a newer check', async () => {
    await open();
    serve([page({ recipeChecks: [at('07:00:00.000')] })]);
    await pull(db);
    expect(await stored()).toEqual([CHECK]);
  });

  it('a full sync starts from an empty store', async () => {
    await open();
    await db.delete('kv', 'fullSyncAt');
    serve([page()]);
    await pull(db);
    expect(await stored()).toEqual([]);
  });

  it('go when a sync brings a profile without restrictions', async () => {
    await open();
    serve([page({ profile: profile(6, NONE) })]);
    await pull(db);
    expect(await stored()).toEqual([]);
  });

  it('stay when that profile is older than the one here', async () => {
    await open();
    serve([page({ profile: profile(4, NONE) })]);
    await pull(db);
    expect(await stored()).toEqual([CHECK]);
  });

  it('stay when the profile with the restrictions is on a later page', async () => {
    await open();
    await db.put('kv', profile(5, NONE), 'profile');
    serve([
      page({ more: true, recipeChecks: [CHECK] }),
      page({ rev: 2, profile: profile(6) }),
    ]);
    await pull(db);
    expect(await stored()).toEqual([CHECK]);
  });

  it('go when the restrictions are removed in the profile here', async () => {
    await open();
    serve([]);
    await storeProfile(db, profile(6));
    expect(await stored()).toEqual([CHECK]);
    await storeProfile(db, profile(7, NONE));
    expect(await stored()).toEqual([]);
  });

  it('go when a weighing answers with a profile without them', async () => {
    await open();
    serve([]);
    await putWeighing(db, '2026-11-14', 79);
    await flush(db);
    expect(await stored()).toEqual([]);
  });

  it('go with a recipe deleted here', async () => {
    await open();
    serve([]);
    await deleteRecipe(db, PILAF.id);
    expect(await stored()).toEqual([]);
  });

  it('the upgrade from version 17 adds the store and syncs everything once', async () => {
    expect(DB_VERSION).toBeGreaterThanOrEqual(18);
    const old = await openDB(dbName(7), 17, {
      upgrade: (raw) => void raw.createObjectStore('kv'),
    });
    await old.put('kv', Date.now(), 'fullSyncAt');
    old.close();
    db = await openUserDb(7);
    expect(await db.get('kv', 'fullSyncAt')).toBeUndefined();
    expect(await stored()).toEqual([]);
    serve([]);
    db.close();
    db = await openUserDb(7);
  });
});

describe('checkRecipe', () => {
  it('stores the answer; it holds, so nothing else is asked', async () => {
    await open();
    const urls = serve([], () => Response.json(at('10:00:00.000')));
    await checkRecipe(db, PILAF.id);
    expect(await stored()).toEqual([at('10:00:00.000')]);
    expect(urls).toEqual(['/api/ai/recipes/1/check']);
  });

  it('an answer for other ingredients brings the newer recipe', async () => {
    await open();
    const newer = { ...PILAF, ingredients: PILAF.ingredients.slice(1) };
    serve([page({ recipes: [newer] })], () => Response.json(checkOf(newer)));
    await checkRecipe(db, PILAF.id);
    expect(await db.get('recipes', PILAF.id)).toEqual(newer);
  });

  it('is not kept when the restrictions went meanwhile', async () => {
    await open();
    await db.clear('recipeChecks');
    await db.put('kv', profile(6, NONE), 'profile');
    serve([], () => Response.json(CHECK));
    await checkRecipe(db, PILAF.id);
    expect(await stored()).toEqual([]);
  });

  it('a failure keeps the earlier check and throws', async () => {
    await open();
    serve([], () =>
      Response.json({ error: { code: 'ai_timeout' } }, { status: 504 }),
    );
    await expect(checkRecipe(db, PILAF.id)).rejects.toMatchObject({
      code: 'ai_timeout',
    });
    expect(await stored()).toEqual([CHECK]);
  });
});
