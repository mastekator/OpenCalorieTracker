import {
  entryDay,
  uuid,
  type MealInput,
  type DishItemInput,
  type MealType,
} from '@oct/shared';
import { apiFetch } from '../../api/client';
import type { Db } from '../../data/db';
import { createMeal } from '../../data/outbox';
import { THUMBS_CACHE, thumbUrl } from '../../data/thumbs';

/** A new meal of one recipe portion eaten at `at`, as the edit screen builds it. */
export function portionMeal(
  item: DishItemInput,
  mealType: MealType,
  at: Date,
): MealInput {
  // East-positive, the offset at that moment (DST).
  const tzOffsetMin = -at.getTimezoneOffset();
  return {
    clientId: uuid(),
    eatenAt: at.toISOString(),
    tzOffsetMin,
    localDate: entryDay(at, tzOffsetMin, 'today'),
    mealType,
    items: [item],
  };
}

/**
 * The recipe photo as a Blob for the meal's own copy: one owner per photo (409
 * photo_in_use), so the diary entry outlives the recipe's photo. Full size, else the
 * cached preview offline, else none — the portion is saved either way. `personId`: another
 * person's recipe; its photo is never cached.
 */
export async function recipePhoto(
  photoId: string,
  personId?: number,
): Promise<Blob | undefined> {
  try {
    const res = await apiFetch(thumbUrl(photoId, 'full', personId), {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) return await res.blob();
  } catch {
    // offline or slow: try the preview below
  }
  try {
    if (typeof caches === 'undefined') return;
    const hit = await caches.match(thumbUrl(photoId, undefined, personId), {
      cacheName: THUMBS_CACHE,
    });
    return hit ? await hit.blob() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * «Log to dinner» from the recipe card or «Done!»: through the outbox, so it works offline.
 * Resolves to the meal's client id, for «Undo».
 */
export async function logPortion(
  db: Db,
  item: DishItemInput,
  when: { mealType: MealType; at: Date },
  photoId?: string | null,
  personId?: number,
) {
  const meal = portionMeal(item, when.mealType, when.at);
  await createMeal(
    db,
    // The tap; the queue sends this very value later (ADR-0032 §2).
    { ...meal, loggedAt: new Date().toISOString() },
    photoId ? await recipePhoto(photoId, personId) : undefined,
  );
  return meal.clientId;
}
