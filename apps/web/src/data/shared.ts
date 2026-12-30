import { z } from 'zod';
import type { IDBPTransaction, StoreNames } from 'idb';
import type {
  FridgeItem,
  Person,
  ReadyDish,
  RecipeCheck,
  SharedFridge,
  SharedRecipes,
  SharedResponse,
} from '@oct/shared';
import { api, ApiError } from '../api/client';
import { emitChange } from './changes';
import { userIdOf, type Db, type OctDb } from './db';

/** Read cursor per person; written with their recipes, so whoever has recipes here has a cursor. */
export type SharedCursors = Record<number, number>;

/** `edits` grows with every write from here: an answer read before one is asked for again. */
type FridgeRead = { cursor: number; edits: number; at: number };
/** How far each person's open fridge was read, and when; none: not loaded yet. */
export type FridgeReads = Record<number, FridgeRead>;

/** Which fridge is chosen: the user's own or a person's; none: not chosen yet. */
export type FridgeChoice = 'mine' | number;

/** What a transaction that calls `dropClosed` has to include. */
export const SHARED_STORES = [
  'kv',
  'sharedRecipes',
  'sharedFridge',
  'sharedReady',
  'recipeChecks',
] as const;
type SharedTx = IDBPTransaction<
  OctDb,
  (typeof SHARED_STORES)[number][],
  'readwrite'
>;
type Part = 'recipes' | 'fridge';

const ofPerson = (id: number) =>
  IDBKeyRange.bound([id, -Infinity], [id, Infinity]);
type Kv = { get(key: 'sharedCursors' | 'fridgeReads'): Promise<unknown> };
const cursorsOf = async (kv: Kv) =>
  ((await kv.get('sharedCursors')) ?? {}) as SharedCursors;
const readsOf = async (kv: Kv) =>
  ((await kv.get('fridgeReads')) ?? {}) as FridgeReads;
const kvOf = (db: Db): Kv => ({ get: (key) => db.get('kv', key) });
const begin = (db: Db) => db.transaction([...SHARED_STORES], 'readwrite');

/** Removes what is no longer open according to `people`, each part on its own (ADR-0075 §2); true if any was. */
export async function dropClosed<S extends StoreNames<OctDb>[]>(
  anyTx: IDBPTransaction<OctDb, S, 'readwrite'>,
  people: Person[],
) {
  // idb types a transaction by its exact store list; callers all include SHARED_STORES.
  const tx = anyTx as unknown as SharedTx;
  const kv = tx.objectStore('kv');
  const open = (part: Part) =>
    new Set(people.filter((p) => p.sharesWithMe[part]).map((p) => p.id));
  const closed = (ids: object, opened: Set<number>) =>
    Object.keys(ids)
      .map(Number)
      .filter((id) => !opened.has(id));

  const cursors = await cursorsOf(kv);
  const recipes = closed(cursors, open('recipes'));
  for (const id of recipes) {
    delete cursors[id];
    await tx.objectStore('sharedRecipes').delete(ofPerson(id));
  }
  if (recipes.length) await kv.put(cursors, 'sharedCursors');

  // A permission ends only with the access, so without one the recipes were closed (ADR-0078 §6).
  // shortcut: closed and allowed again between two syncs goes unseen, the check stays until a full
  // sync; an id of the permission in `Person` would tell.
  const allowed = new Set(
    people
      .filter((p) => p.sharesWithMe.recipes && p.sharesWithMe.recipeChecks)
      .map((p) => p.id),
  );
  const checks = await dropPersonChecks(tx, (c) => !allowed.has(c.personId));

  const reads = await readsOf(kv);
  const fridges = closed(reads, open('fridge'));
  for (const id of fridges) {
    delete reads[id];
    await tx.objectStore('sharedFridge').delete(ofPerson(id));
    await tx.objectStore('sharedReady').delete(ofPerson(id));
  }
  if (fridges.length) await kv.put(reads, 'fridgeReads');

  // «Mine» on purpose, not «not chosen»: a third person's fridge must not open by itself (AC-C.28).
  const choice = (await kv.get('fridgeChoice')) as FridgeChoice | undefined;
  const lost =
    choice === undefined
      ? fridges.length > 0
      : choice !== 'mine' && !open('fridge').has(choice);
  if (lost) await kv.put('mine', 'fridgeChoice');
  return recipes.length > 0 || checks || fridges.length > 0 || lost;
}

/** Drops the checks of other people's recipes that match; true if any did. */
async function dropPersonChecks(
  tx: SharedTx,
  gone: (check: RecipeCheck & { personId: number }) => boolean,
) {
  const checks = tx.objectStore('recipeChecks');
  let any = false;
  for (const check of await checks.getAll()) {
    const { personId } = check;
    if (personId === undefined || !gone({ ...check, personId })) continue;
    await checks.delete(check.recipeId);
    any = true;
  }
  return any;
}

