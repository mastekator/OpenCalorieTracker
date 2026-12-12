import { z } from 'zod';
import { ageYears } from '../dates.js';
import type { Sex } from '../norm/schemas.js';

/** Output order; the unit is in the key (ADR-0053 §1). */
export const MICRO_KEYS = [
  'fiberG',
  'sodiumMg',
  'potassiumMg',
  'calciumMg',
  'ironMg',
  'magnesiumMg',
  'vitCMg',
  'vitDMcg',
] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];

/**
 * A missing key is "no data"; `0` is a known zero. `known[key]` below 1 is the kcal share of the
 * dish the value covers, so the value is a lower bound (ADR-0063 §1); absent means 1.
 */
export type Micros = Partial<Record<MicroKey, number>> & {
  known?: Partial<Record<MicroKey, number>>;
};

/** Above these per 100 g/ml a source value is broken and dropped (ADR-0053 §3, E-2). */
export const MICRO_MAX_100: Record<MicroKey, number> = {
  fiberG: 100,
  sodiumMg: 40_000,
  potassiumMg: 20_000,
  calciumMg: 40_000,
  ironMg: 100,
  magnesiumMg: 10_000,
  vitCMg: 5_000,
  vitDMcg: 250,
};

/** A dish is at most 5000 g (`grams` in meals.ts), so its total is at most 50 × the per-100 cap. */
const DISH_FACTOR = 50;

/** Dish totals at the API boundary. */
const microKeysSchema = <S extends z.ZodType>(of: (k: MicroKey) => S) =>
  Object.fromEntries(MICRO_KEYS.map((k) => [k, of(k).optional()])) as Record<
    MicroKey,
    z.ZodOptional<S>
  >;

/** Dish totals at the API boundary; a `known` entry without its value is ignored, not refused. */
export const microsSchema = z.strictObject({
  ...microKeysSchema((k) =>
    z
      .number()
      .nonnegative()
      .max(MICRO_MAX_100[k] * DISH_FACTOR),
  ),
  known: z
    .strictObject(microKeysSchema(() => z.number().min(0).max(1)))
    .optional(),
});

/**
 * The first key above the per-100 cap for this amount, or `undefined` (OCT-856).
 * +0.05 lets a value rounded up to one decimal at the cap through.
 */
export function microOverGrams(
  m: Micros | null | undefined,
  grams: number,
): MicroKey | undefined {
  return MICRO_KEYS.find(
    (k) =>
      m?.[k] !== undefined && m[k] > (MICRO_MAX_100[k] * grams) / 100 + 0.05,
  );
}

/** Zod check for an object with `micros` and `grams`; the issue points at the key. */
export function checkMicrosGrams(
  i: { micros?: Micros | null; grams: number },
  ctx: z.RefinementCtx,
) {
  const k = microOverGrams(i.micros, i.grams);
  if (k)
    ctx.addIssue({ code: 'custom', path: ['micros', k], message: 'too_big' });
}

/**
 * Known keys multiplied by `k` (`undefined` drops the key); `known` shares carry over as they are,
 * only for kept keys. Nothing known gives `undefined`, so an empty object never travels.
 */
export function scaleMicros(
  m: Micros | null | undefined,
  k: (v: number, key: MicroKey) => number | undefined,
): Micros | undefined {
  if (!m) return undefined;
  const out: Micros = {};
  for (const key of MICRO_KEYS) {
    const v = m[key];
    const scaled = v === undefined ? undefined : k(v, key);
    if (scaled === undefined) continue;
    out[key] = scaled;
    const share = m.known?.[key];
    if (share !== undefined && share < 1) (out.known ??= {})[key] = share;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Below this kcal share with data the day shows sums without a % (OCT-786). */
export const MICRO_COVERAGE_PARTIAL = 0.5;
/** From PARTIAL up to this the % shows as "≥"; at FULL it is exact. */
export const MICRO_COVERAGE_FULL = 1;

export interface MicrosDish {
  kcal: number;
  micros?: Micros | null;
}

export interface DayMicros {
  /** Sum over the dishes that know the key; absent when none does. */
  totals: Micros;
  /** kcal of dishes knowing the key / kcal of the day, 0..1; absent when the day has 0 kcal. */
  coverage: Micros;
  /** Lowest coverage over all keys. */
  minCoverage?: number;
  fiberCoverage?: number;
}

/**
 * Day totals and coverage; dishes with 0 kcal add to totals but not to coverage (ADR-0053 §5).
 * A partly known dish covers only its `known` share of its kcal (ADR-0063 §1).
 */
export function dayMicros(items: readonly MicrosDish[]): DayMicros {
  const kcal = items.reduce((s, i) => s + Math.max(i.kcal, 0), 0);
  const totals: Micros = {};
  const coverage: Micros = {};
  for (const key of MICRO_KEYS) {
    let known = 0;
    for (const i of items) {
      const v = i.micros?.[key];
      if (v === undefined) continue;
      totals[key] = (totals[key] ?? 0) + v;
      known += Math.max(i.kcal, 0) * (i.micros?.known?.[key] ?? 1);
    }
    if (kcal > 0) coverage[key] = known / kcal;
  }
  if (kcal === 0) return { totals, coverage };
  return {
    totals,
    coverage,
    minCoverage: Math.min(...MICRO_KEYS.map((k) => coverage[k]!)),
    fiberCoverage: coverage.fiberG,
  };
}

/** Up to `n` dishes with the largest share of the day's `key`, and how many dishes lack it. */
export function topContributors<T extends MicrosDish>(
  items: readonly T[],
  key: MicroKey,
  n: number,
) {
  const known = items.filter((i) => i.micros?.[key] !== undefined);
  const total = known.reduce((s, i) => s + i.micros![key]!, 0);
  const top = known
    .filter((i) => i.micros![key]! > 0)
    .map((item) => {
      const value = item.micros![key]!;
      return { item, value, share: value / total };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, n);
  return { top, missing: items.length - known.length };
}

/** By age: 15–17, 18–24, 25–49, 50+. */
type Row = readonly [number, number, number, number];
const both = (row: Row) => ({ male: row, female: row });
const all = (v: number) => both([v, v, v, v]);

/** EFSA DRV per day for adults (ADR-0053 §5). */
export const MICRO_REFERENCE: Record<MicroKey, Record<Sex, Row>> = {
  fiberG: both([21, 25, 25, 25]),
  sodiumMg: all(2000),
  potassiumMg: all(3500),
  calciumMg: both([1150, 1000, 950, 950]),
  ironMg: { male: [11, 11, 11, 11], female: [13, 16, 16, 11] },
  magnesiumMg: { male: [300, 350, 350, 350], female: [250, 300, 300, 300] },
  vitCMg: { male: [100, 110, 110, 110], female: [90, 95, 95, 95] },
  vitDMcg: all(15),
};

/**
 * Reference for the profile on `date`. No sex — the larger value; no birth date — 25+;
 * shortcut: under 15 uses 15–17, the profile targets adults; add child DRVs if it ever doesn't.
 */
export function microReference(
  key: MicroKey,
  sex: Sex | null | undefined,
  birthDate: string | null | undefined,
  date: string,
) {
  const age = birthDate ? ageYears(birthDate, date) : 25;
  const band = age < 18 ? 0 : age < 25 ? 1 : age < 50 ? 2 : 3;
  const row = MICRO_REFERENCE[key];
  return sex ? row[sex][band] : Math.max(row.male[band], row.female[band]);
}
