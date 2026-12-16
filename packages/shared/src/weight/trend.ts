import { daysBetween } from '../dates.js';
import type { Weighing } from './schemas.js';

/** EMA weight per day: a weighing pulls the trend 10 % of the way to it. */
const DAILY_ALPHA = 0.1;

/**
 * Trend value at each point (points sorted by date ascending): the first is the value, then
 * `t += (1 − 0.9ⁿ)(v − t)` with n days since the previous point, so gaps count as missed days.
 * Null below 3 points: the trend shows from the third one (AC-9.22).
 */
export const emaTrend = (
  points: readonly { date: string; value: number }[],
): number[] | null => {
  if (points.length < 3) return null;
  const trend = [points[0]!.value];
  for (let i = 1; i < points.length; i++) {
    const t = trend[i - 1]!;
    const n = daysBetween(points[i - 1]!.date, points[i]!.date);
    trend.push(t + (1 - (1 - DAILY_ALPHA) ** n) * (points[i]!.value - t));
  }
  return trend;
};

/** Weight trend at each weighing. */
export const weightTrend = (points: readonly Weighing[]): number[] | null =>
  emaTrend(points.map((p) => ({ date: p.date, value: p.weightKg })));

/** Body fat % trend at each weighing that has it (ADR-0065 §3); null below 3 such weighings. */
export const fatTrend = (
  points: readonly Weighing[],
): { date: string; pct: number }[] | null => {
  const fat = points.flatMap((p) =>
    p.bodyFatPct == null ? [] : [{ date: p.date, value: p.bodyFatPct }],
  );
  return emaTrend(fat)?.map((pct, i) => ({ date: fat[i]!.date, pct })) ?? null;
};

/**
 * Change "over the period by trend" (AC-9.23): last trend value minus the trend at the last
 * weighing on or before `from`, or at the first weighing when the history starts later.
 * Computed over the whole history so the start of the period does not jump (ADR-0016 §6).
 */
export const trendChange = (points: readonly Weighing[], from: string) => {
  const trend = weightTrend(points);
  if (!trend) return null;
  const before = points.findLastIndex((p) => p.date <= from);
  return trend[trend.length - 1]! - trend[Math.max(before, 0)]!;
};
