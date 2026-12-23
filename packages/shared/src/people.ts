import { z } from 'zod';

/** At most this many invitations of one user wait for an answer (ADR-0072 §2). */
export const PEOPLE_INVITES_MAX = 10;

/** `PUT /api/account/name`; a name cannot be cleared (ADR-0072 §3). */
export const accountNameSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

/** `POST /api/people/invites/check` and `/accept`; a badly formed code is just a wrong one. */
export const peopleCodeSchema = z.object({ code: z.string().max(64) });

export const personPatchSchema = z.object({ shareDishes: z.boolean() });

/** What one person opened to another. */
export interface PersonShares {
  dishes: boolean;
}

/** A linked person as the user sees them; `id` is the user's own link, not a user id. */
export interface Person {
  id: number;
  name: string;
  shares: PersonShares;
  sharesWithMe: PersonShares;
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
