import { z } from 'zod';

/** At most this many invitations of one user wait for an answer (ADR-0072 §2). */
export const PEOPLE_INVITES_MAX = 10;

/** `PUT /api/account/name`; a name cannot be cleared (ADR-0072 §3). */
export const accountNameSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

/** `POST /api/people/invites/check` and `/accept`; a badly formed code is just a wrong one. */
export const peopleCodeSchema = z.object({ code: z.string().max(64) });

/** `PATCH /api/people/:id`: at least one of the accesses. */
export const personPatchSchema = z
  .object({
    shareDishes: z.boolean().optional(),
    shareRecipes: z.boolean().optional(),
    /** `false` also leaves each their own (ADR-0075 §7). */
    shareFridge: z.boolean().optional(),
    /** Lets them check the recipes against their diet; only with the recipes open (ADR-0078 §6). */
    recipeChecks: z.boolean().optional(),
  })
  .refine((p) => Object.values(p).some((on) => on !== undefined));

/** `POST /api/people/:id/decline`: the recipient gives up what was opened to them (ADR-0075 §1). */
export const personDeclineSchema = z.object({
  kind: z.enum(['recipes', 'fridge']),
});

/**
 * Who did it, as the reader may know: themselves, their own link id as in `Person`, or null for
 * someone they are not linked with or a deleted account (ADR-0075 §4).
 */
export const whoSchema = z.union([
  z.literal('me'),
  z.number().int().positive(),
  z.null(),
]);
export type Who = z.infer<typeof whoSchema>;

/** What one person opened to another. */
export interface PersonShares {
  dishes: boolean;
  /** Read-only access to the recipes (ADR-0075); absent on people cached before v0.9.1 = not open. */
  recipes?: boolean;
  /** Full access to the fridge (ADR-0075 §4); absent on people cached before v0.9.1 = not open. */
  fridge?: boolean;
}

/** A linked person as the user sees them; `id` is the user's own link, not a user id. */
export interface Person {
  id: number;
  name: string;
  /** `recipeChecks`: null = the user was not asked yet, false = "not now" (ADR-0078 §6). */
  shares: PersonShares & { recipeChecks?: boolean | null };
  sharesWithMe: PersonShares & { recipeChecks?: boolean };
  lastSharedAt: string | null;
}

export interface PeopleInvite {
  id: number;
  expiresAt: string;
}

/** `code` is shown once: the server keeps only its hash. */
export interface NewPeopleInvite extends PeopleInvite {
  code: string;
}

export interface PeopleInviteCheck {
  /** Who invites. */
  name: string;
}
