import { z } from 'zod';
import type { IDBPTransaction, StoreNames } from 'idb';
import type { Person, SharedRecipes, SharedResponse } from '@oct/shared';
import { api, ApiError } from '../api/client';
import { emitChange } from './changes';
import { userIdOf, type Db, type OctDb } from './db';

/** Read cursor per person; written with their recipes, so whoever has recipes here has a cursor. */
export type SharedCursors = Record<number, number>;

type SharedTx = IDBPTransaction<OctDb, ('kv' | 'sharedRecipes')[], 'readwrite'>;

const ofPerson = (id: number) =>
  IDBKeyRange.bound([id, -Infinity], [id, Infinity]);
const cursorsOf = async (db: Pick<Db, 'get'>) =>
  ((await db.get('kv', 'sharedCursors')) ?? {}) as SharedCursors;

/** Removes the recipes of everyone who is not in `people` with open recipes (ADR-0075 §2); true if any were. */
export async function dropClosed<S extends StoreNames<OctDb>[]>(
  anyTx: IDBPTransaction<OctDb, S, 'readwrite'>,
  people: Person[],
) {
  // idb types a transaction by its exact store list; callers all include these two.
  const tx = anyTx as unknown as SharedTx;
  const kv = tx.objectStore('kv');
  const cursors = ((await kv.get('sharedCursors')) ?? {}) as SharedCursors;
  const open = new Set(
    people.filter((p) => p.sharesWithMe.recipes).map((p) => p.id),
  );
  const closed = Object.keys(cursors)
    .map(Number)
    .filter((id) => !open.has(id));
  if (!closed.length) return false;
  for (const id of closed) {
    delete cursors[id];
    await tx.objectStore('sharedRecipes').delete(ofPerson(id));
  }
  await kv.put(cursors, 'sharedCursors');
  return true;
}

/** `again`: a sync ended meanwhile, so the list of people may be newer. */
const running = new WeakMap<Db, { again: boolean }>();

/**
 * Brings the recipes others opened to the user (ADR-0075 §2). No request when nobody did.
 * One at a time per database; a call during it adds one more pass. Never rejects: the next sync retries.
 */
export async function pullShared(db: Db) {
  const now = running.get(db);
  if (now) {
    now.again = true;
    return;
  }
  const state = { again: true };
  running.set(db, state);
  try {
    while (state.again) {
      state.again = false;
      const people = ((await db.get('kv', 'people')) ?? []) as Person[];
      for (const p of people)
        // One person's failure does not stop the others.
        if (p.sharesWithMe.recipes) await pullPerson(db, p.id).catch(() => {});
    }
  } catch {
    // The database was closed by a user switch.
  } finally {
    running.delete(db);
  }
}

async function pullPerson(db: Db, id: number) {
  for (;;) {
    const cursor = (await cursorsOf(db))[id] ?? 0;
    let page: SharedRecipes;
    try {
      page = (
        await api(
          `/api/people/${id}/shared?recipes=${cursor}`,
          z.custom<SharedResponse>(),
          { userId: userIdOf(db) },
        )
      ).recipes!; // The only part asked for: closed, it is a 404.
    } catch (err) {
      // Closed or removed; the list of people comes with the sync.
      if (err instanceof ApiError && err.code === 'not_found')
        await forget(db, id);
      throw err;
    }
    if (!(await store(db, id, cursor, page))) return;
  }
}

async function forget(db: Db, id: number) {
  const tx = db.transaction(['kv', 'sharedRecipes'], 'readwrite');
  const people = ((await tx.objectStore('kv').get('people')) ?? []) as Person[];
  const dropped = await dropClosed(
    tx,
    people.filter((p) => p.id !== id),
  );
  await tx.done;
  if (dropped) emitChange();
}

/** One page with its cursor, one transaction. True: ask again, for the next page or from the start. */
async function store(db: Db, id: number, sent: number, page: SharedRecipes) {
  const tx = db.transaction(['kv', 'sharedRecipes'], 'readwrite');
  const kv = tx.objectStore('kv');
  const people = ((await kv.get('people')) ?? []) as Person[];
  // Closed while the answer was on its way: it must not bring the recipes back.
  if (!people.some((p) => p.id === id && p.sharesWithMe.recipes)) return false;
  const cursors = ((await kv.get('sharedCursors')) ?? {}) as SharedCursors;
  // Closed and opened again meanwhile: this answer is only the changes after a cursor that is gone.
  if ((cursors[id] ?? 0) !== sent) return true;
  const recipes = tx.objectStore('sharedRecipes');
  for (const recipe of page.changed)
    await recipes.put({ ...recipe, personId: id });
  const ids = new Set(page.ids);
  const gone = (await recipes.getAllKeys(ofPerson(id))).filter(
    ([, recipeId]) => !ids.has(recipeId),
  );
  for (const key of gone) await recipes.delete(key);
  await kv.put({ ...cursors, [id]: page.cursor }, 'sharedCursors');
  await tx.done;
  if (page.changed.length || gone.length) emitChange();
  return page.more;
}
