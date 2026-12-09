import { z } from 'zod';
import {
  reviewTextSchema,
  savedReviewTextV2Schema,
  type ErrorCode,
  type ReportData,
  type ReportListItem,
  type ReportRequest,
  type ReportResponse,
} from '@oct/shared';
import { api } from './client';

const createdSchema = z.object({ id: z.number().int() });

// The snapshot is the server's own buildReport output: checked for shape, not field by field.
const reportSchema: z.ZodType<ReportResponse> = z.object({
  id: z.number().int(),
  from: z.string(),
  to: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  useProfile: z.boolean(),
  status: z.enum(['pending', 'ready', 'failed']),
  error: z.custom<ErrorCode>((v) => typeof v === 'string').nullable(),
  data: z.custom<ReportData>(
    (v) => typeof v === 'object' && v !== null && 'days' in v,
  ),
  text: z.union([reviewTextSchema, savedReviewTextV2Schema]).nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  stale: z.boolean(),
});

const listSchema = z.object({
  reports: z.array(
    z.object({
      id: z.number().int(),
      from: z.string(),
      to: z.string(),
      createdAt: z.number(),
      updatedAt: z.number(),
      averageKcal: z.number().nullable(),
      status: z.enum(['pending', 'ready', 'failed']),
      stale: z.boolean(),
    }),
  ) satisfies z.ZodType<ReportListItem[]>,
});

/** Period reports (ADR-0030 §3): the call to the provider runs in the background, the client polls. */
export const createReport = (body: ReportRequest) =>
  api('/api/reports', createdSchema, { method: 'POST', body });

/** «My reports», newest first. */
export const listReports = () =>
  api('/api/reports', listSchema).then((r) => r.reports);

export const getReport = (id: number, signal?: AbortSignal) =>
  api(`/api/reports/${id}`, reportSchema, { signal });

export const regenerateReport = (id: number, today: string) =>
  api(`/api/reports/${id}/regenerate`, createdSchema, {
    method: 'POST',
    body: { today },
  });

/** Deletes a report, and cancels it while it is being written. */
export const deleteReport = (id: number) =>
  api(`/api/reports/${id}`, z.undefined(), { method: 'DELETE' });