/** `again`: a sync ended meanwhile, so the list of people may be newer. */
const running = new WeakMap<Db, { again: boolean }>();

/** How each person's last load ended when it brought nothing: it failed, or they had closed everything. */
const ended = new WeakMap<Db, Map<number, 'failed' | 'closed'>>();
export const loadFailed = (db: Db, id: number) =>
  ended.get(db)?.get(id) === 'failed';
/** Nothing to wait for: the next sync tries again. */
export const loadEnded = (db: Db, id: number) => !!ended.get(db)?.has(id);
function setEnded(db: Db, id: number, how?: 'failed' | 'closed') {
  const people = ended.get(db) ?? new Map<number, 'failed' | 'closed'>();
  if (people.get(id) === how) return;
  ended.set(db, people);
  if (how) people.set(id, how);
  else people.delete(id);
  emitChange();
}

/**
 * Brings what others opened to the user (ADR-0075 §2). No request when nobody did.
 * One at a time per database; a call during it adds one more pass. Never rejects: the next sync retries.
 * A failure stays shown until a load succeeds: a background try must not make it blink.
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
      const open = people.filter(
        (p) => p.sharesWithMe.recipes || p.sharesWithMe.fridge,
      );
      for (const id of [...(ended.get(db)?.keys() ?? [])])
        if (!open.some((p) => p.id === id)) setEnded(db, id);
      for (const p of open) {
        // One person's failure does not stop the others.
        try {
          await pullPerson(db, p.id);
          setEnded(db, p.id);
        } catch (err) {
          if (isClosed(err)) setEnded(db, p.id, 'closed');
          // With one more pass ahead it is not the last word: «Try again» keeps showing the load.
          else if (!state.again) setEnded(db, p.id, 'failed');
        }
      }
    }
  } catch {
    // The database was closed by a user switch.
  } finally {
    running.delete(db);
  }
}

/** «Try again»: shows the load at once, even while a background one is running. */
export function retryShared(db: Db) {
  for (const id of [...(ended.get(db)?.keys() ?? [])]) setEnded(db, id);
  return pullShared(db);
}

const isClosed = (err: unknown) =>
  err instanceof ApiError && err.code === 'not_found';

/** One request for the open parts, again while a part has more or was changed meanwhile. */
async function pullPerson(db: Db, id: number) {
  for (;;) {
    const people = ((await db.get('kv', 'people')) ?? []) as Person[];
    const open = people.find((p) => p.id === id)?.sharesWithMe;
    if (!open?.recipes && !open?.fridge) return;
    const cursor = (await cursorsOf(kvOf(db)))[id] ?? 0;
    const read = (await readsOf(kvOf(db)))[id];
    const query = [
      open.recipes && `recipes=${cursor}`,
      open.fridge && `fridge=${read?.cursor ?? 0}`,
    ].filter(Boolean);
    let page: SharedResponse;
    try {
      page = await api(
        `/api/people/${id}/shared?${query.join('&')}`,
        z.custom<SharedResponse>(),
        { userId: userIdOf(db) },
      );
    } catch (err) {
      // Closed or removed; the list of people comes with the sync.
      if (isClosed(err)) await forget(db, id, ['recipes', 'fridge']);
      throw err;
    }
    // A part asked for and not answered was closed meanwhile (ADR-0081 §1).
    const gone = (['recipes', 'fridge'] as const).filter(
      (part) => open[part] && !page[part],
    );
    if (gone.length) await forget(db, id, gone);
    const more =
      !!page.recipes && (await storeRecipes(db, id, cursor, page.recipes));
    const stale =
      !!page.fridge && (await storeFridge(db, id, read, page.fridge));
    if (!more && !stale) return;
  }
}

/** This person's fridge as it is on the server now; throws when it could not be read or is closed. */
export async function readFridge(db: Db, id: number) {
  await pullPerson(db, id);
  if (!(await readsOf(kvOf(db)))[id]) throw new ApiError(404, 'not_found');
  return db.getAll('sharedFridge', ofPerson(id));
}

/** Whether this person's recipe is still open, by the server; throws when it could not be asked. */
export async function readRecipe(db: Db, personId: number, id: number) {
  await pullPerson(db, personId).catch((err: unknown) => {
    // All access is closed: an answer too, `pullPerson` has dropped the local copy.
    if (!isClosed(err)) throw err;
  });
  return !!(await db.get('sharedRecipes', [personId, id]));
}

async function forget(db: Db, id: number, parts: Part[]) {
  const tx = begin(db);
  const people = ((await tx.objectStore('kv').get('people')) ?? []) as Person[];
  const closed = Object.fromEntries(parts.map((part) => [part, false]));
  const dropped = await dropClosed(
    tx,
    people.map((p) =>
      p.id === id
        ? { ...p, sharesWithMe: { ...p.sharesWithMe, ...closed } }
        : p,
    ),
  );
  await tx.done;
  if (dropped) emitChange();
}

