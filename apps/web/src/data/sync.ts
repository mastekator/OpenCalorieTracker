import { z } from 'zod';
import type { IDBPTransaction, StoreNames } from 'idb';
import {
  hasDiet,
  type CheckinExplanation,
  type ProfileResponse,
  type StoredAward,
  type SyncResponse,
} from '@oct/shared';
import { api } from '../api/client';
import { emitChange } from './changes';
import { userIdOf, type Choices, type Db, type OctDb } from './db';
import { dropClosed, pullShared } from './shared';

// Our own server: trust the shape, no full Meal schema on the client.
const syncResponse = z.custom<SyncResponse>();

/** As on the server, an award is never taken back: the earlier day and `seen` win (ADR-0032 §3). */
export const mergeAward = (
  old: StoredAward | undefined,
  a: StoredAward,
): StoredAward => ({
  key: a.key,
  earnedOn: old && old.earnedOn < a.earnedOn ? old.earnedOn : a.earnedOn,
  seen: !!old?.seen || a.seen,
});

const running = new WeakMap<Db, Promise<void>>();

/**
 * Brings the local copy up to date with `GET /api/sync` (ADR-0011 §3).
 * One pull per database at a time: a second call gets the running one.
 */
export function pull(db: Db): Promise<void> {
  let p = running.get(db);
  if (!p) {
    p = pullPages(db).finally(() => running.delete(db));
    running.set(db, p);
  }
  return p;
}

/** A pull that starts after this call: one already running may have read the server before its last write. */
export async function pullFresh(db: Db) {
  await running.get(db)?.catch(() => {});
  await pull(db);
}

async function pullPages(db: Db) {
  // A client from before the awards stores has rev > 0 and empty stores: one pull from 0 fills them (ADR-0032 §4).
  const full = !(await db.get('kv', 'fullSyncAt'));
  let first = full;
  let since = full ? 0 : (((await db.get('kv', 'rev')) as number) ?? 0);
  for (;;) {
    const page = await api(`/api/sync?since=${since}`, syncResponse, {
      userId: userIdOf(db),
    });
    await apply(db, page, { fullStart: first, fullDone: full && !page.more });
    first = false;
    // Nothing new: the screens are not re-read, an open app asks every 45 seconds. Each change moves `rev`.
    if (full || page.rev !== since) emitChange();
    if (!page.more) {
      void pullShared(db); // in the background: a saved meal does not wait for it
      return;
    }
    since = page.rev;
  }
}

