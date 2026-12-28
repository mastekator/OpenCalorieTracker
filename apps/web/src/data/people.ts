import type { Person } from '@oct/shared';
import { allowRecipeChecks } from '../api/people';
import { ApiError } from '../api/client';
import { emitChange } from './changes';
import type { Db } from './db';
import { dropClosed, SHARED_STORES } from './shared';
import { pullFresh } from './sync';

/**
 * Puts the server's answer into the stored list at once, so a switch or a removed person never waits
 * for the sync; then pulls the whole list, which wins (ADR-0072 §4). `person: null` removes.
 */
export async function storePerson(db: Db, id: number, person: Person | null) {
  const tx = db.transaction([...SHARED_STORES], 'readwrite');
  const kv = tx.objectStore('kv');
  const list = ((await kv.get('people')) as Person[] | undefined) ?? [];
  const next = person
    ? list.some((p) => p.id === id)
      ? list.map((p) => (p.id === id ? person : p))
      : [...list, person]
    : list.filter((p) => p.id !== id);
  await kv.put(next, 'people');
  await dropClosed(tx, next);
  await tx.done;
  emitChange();
  void pullFresh(db).catch(() => {}); // the next sync brings the list
}

/**
 * Answers for each of `ids` whether they may check the user's recipes (ADR-0078 §6); true if any may
 * now. Throws when some answer did not get through: a second call sends only what is left.
 */
export async function answerRecipeChecks(db: Db, ids: number[], on: boolean) {
  const people = ((await db.get('kv', 'people')) as Person[] | undefined) ?? [];
  const left = people.filter(
    (p) =>
      ids.includes(p.id) &&
      p.shares.recipes &&
      p.shares.recipeChecks !== true &&
      p.shares.recipeChecks !== on,
  );
  // All sent before any is stored: the sync after that must not bring back a list without the rest.
  const results = await Promise.allSettled(
    left.map((p) => allowRecipeChecks(p.id, on)),
  );
  let failed: unknown;
  let settled = false;
  for (const [i, r] of results.entries()) {
    if (r.status === 'fulfilled') await storePerson(db, left[i]!.id, r.value);
    // Answered on another device, closed or no longer connected: nothing to answer any more.
    else if (
      r.reason instanceof ApiError &&
      (r.reason.status === 400 || r.reason.status === 404)
    )
      settled = true;
    else failed ??= r.reason;
  }
  if (settled) await pullFresh(db).catch(() => {});
  if (failed) throw failed;
  const now = ((await db.get('kv', 'people')) as Person[] | undefined) ?? [];
  return now.some((p) => ids.includes(p.id) && p.shares.recipeChecks === true);
}
