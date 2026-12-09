import { z } from 'zod';
import type { ErrorCode } from '../index.js';
import { LOCALES } from '../locales.js';
import type { ReportData } from './report.js';
import type { ReviewText, ReviewTextV2 } from './review.js';

/** Report requests a user may send to the provider per server day (ADR-0030 §3, AC-4.4). */
export const REPORT_DAILY_LIMIT = 10;
export const REPORT_MIN_DAYS = 3;
export const REPORT_MAX_DAYS = 92;

export const reportRequestSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  today: z.iso.date(),
  /** Ignored: the server reads the account's "Data in the report" (ADR-0059 §2); older clients still send it. */
  useProfile: z.boolean().optional(),
  locale: z.enum(LOCALES),
});
export type ReportRequest = z.infer<typeof reportRequestSchema>;

export const reportRegenerateSchema = z.object({ today: z.iso.date() });
export type ReportRegenerateRequest = z.infer<typeof reportRegenerateSchema>;

export type ReportStatus = 'pending' | 'ready' | 'failed';

/** POST /api/reports and /api/reports/:id/regenerate. */
export interface ReportCreated {
  id: number;
}

/** A row of GET /api/reports; failed reports are not listed. */
export interface ReportListItem {
  id: number;
  from: string;
  to: string;
  createdAt: number;
  /** Last write: the text was generated or the report regenerated. */
  updatedAt: number;
  /** Average kcal over the days with meals. */
  averageKcal: number | null;
  status: ReportStatus;
  /** The diary of the period changed since the snapshot (AC-4.3). */
  stale: boolean;
}

export interface ReportsResponse {
  reports: ReportListItem[];
}

/** GET /api/reports/:id. */
export interface ReportResponse {
  id: number;
  from: string;
  to: string;
  createdAt: number;
  /** Last write: the text was generated or the report regenerated. */
  updatedAt: number;
  useProfile: boolean;
  status: ReportStatus;
  error: ErrorCode | null;
  data: ReportData;
  text: ReviewText | ReviewTextV2 | null;
  /** Who wrote the text; null before the provider is asked. */
  provider: string | null;
  model: string | null;
  stale: boolean;
}