const isOpen = async (tx: SharedTx, id: number, part: Part) =>
  (((await tx.objectStore('kv').get('people')) ?? []) as Person[]).some(
    (p) => p.id === id && p.sharesWithMe[part],
  );

/** One page with its cursor, one transaction. True: ask again, for the next page or from the start. */
async function storeRecipes(
  db: Db,
  id: number,
  sent: number,
  page: SharedRecipes,
) {
  const tx = begin(db);
  const kv = tx.objectStore('kv');
  // Closed while the answer was on its way: it must not bring the recipes back.
  if (!(await isOpen(tx, id, 'recipes'))) return false;
  const cursors = await cursorsOf(kv);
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
  // By `ids`, not by `gone`: a check may have come before its recipe did.
  const checks = await dropPersonChecks(
    tx,
    (c) => c.personId === id && !ids.has(c.recipeId),
  );
  await kv.put({ ...cursors, [id]: page.cursor }, 'sharedCursors');
  await tx.done;
  if (page.changed.length || gone.length || checks) emitChange();
  return page.more;
}

/** The fridge part, the same way. True: closed and opened again, or edited here since it was asked for. */
async function storeFridge(
  db: Db,
  id: number,
  sent: FridgeRead | undefined,
  page: SharedFridge,
) {
  const tx = begin(db);
  const kv = tx.objectStore('kv');
  if (!(await isOpen(tx, id, 'fridge'))) return false;
  const reads = await readsOf(kv);
  const now = reads[id];
  if (now?.cursor !== sent?.cursor || now?.edits !== sent?.edits) return true;
  const items = tx.objectStore('sharedFridge');
  const cursor = sent?.cursor ?? 0;
  // Everything there is, not the changes (ADR-0081 §2).
  const full = cursor === 0 || page.cursor < cursor;
  if (full) await items.delete(ofPerson(id));
  for (const item of page.items)
    await (item.deletedAt
      ? items.delete([id, item.id])
      : items.put({ ...item, personId: id }));
  const ready = tx.objectStore('sharedReady');
  const dishes = page.ready.map((dish) => ({ ...dish, personId: id }));
  const before = await ready.getAll(ofPerson(id));
  await ready.delete(ofPerson(id));
  for (const dish of dishes) await ready.put(dish);
  const read = { cursor: page.cursor, edits: now?.edits ?? 0, at: Date.now() };
  await kv.put({ ...reads, [id]: read }, 'fridgeReads');
  await tx.done;
  if (
    full ||
    page.items.length ||
    JSON.stringify(before) !== JSON.stringify(dishes)
  )
    emitChange();
  return false;
}

/**
 * The server's answer to a write in this person's fridge. Dropped when the access was closed
 * meanwhile, when a later read has it already, and when it is about an item removed here since
 * (`edit`: it changes an item, so there has to be one). The caller emits the change.
 */
export async function storeSharedItem(
  db: Db,
  id: number,
  item: FridgeItem,
  edit = false,
) {
  const tx = begin(db);
  const kv = tx.objectStore('kv');
  const reads = await readsOf(kv);
  const read = reads[id];
  if (!read || !(await isOpen(tx, id, 'fridge'))) return;
  await kv.put(
    { ...reads, [id]: { ...read, edits: read.edits + 1 } },
    'fridgeReads',
  );
  const items = tx.objectStore('sharedFridge');
  const rev = item.fridgeRev ?? 0;
  const stored = await items.get([id, item.id]);
  if (item.deletedAt) await items.delete([id, item.id]);
  else if (
    rev > read.cursor &&
    (stored ? rev >= (stored.fridgeRev ?? 0) : !edit)
  )
    await items.put({ ...item, personId: id });
  await tx.done;
}

/** The server's answer to a write to a cooked dish in this person's fridge, the same way. */
export async function storeSharedReady(db: Db, id: number, dish: ReadyDish) {
  const tx = begin(db);
  const kv = tx.objectStore('kv');
  const reads = await readsOf(kv);
  const read = reads[id];
  if (!read || !(await isOpen(tx, id, 'fridge'))) return;
  await kv.put(
    { ...reads, [id]: { ...read, edits: read.edits + 1 } },
    'fridgeReads',
  );
  await tx.objectStore('sharedReady').put({ ...dish, personId: id });
  await tx.done;
}

/** An item removed from this person's fridge. */
export async function dropSharedItem(db: Db, id: number, itemId: number) {
  const tx = begin(db);
  const kv = tx.objectStore('kv');
  const reads = await readsOf(kv);
  const read = reads[id];
  if (read)
    await kv.put(
      { ...reads, [id]: { ...read, edits: read.edits + 1 } },
      'fridgeReads',
    );
  await tx.objectStore('sharedFridge').delete([id, itemId]);
  await tx.done;
}
