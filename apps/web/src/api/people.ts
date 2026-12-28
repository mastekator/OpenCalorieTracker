import { z } from 'zod';
import type {
  NewPeopleInvite,
  PeopleInvite,
  PeopleInviteCheck,
  Person,
} from '@oct/shared';
import { api } from './client';

// Our own server: trust the shape. Session only and never queued (ADR-0072 §3, §4).
const nothing = z.undefined();

export const setAccountName = (name: string) =>
  api('/api/account/name', z.object({ name: z.string() }), {
    method: 'PUT',
    body: { name },
  });

export const listPeopleInvites = () =>
  api('/api/people/invites', z.custom<PeopleInvite[]>(Array.isArray));

/** The answer carries the code: the only time it is shown. */
export const createPeopleInvite = () =>
  api('/api/people/invites', z.custom<NewPeopleInvite>(), { method: 'POST' });

export const withdrawPeopleInvite = (id: number) =>
  api(`/api/people/invites/${id}`, nothing, { method: 'DELETE' });

export const checkPeopleCode = (code: string) =>
  api('/api/people/invites/check', z.custom<PeopleInviteCheck>(), {
    method: 'POST',
    body: { code },
  });

export const acceptPeopleCode = (code: string) =>
  api('/api/people/invites/accept', z.custom<Person>(), {
    method: 'POST',
    body: { code },
  });

export const shareDishes = (id: number, on: boolean) =>
  api(`/api/people/${id}`, z.custom<Person>(), {
    method: 'PATCH',
    body: { shareDishes: on },
  });

/** The sheet before it says of the checks, so opening allows them too (ADR-0078 §6). */
export const shareRecipes = (id: number, on: boolean) =>
  api(`/api/people/${id}`, z.custom<Person>(), {
    method: 'PATCH',
    body: on
      ? { shareRecipes: true, recipeChecks: true }
      : { shareRecipes: on },
  });

/** Lets the person check the recipes opened to them; `false`: «Not now». */
export const allowRecipeChecks = (id: number, on: boolean) =>
  api(`/api/people/${id}`, z.custom<Person>(), {
    method: 'PATCH',
    body: { recipeChecks: on },
  });

/** `false` also leaves each their own (ADR-0075 §7). */
export const shareFridge = (id: number, on: boolean) =>
  api(`/api/people/${id}`, z.custom<Person>(), {
    method: 'PATCH',
    body: { shareFridge: on },
  });

/** Gives up what the person opened to the user (ADR-0075 §1). */
export const declineShare = (id: number, kind: 'recipes' | 'fridge') =>
  api(`/api/people/${id}/decline`, z.custom<Person>(), {
    method: 'POST',
    body: { kind },
  });

export const removePerson = (id: number) =>
  api(`/api/people/${id}`, nothing, { method: 'DELETE' });
