import { addDays, daysBetween } from '../dates.js';
import type { Meal } from '../meals.js';
import type { EffectiveNorm, Macros } from '../norm/calculate.js';

const each = (f: (k: keyof Macros) => number): Macros => ({
  kcal: f('kcal'),
  proteinG: f('proteinG'),
  fatG: f('fatG'),
  carbsG: f('carbsG'),
});

/** One day of a period; `meals` is how many meals were logged. */
export interface DayTotals extends Macros {
  date: string;
  meals: number;
}

/** The day's totals from its meals, unrounded (AC-0.3); the web and the server use the same sum. */
export const sumDay = (meals: readonly Macros[]): Macros =>
  each((k) => meals.reduce((s, m) => s + m[k], 0));

/** Every day of `from..to` with its totals (`sumDay`), empty days as zeros: what `summarize` takes. */
export function periodDays(
  meals: readonly (Macros & Pick<Meal, 'localDate'>)[],
  from: string,
  to: string,
  drinks: readonly (Macros & { date: string })[] = [],
): DayTotals[] {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dayMeals = meals.filter((m) => m.localDate === d);
    // Drinks add kcal, not meals: `meals` counts food only (ADR-0028 §5).
    const eaten = sumDay([...dayMeals, ...drinks.filter((e) => e.date === d)]);
    days.push({ date: d, ...eaten, meals: dayMeals.length });
  }
  return days;
}

/** `norm − eaten` for kcal and each macro: negative is over, exactly 0 is not (E-1.1). */
export const remainingOf = (norm: Macros, eaten: Macros): Macros =>
  each((k) => norm[k] - eaten[k]);

export interface Summary {
  eaten: Macros;
  /** `norm × days in the period`; null without a norm (E-3.1). */
  budget: Macros | null;
  remaining: Macros | null;
  /**
   * Remaining kcal per day from `today` to the period's end inclusive; ≤ 0 is over (E-3.6).
   * Null without a norm or when `today` is outside the period.
   */
  perRemainingDay: number | null;
  /** Averages over the days with meals only (AC-3.4); null when there are none. */
  average: Macros | null;
  daysWithMeals: number;
}

/** Everything the week and month screens show (ADR-0010), unrounded; `days` covers the whole period in order. */
export function summarize(
  days: readonly DayTotals[],
  norm: Macros | null,
  today: string,
): Summary {
  const eaten = each((k) => days.reduce((s, d) => s + d[k], 0));
  const logged = days.filter((d) => d.meals > 0);
  const budget = norm && each((k) => norm[k] * days.length);
  const remaining = budget && remainingOf(budget, eaten);
  const last = days.at(-1)?.date;
  const left =
    last && today >= days[0]!.date && today <= last
      ? daysBetween(today, last) + 1
      : 0;
  return {
    eaten,
    budget,
    remaining,
    perRemainingDay: remaining && left ? remaining.kcal / left : null,
    average: logged.length
      ? each((k) => logged.reduce((s, d) => s + d[k], 0) / logged.length)
      : null,
    daysWithMeals: logged.length,
  };
}

/** `GET /api/days/:date`: meals by `eatenAt`, their totals and the remainder against the norm. */
export interface DayResponse {
  date: string;
  meals: Meal[];
  total: Macros;
  remaining: Macros | null;
  norm: EffectiveNorm | null;
}

/** `GET /api/summary`: every day of a week or month, empty days as zeros. */
export interface SummaryResponse extends Summary {
  from: string;
  to: string;
  days: DayTotals[];
  norm: EffectiveNorm | null;
}

/** Up to this many sources are listed whole; more: the first ones and «Everything else». */
const SOURCES_ALL = 6;
const SOURCES_TOP = 5;

/**
 * Where a macro of the day came from, most first. Shares are of the unrounded total: `top` plus
 * `rest` give exactly it. `missing` counts quick entries with calories only; a drink without macros
 * is not "no data".
 */
export function macroSources<
  T extends Macros & { source: string },
  D extends Macros,
>(
  dishes: readonly T[],
  drinks: readonly D[],
  key: 'proteinG' | 'fatG' | 'carbsG',
) {
  const all = [
    ...dishes.map((item) => ({ kind: 'dish' as const, item })),
    ...drinks.map((item) => ({ kind: 'drink' as const, item })),
  ]
    .map((s) => ({ ...s, value: s.item[key] }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);
  const sum = (of: typeof all) => of.reduce((n, s) => n + s.value, 0);
  const total = sum(all);
  const top = all.slice(0, all.length > SOURCES_ALL ? SOURCES_TOP : undefined);
  const others = all.slice(top.length);
  const rest = sum(others);
  return {
    total,
    top: top.map((s) => ({ ...s, share: s.value / total })),
    rest: others.length
      ? { count: others.length, value: rest, share: rest / total }
      : null,
    missing: dishes.filter(
      (d) => d.source === 'quick' && !d.proteinG && !d.fatG && !d.carbsG,
    ).length,
  };
}
