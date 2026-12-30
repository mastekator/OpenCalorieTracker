import type { Database } from 'better-sqlite3';
import {
  isIllustrationId,
  mayContainSchema,
  microsSchema,
  resolveParts,
  scaleMicros,
  type AnsweredSource,
  type MayContain,
  type Meal,
  type MealItem,
  type Micros,
} from '@oct/shared';
import { CHOICE_JOIN, resolveIllustration } from '../illustrations/routes.js';
import { whoFor } from '../people/links.js';

export interface MealRow {
  id: number;
  user_id: number;
  client_id: string;
  eaten_at: number;
  tz_offset_min: number;
  local_date: string;
  meal_type: Meal['mealType'];
  photo_id: string | null;
  photo_full: number;
  photo_expires_at: number | null;
  recalc_offer: number;
  edited_at: number | null;
  created_at: number;
  edit_rev: number;
  recognized: number;
  ai_source: AnsweredSource | null;
  logged_at: number | null;
  by_assistant: number;
  split: number;
  received: number;
  from_user: number | null;
  from_name: string | null;
}

/** A dish before the picture of its whole is known. */
type StoredItem = Omit<MealItem, 'partOf'> &
  Pick<Parameters<typeof resolveParts>[0][number], 'partOf'>;

/** Meals matching `where` (over `meals m`) in `order`: one query for meals, one for their dishes. */
export function selectMeals(
  db: Database,
  where: string,
  order: string,
  ...params: unknown[]
) {
  const rows = db
    .prepare(`SELECT * FROM meals m WHERE ${where} ORDER BY ${order}`)
    .all(...params) as MealRow[];
  const items = new Map<number, StoredItem[]>();
  for (const {
    mealId,
    manual,
    mayContain,
    micros,
    partId,
    partName,
    partPicked,
    partRemembered,
    ...i
  } of db
    .prepare(
      `SELECT i.meal_id AS mealId, i.name, i.grams, i.unit, i.kcal, i.protein_g AS proteinG,
         i.fat_g AS fatG, i.carbs_g AS carbsG, i.source, i.ai_provider AS aiProvider,
         i.ai_model AS aiModel, i.confidence, i.ai_grams AS aiGrams, i.may_contain AS mayContain, i.micros, i.recipe_id AS recipeId, i.ready_dish_id AS readyDishId, i.given_g AS givenG, i.barcode, i.food_id AS foodId, i.illustration IS NOT NULL AS manual,
         COALESCE(i.illustration, c.illustration) AS illustration,
         i.part_of_id AS partId, i.part_of_name AS partName, i.part_of_illustration AS partPicked,
         w.illustration AS partRemembered
       FROM meal_items i JOIN meals m ON m.id = i.meal_id ${CHOICE_JOIN}
       LEFT JOIN illustration_choices w ON w.user_id = m.user_id AND w.name_key = i.part_of_key
       WHERE ${where} ORDER BY i.meal_id, i.position`,
    )
    .all(...params) as (Omit<
    MealItem,
    'illustration' | 'mayContain' | 'micros' | 'partOf'
  > & {
    mealId: number;
    mayContain: string | null;
    micros: string | null;
    manual: number;
    illustration: string | null;
    partId: string | null;
    partName: string | null;
    partPicked: string | null;
    partRemembered: string | null;
  })[]) {
    const list = items.get(mealId) ?? [];
    list.push({
      ...i,
      mayContain: parseMayContain(mayContain),
      micros: parseMicros(micros),
      illustration:
        i.source === 'quick'
          ? 'quick'
          : resolveIllustration(i.illustration, i.name),
      illustrationManual: !!manual,
      partOf:
        partId === null || partName === null
          ? null
          : {
              id: partId,
              name: partName,
              // A picture no longer in the set reads as not chosen.
              illustration: isIllustrationId(partPicked) ? partPicked : null,
              remembered: isIllustrationId(partRemembered)
                ? partRemembered
                : null,
            },
    });
    items.set(mealId, list);
  }
  return rows.map((m): Meal => {
    const list = resolveParts(items.get(m.id) ?? []);
    const sum = (k: 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
      list.reduce((s, i) => s + i[k], 0);
    return {
      id: m.id,
      clientId: m.client_id,
      eatenAt: new Date(m.eaten_at).toISOString(),
      tzOffsetMin: m.tz_offset_min,
      localDate: m.local_date,
      mealType: m.meal_type,
      photo: m.photo_id ? { id: m.photo_id, full: !!m.photo_full } : null,
      recalcOffer: !!m.recalc_offer,
      items: list,
      kcal: sum('kcal'),
      proteinG: sum('proteinG'),
      fatG: sum('fatG'),
      carbsG: sum('carbsG'),
      editRev: m.edit_rev,
      // A meal never edited since it was created has no edited_at.
      editedAt: m.edited_at ?? m.created_at,
      recognized: !!m.recognized,
      aiSource: m.ai_source,
      loggedAt: new Date(m.logged_at ?? m.created_at).toISOString(),
      byAssistant: !!m.by_assistant,
      split: !!m.split,
      from: m.received ? readFrom(db, m) : null,
    };
  });
}

/** The sender's account id stays on the server: the app gets the user's own link (ADR-0094 §3). */
function readFrom(db: Database, m: MealRow): Meal['from'] {
  const who = whoFor(db, m.user_id)(m.from_user);
  return { name: m.from_name, personId: who === 'me' ? null : who };
}

export const readMeal = (db: Database, id: number) =>
  selectMeals(db, 'm.id = ?', 'm.id', id)[0]!;

/** The user's meals with `local_date` in `from..to` inclusive, by `eaten_at`. */
export const readMeals = (
  db: Database,
  userId: number,
  from: string,
  to: string,
) =>
  selectMeals(
    db,
    'm.user_id = ? AND m.local_date BETWEEN ? AND ?',
    'm.eaten_at, m.id',
    userId,
    from,
    to,
  );

/** The user's meals with `rev` in `(since, upTo]`, by `rev` (ADR-0011 §3). */
export const readMealsByRev = (
  db: Database,
  userId: number,
  since: number,
  upTo: number,
) =>
  selectMeals(
    db,
    'm.user_id = ? AND m.rev > ? AND m.rev <= ?',
    'm.rev',
    userId,
    since,
    upTo,
  );

/** A broken stored mark reads as none rather than failing the whole day. */
function parseMayContain(json: string | null): MayContain | null {
  if (json === null) return null;
  try {
    return mayContainSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

/** JSON for a `micros` column: nothing known stores NULL, a `known` entry without its value is dropped. */
export function storedMicros(m: Micros | null | undefined) {
  const kept = scaleMicros(m, (v) => v);
  return kept ? JSON.stringify(kept) : null;
}

/** Same as the mark: a broken snapshot reads as unknown. */
export function parseMicros(json: string | null): Micros | null {
  if (json === null) return null;
  try {
    return microsSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}
