import type { Meal, Offer } from '@oct/shared';
import { emitChange } from './changes';
import type { Db } from './db';
import { pullFresh } from './sync';

/** Takes an answered offer off the stored list and puts the meal it made into the diary at once; a sync follows. */
export async function settleOffer(db: Db, id: number, meal?: Meal) {
  const tx = db.transaction(['kv', 'meals', 'outbox'], 'readwrite');
  const kv = tx.objectStore('kv');
  const list = ((await kv.get('offers')) as Offer[] | undefined) ?? [];
  await kv.put(
    list.filter((o) => o.id !== id),
    'offers',
  );
  // An unsent edit wins over the server's copy, as in a sync.
  if (
    meal &&
    !(await tx.objectStore('outbox').index('clientId').count(meal.clientId))
  )
    await tx.objectStore('meals').put(meal);
  await tx.done;
  emitChange();
  void pullFresh(db).catch(() => {}); // the next sync brings the rest
}