/** One page, one transaction: a broken pull never leaves `rev` ahead of the data. */
async function apply(
  db: Db,
  page: SyncResponse,
  { fullStart, fullDone }: { fullStart: boolean; fullDone: boolean },
) {
  const tx = db.transaction(
    [
      'meals',
      'outbox',
      'kv',
      'weighings',
      'recipes',
      'recipeChecks',
      'awards',
      'challengeMonths',
      'drinks',
      'drinkEntries',
      'waterGoals',
      'readyDishes',
      'fridgeItems',
      'energyDays',
      'supplements',
      'supplementDoses',
      'splits',
      'sharedRecipes',
      'sharedFridge',
      'sharedReady',
    ],
    'readwrite',
  );
  const meals = tx.objectStore('meals');
  const kv = tx.objectStore('kv');
  const outbox = tx.objectStore('outbox');
  const pending = outbox.index('clientId');
  const parked = async (clientId: string) =>
    (await pending.getAll(clientId)).find((o) => o.conflict);
  for (const meal of page.meals) {
    const op = await parked(meal.clientId);
    // A parked edit is compared with the newest version there (ADR-0022 §3).
    if (op)
      await outbox.put({ ...op, conflict: { kind: 'edit', theirs: meal } });
    // A local unsent change wins over the server copy until it is sent (OCT-77).
    else if (!(await pending.count(meal.clientId))) await meals.put(meal);
  }
  for (const clientId of page.deletedMealClientIds) {
    const op = await parked(clientId);
    // A parked edit keeps its local copy: the user may restore it.
    if (op)
      await outbox.put({
        ...op,
        conflict: { kind: 'deleted', deletedAt: Date.now() },
      });
    // Otherwise deletion beats a local edit.
    else await meals.delete(clientId);
  }
  if (page.settings && !(await settingsQueued(pending)))
    await kv.put(page.settings, 'settings');
  // The whole list each time, an empty one too: whoever is gone from it is gone here (ADR-0072 §4).
  if (page.people) await kv.put(page.people, 'people');
  const splits = tx.objectStore('splits');
  // The server does not tell about removed rows. With the first page, not before the request: offline they stay.
  if (fullStart) await splits.clear();
  for (const split of page.splits ?? []) await splits.put(split);
  if (page.offers) await kv.put(page.offers, 'offers');
  // A save answered while this page was in flight is newer: keep it.
  const profile = (await kv.get('profile')) as ProfileResponse | undefined;
  if (page.profile && !(profile && profile.rev > page.profile.rev))
    await kv.put(page.profile, 'profile');
  // A POST or GET answer stored while this page was in flight may be newer.
  const explanation = page.checkinExplanation;
  const kept = (await kv.get('checkinExplanation')) as
    CheckinExplanation | undefined;
  if (explanation && !(kept && kept.updatedAt > explanation.updatedAt))
    await kv.put(explanation, 'checkinExplanation');
  const weighings = tx.objectStore('weighings');
  for (const { weightKg, ...w } of page.weighings ?? [])
    if (await pending.count(`weighing:${w.date}`)) continue;
    else if (weightKg === null) await weighings.delete(w.date);
    else await weighings.put({ ...w, weightKg });
  // The server's profile does not know the queued weighings yet.
  if (await weighingsQueued(pending)) await followLatest(tx);
  if (page.illustrationChoices) {
    const choices = { ...((await kv.get('choices')) as Choices | undefined) };
    for (const { nameKey, illustration } of page.illustrationChoices)
      if (await pending.count(`choice:${nameKey}`)) continue;
      else if (illustration) choices[nameKey] = illustration;
      else delete choices[nameKey];
    await kv.put(choices, 'choices');
  }
  const recipes = tx.objectStore('recipes');
  for (const recipe of page.recipes ?? []) await recipes.put(recipe);
  const checks = tx.objectStore('recipeChecks');
  // No tombstones here either (ADR-0078 §5).
  if (fullStart) await checks.clear();
  for (const check of page.recipeChecks ?? []) {
    // An answer stored while this page was in flight is newer: keep it.
    const kept = await checks.get(check.recipeId);
    if (!(kept && kept.checkedAt > check.checkedAt)) await checks.put(check);
  }
  for (const id of page.deletedRecipeIds ?? []) {
    await recipes.delete(id);
    await checks.delete(id);
  }
  // After the checks of this page. Not on a page without people: theirs may still be on the way.
  if (page.people) await dropClosed(tx, page.people);
  // By the profile that stayed; before it came, a profile without a diet may just be an old one.
  if (page.profile || !page.more)
    await dropChecks(checks, await kv.get('profile'));
  const ready = tx.objectStore('readyDishes');
  for (const dish of page.readyDishes ?? []) await ready.put(dish);
  const fridge = tx.objectStore('fridgeItems');
  for (const item of page.fridgeItems ?? [])
    await (item.deletedAt ? fridge.delete(item.id) : fridge.put(item));
  // Read-only here: no outbox to wait for (ADR-0048 §7).
  const energy = tx.objectStore('energyDays');
  for (const { date, activeKcal, final, updatedAt } of page.energyDays ?? [])
    await (activeKcal === null
      ? energy.delete(date)
      : energy.put({ date, activeKcal, final, updatedAt }));
  // Merged, not skipped while a putAwards is queued: the merge is idempotent (ADR-0032 §3).
  const awards = tx.objectStore('awards');
  for (const award of page.awards ?? [])
    await awards.put(mergeAward(await awards.get(award.key), award));
  for (const month of page.challengeMonths ?? [])
    if (!(await pending.count(`challenge:${month.month}`)))
      await tx.objectStore('challengeMonths').put(month);
  const drinks = tx.objectStore('drinks');
  for (const d of page.drinks ?? [])
    await (d.deleted ? drinks.delete(d.id) : drinks.put(d));
  const entries = tx.objectStore('drinkEntries');
  for (const e of page.drinkEntries ?? [])
    if (await pending.count(`drink:${e.clientId}`)) continue;
    else await (e.deleted ? entries.delete(e.clientId) : entries.put(e));
  const goals = tx.objectStore('waterGoals');
  for (const g of page.waterGoals ?? []) await goals.put(g);
  const supplements = tx.objectStore('supplements');
  const doses = tx.objectStore('supplementDoses');
  for (const sp of page.supplements ?? []) await supplements.put(sp);
  for (const d of page.supplementDoses ?? [])
    if (await pending.count(`dose:${d.clientId}`)) continue;
    else await (d.deleted ? doses.delete(d.clientId) : doses.put(d));
  // A deleted supplement takes its doses along (ADR-0025 §4), queued ones included: the server drops them.
  for (const id of page.deletedSupplementIds ?? []) {
    await supplements.delete(id);
    for (const d of await doses.getAll())
      if (d.supplementId === id) await doses.delete(d.clientId);
  }
  await kv.put(page.rev, 'rev');
  await kv.put(Date.now(), 'pulledAt');
  if (fullDone) await kv.put(Date.now(), 'fullSyncAt');
  await tx.done;
}

