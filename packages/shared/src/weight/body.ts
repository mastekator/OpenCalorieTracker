import type { Weighing } from './schemas.js';
import { changeStart, fatTrend, weightTrend } from './trend.js';

export interface BodyChange {
  /** Body fat change in percentage points. */
  fatPp: number;
  fatMassKg: number;
  leanMassKg: number;
  /** Start and end days of the change: weighings where both trends exist. */
  from: string;
  to: string;
}

/**
 * Fat and lean mass change by trend (ADR-0065 §6), on weighing days where both the weight
 * and the fat trend exist; the fat trend holds between its points. Starts by
 * `changeStart`, its age counted from the fat reading, and ends on the last fat reading day.
 */
export const bodyChange = (
  points: readonly Weighing[],
  from: string,
): BodyChange | null => {
  const weight = weightTrend(points);
  const fat = fatTrend(points);
  if (!weight || !fat) return null;
  const days: { date: string; measured: string; kg: number; pct: number }[] =
    [];
  // Days after the last fat reading only spread the weight change by a stale percentage.
  const lastFat = fat[fat.length - 1]!.date;
  let f = -1;
  points.forEach((p, i) => {
    if (p.date > lastFat) return;
    while (f + 1 < fat.length && fat[f + 1]!.date <= p.date) f++;
    if (f >= 0)
      days.push({
        date: p.date,
        measured: fat[f]!.date,
        kg: weight[i]!,
        pct: fat[f]!.pct,
      });
  });
  const start = days[changeStart(days, from)];
  const end = days[days.length - 1];
  if (!start || !end || start === end) return null;
  const fatKg = (d: { kg: number; pct: number }) => (d.kg * d.pct) / 100;
  const fatMassKg = fatKg(end) - fatKg(start);
  return {
    fatPp: end.pct - start.pct,
    fatMassKg,
    leanMassKg: end.kg - start.kg - fatMassKg,
    from: start.date,
    to: end.date,
  };
};
