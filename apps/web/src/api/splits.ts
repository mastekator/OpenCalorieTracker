import { z } from 'zod';
import type { SplitInput, SplitResult, SplitsRestoreResult } from '@oct/shared';
import { api } from './client';

// Our own server: trust the shape. Session only and never queued (ADR-0073 §3, §5).
const post = (path: string, body?: unknown) =>
  api(`/api/splits${path}`, z.custom<SplitResult>(), { method: 'POST', body });

export const createSplit = (input: SplitInput) => post('', input);

export const recallSplit = (id: number, restore: boolean) =>
  post(`/${id}/recall`, { restore });

export const restoreSplit = (id: number) => post(`/${id}/restore`);

/** Several offers of one meal: all of them or none (ADR-0093 §1). */
export const restoreSplits = (ids: number[]) =>
  api('/api/splits/restore', z.custom<SplitsRestoreResult>(), {
    method: 'POST',
    body: { ids },
  });

/** Removes a closed offer from the sender's lists; `restore` first takes the given part back. */
export const hideSplit = (id: number, restore: boolean) =>
  post(`/${id}/hide`, { restore });

/** Closes the news that the offer was declined, expired or canceled, on all devices. */
export const seenSplit = (id: number) => post(`/${id}/seen`);
