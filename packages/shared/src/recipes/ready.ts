import { z } from 'zod';
import { whoSchema } from '../people.js';
import { microsSchema } from '../micros/micros.js';
import { clientIdSchema } from '../fridge/fridge.js';
import { COOKED_G_MAX } from './recipes.js';

/** A cooked dish kept as leftovers (ADR-0047 §2): a snapshot of the recipe at cooking time. */
export const readyDishSchema = z.object({
  id: z.number().int(),
  /** Null once the recipe is deleted or no longer visible to the user; the dish stays. */
  recipeId: z.number().int().nullable(),
  name: z.string(),
  per100: z.object({
    kcal: z.number(),
    proteinG: z.number(),
    fatG: z.number(),
    carbsG: z.number(),
    /** Absent for dishes cooked before micros were kept, or without them. */
    micros: microsSchema.optional(),
  }),
  /** Null: the recipe had no servings. */
  servingG: z.number().nullable(),
  /** Grams in the pot for this user: cooked and corrected, minus what others took (ADR-0075 §5). */
  poolG: z.number(),
  cookedAt: z.iso.datetime(),
  discardedAt: z.iso.datetime().nullable(),
  /** Absent only on a dish stored on the device before there was one. */
  addedBy: whoSchema.optional(),
});
export type ReadyDish = z.infer<typeof readyDishSchema>;

/** `POST /api/ready-dishes` (ADR-0047 §3). */
export const readyDishInputSchema = z.object({
  recipeId: z.number().int().positive(),
  /** Whose recipe it is: the user's own link id, as in `Person`; omitted = the user's (ADR-0075 §3). */
  recipePersonId: z.number().int().positive().optional(),
  cookedG: z.number().positive().max(COOKED_G_MAX),
  clientId: clientIdSchema.optional(),
});
export type ReadyDishInput = z.infer<typeof readyDishInputSchema>;

/** `PATCH /api/ready-dishes/:id`: exactly one of the two. */
export const readyDishPatchSchema = z.union([
  z.strictObject({
    leftG: z.number().min(0).max(COOKED_G_MAX),
    /** `poolG` the edit started from: 409 `fridge_conflict` with the current dish if it differs. */
    basePoolG: z.number().min(0).optional(),
  }),
  z.strictObject({ discarded: z.boolean() }),
]);
export type ReadyDishPatch = z.infer<typeof readyDishPatchSchema>;

/** Grams left: the pool − the user's own grams logged from this dish and given away with it, never below 0. */
export function readyLeftG(
  dish: Pick<ReadyDish, 'id' | 'poolG'>,
  items: {
    readyDishId?: number | null;
    grams: number | null;
    givenG?: number | null;
  }[],
) {
  let left = dish.poolG;
  for (const i of items)
    if (i.readyDishId === dish.id) left -= (i.grams ?? 0) + (i.givenG ?? 0);
  // Float tails go: a dish eaten whole must be 0, not 1e-16, or it stays in leftovers.
  return Math.max(0, Math.round(left * 1e6) / 1e6);
}

/** Servings left rounded to ½, or null for a dish without servings. */
export const readyServings = (leftG: number, servingG: number | null) =>
  servingG ? Math.round((leftG / servingG) * 2) / 2 : null;

/** Shown in leftovers: not discarded and something is left. */
export const readyVisible = (
  dish: Pick<ReadyDish, 'discardedAt'>,
  leftG: number,
) => dish.discardedAt === null && leftG > 0;

/** Dishes cooked longer ago are not sent to others and stay behind in a transfer (ADR-0075 §2, §6). */
export const READY_SHARED_MS = 30 * 86_400_000;

/** Older than this many days: «Standing for n days — check it» (OCT-629 §6, AC-9). */
export const READY_STALE_DAYS = 3;

/** Whole calendar days (device time zone) since cooking. */
export function readyAgeDays(cookedAt: string, now: Date) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(now) - day(new Date(cookedAt))) / 86_400_000);
}

/**
 * The ready dish a recipe portion is taken from (ADR-0095 §2); none: nothing suitable. `list`: what
 * is left without this portion; `at`: when it is eaten; `person`: whose fridge is chosen.
 */
export function pickReady<
  T extends {
    dish: Pick<ReadyDish, 'recipeId' | 'cookedAt' | 'discardedAt'>;
    leftG: number;
    person?: number;
  },
>(
  list: readonly T[],
  /** `recipeId` 'any': the list is already the dishes to choose from (ADR-0096 §6). */
  portion: {
    recipeId: number | 'any';
    grams: number;
    at: Date;
    person?: number;
  },
): T | undefined {
  const fit = list
    .filter(
      ({ dish, leftG }) =>
        (portion.recipeId === 'any' || dish.recipeId === portion.recipeId) &&
        readyVisible(dish, leftG) &&
        // Not cooked yet on the day of an old entry.
        readyAgeDays(dish.cookedAt, portion.at) >= 0,
    )
    .sort((a, b) => a.dish.cookedAt.localeCompare(b.dish.cookedAt));
  const chosen = fit.filter((r) => r.person === portion.person);
  const from = chosen.length ? chosen : fit;
  return (
    from.find((r) => r.leftG >= portion.grams) ??
    [...from].sort((a, b) => b.leftG - a.leftG)[0]
  );
}

/** Grams a portion starts with: one serving, else the last portion from it, else 100 g. */
export const readyPortionDefault = (
  dish: Pick<ReadyDish, 'servingG'>,
  lastGrams: number | null,
) => dish.servingG ?? lastGrams ?? 100;
