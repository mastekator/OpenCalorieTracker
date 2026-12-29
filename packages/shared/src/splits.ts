import { z } from 'zod';
import type { IllustrationId } from './illustrations/dictionary.js';
import type { Micros } from './micros/micros.js';
import {
  mealInputSchema,
  partOfSchema,
  type Meal,
  type MealType,
} from './meals.js';
import type { DishUnit } from './units.js';

/** Most parts a dish is split into (AC-B.2). */
export const SPLIT_PARTS_MAX = 12;
/** At most this many offers of one user wait for one person's answer (E-9). */
export const SPLITS_PENDING_MAX = 20;

/** `POST /api/splits` (ADR-0073 §3): keep `mine` of `parts`, offer the rest to a linked person. */
export const splitInputSchema = z
  .object({
    clientId: z.uuid(),
    /** The user's own link, `Person.id`. */
    personId: z.number().int().positive(),
    /** An imported meal has the number the import gave it. */
    mealClientId: z.union([
      z.uuid(),
      z.string().regex(/^import:\d{1,15}:\d{1,15}$/),
    ]),
    /** `editRev` of the meal the user sees; any other version is a conflict. */
    baseRev: z.number().int().nonnegative(),
    /** The only dish to split: the position of a row, or all parts of a dish (ADR-0084 §8);
     * omitted = the whole meal. */
    dish: z
      .union([
        z.number().int().nonnegative(),
        z.object({ partOfId: partOfSchema.shape.id }),
      ])
      .optional(),
    parts: z.number().int().min(2).max(SPLIT_PARTS_MAX),
    mine: z.number().int().min(1),
    withPhoto: z.boolean(),
  })
  .refine((s) => s.mine < s.parts, { path: ['mine'] });
export type SplitInput = z.infer<typeof splitInputSchema>;

/** `POST /api/splits/:id/recall`; `restore` also brings the whole back. */
export const splitRecallSchema = z.object({ restore: z.boolean() });

/** `canceled`: the link or the recipient's account is gone. */
export type SplitStatus =
  'pending' | 'accepted' | 'declined' | 'expired' | 'recalled' | 'canceled';

/** An offer as its sender sees it. */
export interface Split {
  id: number;
  mealClientId: string;
  /** The recipient's name when it was sent; null once their account is deleted. */
  toName: string | null;
  /** The only dish that was split, as named then; null = the whole meal. */
  dishName: string | null;
  status: SplitStatus;
  parts: number;
  mine: number;
  expiresAt: string;
  /** The given part is back in the meal; possible once. */
  restored: boolean;
  /** The sender has dismissed the news that it was closed. */
  seen: boolean;
}

export interface SplitResult {
  split: Split;
  /** The sender's meal now; null when it is deleted. */
  meal: Meal | null;
}

/** `POST /api/offers/:id/accept`: the recipient's own day and time (ADR-0073 §4). */
export const offerAcceptSchema = mealInputSchema.pick({
  eatenAt: true,
  tzOffsetMin: true,
  localDate: true,
  mealType: true,
});
export type OfferAccept = z.infer<typeof offerAcceptSchema>;

/** A dish of an offer: only the given part, nothing about the whole. */
export interface OfferItem {
  name: string;
  /** Null only for a dish with kcal alone. */
  grams: number | null;
  unit: DishUnit | null;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  micros: Micros | null;
  /** As the sender saw it. */
  illustration: IllustrationId | 'quick';
  /** Estimated from a photo. */
  estimated: boolean;
  /** The dish this row is a part of, with the picture the sender saw; absent — a dish of its own. */
  partOf?: { id: string; name: string; illustration: IllustrationId };
}

/** A waiting offer as its recipient sees it (ADR-0073 §4). */
export interface Offer {
  id: number;
  fromName: string;
  eatenAt: string;
  mealType: MealType;
  /** The sender logged this night meal on the day before. */
  prevDay: boolean;
  /** Null also when the sender chose not to send it. */
  photo: Meal['photo'];
  expiresAt: string;
  items: OfferItem[];
}
