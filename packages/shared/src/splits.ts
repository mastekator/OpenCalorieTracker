import { z } from 'zod';
import type { Meal } from './meals.js';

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
    mealClientId: z.uuid(),
    /** `editRev` of the meal the user sees; any other version is a conflict. */
    baseRev: z.number().int().nonnegative(),
    /** Position of the only dish to split; omitted = the whole meal. */
    dish: z.number().int().nonnegative().optional(),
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
