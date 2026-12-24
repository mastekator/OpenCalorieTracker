import type { Person } from '@oct/shared';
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
