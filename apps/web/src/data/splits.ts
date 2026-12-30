import type { SplitResult, SplitsRestoreResult } from '@oct/shared';
import { ApiError } from '../api/client';
import { emitChange } from './changes';
import type { Db } from './db';
import { flush, mealStatus } from './outbox';
import { pullFresh } from './sync';

/** The meal's own edits are not on the server: refused, in conflict or still in the queue (AC-G.2). */
export class MealNotSent extends Error {}

/** The meal as the server has it, once its queued edits are sent; `MealNotSent` when they are not. */
export async function sentMeal(db: Db, clientId: string) {
  if ((await mealStatus(db, clientId)) !== 'synced') {
    await flush(db).catch(() => {});
    if ((await mealStatus(db, clientId)) !== 'synced') throw new MealNotSent();
  }
  const meal = await db.get('meals', clientId);
  if (!meal) throw new MealNotSent();
  return meal;
}

/**
 * Runs a request about offers and puts its answer, the offers and the meal, into the local copy at
 * once; a sync follows. A refusal means the local copy is behind: it is brought up to date first, so
 * the screen shows what is true along with the reason.
 */
export async function withSplit<R extends SplitResult | SplitsRestoreResult>(
  db: Db,
  request: Promise<R>,
) {
  let result: R;
  try {
    result = await request;
  } catch (err) {
    const pulled = pullFresh(db).catch(() => {});
    // No answer: the split may have gone through, but there is no point in waiting for the network.
    if (err instanceof ApiError && err.status) await pulled;
    throw err;
  }
  const { meal } = result;
  const splits = 'splits' in result ? result.splits : [result.split];
  const tx = db.transaction(['splits', 'meals', 'outbox'], 'readwrite');
  for (const split of splits) await tx.objectStore('splits').put(split);
  // An unsent edit wins over the server's copy, as in a sync.
  if (
    meal &&
    !(await tx.objectStore('outbox').index('clientId').count(meal.clientId))
  )
    await tx.objectStore('meals').put(meal);
  await tx.done;
  emitChange();
  void pullFresh(db).catch(() => {}); // the next sync brings the rest
  return result;
}