/** A queued settings or photo retention change wins over the server copy until it is sent. */
export const settingsQueued = async (pending: {
  count(clientId: string): Promise<number>;
}) =>
  (await pending.count('settings')) + (await pending.count('photoRetention')) >
  0;

/** Any weighing op in the queue, refused ones included: their local copy stays. */
export const weighingsQueued = async (pending: {
  count(query: IDBKeyRange): Promise<number>;
}) =>
  (await pending.count(IDBKeyRange.bound('weighing:', 'weighing:\uffff'))) > 0;

/**
 * The profile weight follows the latest local weighing, so the norm changes at once (ADR-0016 §4).
 * `rev` stays: a newer server profile still wins a pull. Without weighings or a stored profile: as is.
 */
export async function followLatest<S extends StoreNames<OctDb>[]>(
  anyTx: IDBPTransaction<OctDb, S, 'readwrite'>,
) {
  // idb types a transaction by its exact store list; callers all include these two.
  const tx = anyTx as unknown as IDBPTransaction<
    OctDb,
    ('weighings' | 'kv')[],
    'readwrite'
  >;
  const latest = (await tx.objectStore('weighings').openCursor(null, 'prev'))
    ?.value;
  const kv = tx.objectStore('kv');
  const p = (await kv.get('profile')) as ProfileResponse | undefined;
  if (!latest || !p || p.profile.weightKg === latest.weightKg) return;
  await kv.put(
    { ...p, profile: { ...p.profile, weightKg: latest.weightKg } },
    'profile',
  );
}

/** No restrictions left: the checks go too, their snapshots tell what the diet was (ADR-0078 §2). */
export async function dropChecks(
  checks: { clear(): Promise<void> },
  profile: unknown,
) {
  const diet = (profile as ProfileResponse | undefined)?.diet;
  if (diet && !hasDiet(diet)) await checks.clear();
}

/** The answer of a profile save (or an applied goal) into the local copy: every screen re-reads the norm. */
export async function storeProfile(db: Db, profile: ProfileResponse) {
  const tx = db.transaction(['kv', 'recipeChecks'], 'readwrite');
  await tx.objectStore('kv').put(profile, 'profile');
  await dropChecks(tx.objectStore('recipeChecks'), profile);
  await tx.done;
  emitChange();
  // A new weight writes today's weighing on the server (AC-9.10): fetch it, don't wait for the network.
  // shortcut: a pull already running is reused and may miss that weighing; the next pull brings it.
  void pull(db).catch(() => {});
  return profile;
}
