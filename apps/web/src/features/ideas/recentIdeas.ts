import { addDays, nameKey, type MealIdea, type MealType } from '@oct/shared';
import type { Db } from '../../data/db';

/** An AI idea shown on this device: the name, the meal and the local day (ADR-0080 §1). */
export type RecentIdea = { name: string; mealType: MealType; date: string };

const KEEP_DAYS = 14;
/** Server limits of `recent` (mealIdeasRequestSchema). */
const RECENT_MAX = 60;
const NAME_MAX = 80;

const alive = (rows: RecentIdea[], today: string) =>
  rows.filter((r) => r.date >= addDays(today, -KEEP_DAYS));

/** Names to send: this meal first, newer first, without what this meal was already offered today. */
export function recentNames(
  rows: readonly RecentIdea[],
  mealType: MealType,
  today: string,
): string[] {
  const seen = new Set(
    rows
      .filter((r) => r.mealType === mealType && r.date === today)
      .map((r) => nameKey(r.name)),
  );
  // Later rows were saved later: reversed, so the stable sort keeps newer first within a day.
  const newest = [...rows]
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  return [
    ...newest.filter((r) => r.mealType === mealType),
    ...newest.filter((r) => r.mealType !== mealType),
  ]
    .filter(({ name }) => {
      const key = nameKey(name);
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, RECENT_MAX)
    .map((r) => r.name);
}

/** Drops the expired rows, then `add`s; one transaction, so two tabs don't lose each other's rows. */
async function update(
  db: Db,
  today: string,
  add: (rows: RecentIdea[]) => RecentIdea[] = (rows) => rows,
) {
  const tx = db.transaction('kv', 'readwrite');
  const stored = ((await tx.store.get('recentIdeas')) ?? []) as RecentIdea[];
  const kept = alive(stored, today);
  const rows = add(kept);
  if (rows !== kept || kept.length < stored.length)
    await tx.store.put(rows, 'recentIdeas');
  await tx.done;
  return rows;
}

/** The names for `recent`; none when the database fails: the ideas work without them. */
export const readRecent = (db: Db, mealType: MealType, today: string) =>
  update(db, today).then(
    (rows) => recentNames(rows, mealType, today),
    () => [],
  );

/** Remembers the ideas just shown: one row per name and meal, with the last day. Never fails. */
export const saveRecent = (
  db: Db,
  ideas: readonly Pick<MealIdea, 'name'>[],
  mealType: MealType,
  today: string,
) => {
  const added = ideas.map((i) => ({
    name: i.name.slice(0, NAME_MAX),
    mealType,
    date: today,
  }));
  const keys = new Set(added.map((r) => nameKey(r.name)));
  return update(db, today, (rows) => [
    ...rows.filter(
      (r) => r.mealType !== mealType || !keys.has(nameKey(r.name)),
    ),
    ...added,
  ]).then(
    () => {},
    () => {},
  );
};
