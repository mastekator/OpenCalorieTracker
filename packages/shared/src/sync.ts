import { z } from 'zod';
import type { CheckinExplanation } from './checkin/explain.js';
import type { Drink, DrinkEntry, WaterGoal } from './drinks/drinks.js';
import type { IllustrationId } from './illustrations/dictionary.js';
import type { FridgeItem } from './fridge/fridge.js';
import type { Meal } from './meals.js';
import type { ProfileResponse } from './norm/schemas.js';
import type { Person } from './people.js';
import type { Offer, Split } from './splits.js';
import type { RecipeCheck } from './recipes/check.js';
import type { ReadyDish } from './recipes/ready.js';
import type { Recipe } from './recipes/recipes.js';
import type { AccountSettings } from './settings.js';
import type { ChallengeMonth, StoredAward } from './streaks/awards.js';
import type { Dose, Supplement } from './supplements/supplements.js';

/** At most this many changes per `GET /api/sync` page. */
export const SYNC_PAGE_SIZE = 500;

/** `GET /api/sync?since=<rev>`: changes after the last `rev` the client applied (0 = everything). */
export const syncQuerySchema = z.object({
  since: z.coerce.number().int().nonnegative(),
});

/**
 * Changes with `rev > since` (ADR-0011 §3). Ask again with `since = rev` while `more` is true.
 * `settings`, `illustrationChoices`, `profile`, `weighings`, recipes and drinks are omitted when unchanged.
 */
export interface SyncResponse {
  rev: number;
  more: boolean;
  /** Created or edited meals, by rev. */
  meals: Meal[];
  deletedMealClientIds: string[];
  settings?: AccountSettings;
  /** The whole list, sent when anything in it changed: replace the stored one, even with an empty one (ADR-0072 §4). */
  people?: Person[];
  /** All offers waiting for the user's answer; comes with `people` and replaces the stored list too. */
  offers?: Offer[];
  /** Offers the user sent, created or changed, by rev (ADR-0073 §5). */
  splits?: Split[];
  /** A profile that was never saved is not sent. */
  profile?: ProfileResponse;
  /** The check-in explanation row, sent when it changed (ADR-0058 §2); null never comes from this server. */
  checkinExplanation?: CheckinExplanation | null;
  /** `illustration: null` = back to automatic. */
  illustrationChoices?: {
    nameKey: string;
    illustration: IllustrationId | null;
  }[];
  /** `weightKg: null` = deleted (ADR-0016 §4). */
  weighings?: {
    date: string;
    weightKg: number | null;
    /** Absent from servers before ADR-0065. */
    bodyFatPct?: number | null;
    /** Absent from servers before ADR-0066. */
    healthId?: string | null;
    healthEdited?: boolean;
    rev?: number;
    updatedAt?: string;
  }[];
  /** Active energy per day; `activeKcal: null` = deleted (ADR-0048 §7). */
  energyDays?: {
    date: string;
    activeKcal: number | null;
    /** Read after the day ended (ADR-0079 §1). */
    final?: boolean;
    updatedAt: string;
  }[];
  /** Created or edited recipes, by rev (ADR-0023 §4). */
  recipes?: Recipe[];
  deletedRecipeIds?: number[];
  /**
   * The user's checks of recipes against their diet, by rev (ADR-0078 §5). No tombstones: a check
   * goes with its recipe, and all of them when the profile comes with no diet.
   */
  recipeChecks?: RecipeCheck[];
  /** Created or edited ready dishes, by rev; never deleted (ADR-0047 §5). */
  readyDishes?: ReadyDish[];
  /** Created, edited or deleted (`deletedAt`) fridge items, by rev (ADR-0055 §4). */
  fridgeItems?: FridgeItem[];
  /** The user's own drinks, `deleted: true` included (ADR-0028 §3). */
  drinks?: Drink[];
  /** Drink entries, `deleted: true` included. */
  drinkEntries?: DrinkEntry[];
  /** Water goal history rows. */
  waterGoals?: WaterGoal[];
  /** Earned awards, by rev; never deleted (ADR-0032 §4). */
  awards?: StoredAward[];
  challengeMonths?: ChallengeMonth[];
  /** Created or edited supplements, by rev (ADR-0025 §4). */
  supplements?: Supplement[];
  /** Deleted supplements: drop them and their doses. */
  deletedSupplementIds?: number[];
  /** "Taken" marks, `deleted: true` included. */
  supplementDoses?: Dose[];
}
