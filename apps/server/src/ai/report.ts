import type { Locale, ReportData, ReviewText } from '@oct/shared';
import { ApiError } from '../http/errors.js';
import type { AiModel } from './model.js';

/** The model's text for a report snapshot (ADR-0030 §4). */
export type PeriodReview = (
  model: AiModel,
  data: ReportData,
  options: { locale: Locale; useProfile: boolean },
) => Promise<ReviewText>;

// shortcut: a stub that always fails as ai_unavailable; the operation itself comes with "Report 3/7".
export const periodReview: PeriodReview = () =>
  Promise.reject(new ApiError(503, 'ai_unavailable'));
