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

/** A point older than this many days before the period is not its start (ADR-0083 §1). */
const START_MAX_AGE_DAYS = 7;

/**
 * Index of the point a change since `from` counts from: the last one on or before `from` unless it
 * is too old, else the first one inside the period; -1 without either. `measured` is the day the
 * value was read when it is held from an earlier day. Points are sorted by date.
 */
export const changeStart = (
  points: readonly { date: string; measured?: string }[],
  from: string,
): number => {
  const measured = (p: { date: string; measured?: string }) =>
    p.measured ?? p.date;
  const before = points.findLastIndex((p) => p.date <= from);
  return before >= 0 &&
    daysBetween(measured(points[before]!), from) <= START_MAX_AGE_DAYS
    ? before
    : points.findIndex((p) => measured(p) >= from);
};

/**
 * Change "over the period by trend" (AC-9.23): last trend value minus the trend at `changeStart`,
 * whose day is `from`. Computed over the whole history so the start of the period does not jump
 * (ADR-0016 §6). Null without a trend or with nothing after the start.
 */
export const trendChange = (
  points: readonly Weighing[],
  from: string,
): { kg: number; from: string } | null => {
  const trend = weightTrend(points);
  const start = changeStart(points, from);
  if (!trend || start < 0 || start === points.length - 1) return null;
  return { kg: trend.at(-1)! - trend[start]!, from: points[start]!.date };
};
