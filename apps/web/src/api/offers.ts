import { z } from 'zod';
import type { Meal, OfferAccept } from '@oct/shared';
import { api } from './client';

// Our own server: trust the shape. Session only and never queued (ADR-0073 §4).

/** `onStatus` gets 201 for a new meal, 200 for the one an earlier accept made. */
export const acceptOffer = (
  id: number,
  body: OfferAccept,
  onStatus: (status: number) => void,
) =>
  api(`/api/offers/${id}/accept`, z.custom<Meal>(), {
    method: 'POST',
    body,
    onStatus,
  });

export const declineOffer = (id: number) =>
  api(`/api/offers/${id}/decline`, z.undefined(), { method: 'POST' });
