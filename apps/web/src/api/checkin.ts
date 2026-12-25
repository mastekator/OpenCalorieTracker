import { z } from 'zod';
import {
  checkinStoredTextSchema,
  LOCALES,
  type CheckinExplainRequest,
  type CheckinExplanation,
  type ErrorCode,
} from '@oct/shared';
import { api } from './client';

const explanationSchema: z.ZodType<CheckinExplanation> = z.object({
  week: z.string(),
  status: z.enum(['pending', 'ready', 'failed']),
  error: z.custom<ErrorCode>((v) => typeof v === 'string').nullable(),
  text: checkinStoredTextSchema.nullable(),
  fingerprint: z.string(),
  locale: z.enum(LOCALES),
  useProfile: z.boolean(),
  useActivity: z.boolean().optional(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  calls: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

/** The weekly check-in's explanation row (ADR-0058 §2); null before the first request. */
export const getExplanation = (signal?: AbortSignal) =>
  api('/api/checkin/explanation', explanationSchema.nullable(), { signal });

/** 202 with the row: a new pending one, or this week's as it is (idempotent per week). */
export const explainCheckin = (body: CheckinExplainRequest) =>
  api('/api/checkin/explanation', explanationSchema, { method: 'POST', body });
