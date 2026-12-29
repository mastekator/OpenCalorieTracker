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
  /** Keys read from the package's printed table, not estimated (ADR-0064 §1); totals ignore it. */
  label?: MicroKey[];
  /**
   * Estimated from a photo (ADR-0074 §4): every key outside `label` is an estimate. `items` are the
   * ingredients of a composite dish; `known`: its micronutrients were found.
   */
  photo?: { items?: { name: string; grams: number; known: boolean }[] };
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
  label: z.array(z.enum(MICRO_KEYS)).max(MICRO_KEYS.length).optional(),
  photo: z
    .strictObject({
      items: z
        .array(
          z.strictObject({
            name: z.string().min(1).max(80),
            grams: z.number().nonnegative(),
            known: z.boolean(),
          }),
        )
        .max(10)
        .optional(),
    })
    .optional(),
});

/** One row of a package's printed table: the eight keys plus salt, in the printed unit (ADR-0064 §2). */
export const printedSchema = z.object({
  key: z.enum([...MICRO_KEYS, 'salt']),
  value: z.number().nonnegative(),
  unit: z.enum(['g', 'mg', 'mcg', 'iu']),
});
export type Printed = z.infer<typeof printedSchema>;

const IN_MG = { g: 1e3, mg: 1, mcg: 1e-3 } as const;
const KEY_MG = (k: MicroKey) =>
  k.endsWith('Mcg') ? 1e-3 : k.endsWith('Mg') ? 1 : 1e3;
/** Sodium = salt / 2.5; vitamin D: 40 IU = 1 mcg. */
export const SALT_PER_SODIUM = 2.5;
export const IU_PER_MCG_D = 40;

/**
 * Printed rows, already for `grams`, as `micros` with every kept key in `label` (ADR-0064 §2).
 * Salt counts only without printed sodium; IU only for vitamin D; a repeated key keeps the first;
 * a key above the per-100 cap is dropped (AC-B.7). Nothing left gives `undefined`.
 */
export function fromPrinted(
  printed: readonly Printed[],
  grams: number,
): Micros | undefined {
  const out: Micros = {};
  const hasSodium = printed.some((p) => p.key === 'sodiumMg');
  for (const p of printed) {
    const key = p.key === 'salt' ? 'sodiumMg' : p.key;
    if (out[key] !== undefined || (p.key === 'salt' && hasSodium)) continue;
    let v: number;
    if (p.unit === 'iu') {
      if (key !== 'vitDMcg') continue;
      v = p.value / IU_PER_MCG_D;
    } else v = (p.value * IN_MG[p.unit]) / KEY_MG(key);
    if (p.key === 'salt') v /= SALT_PER_SODIUM;
    if (microOverGrams({ [key]: v }, grams)) continue;
    out[key] = v;
  }
  const label = MICRO_KEYS.filter((k) => out[k] !== undefined);
  return label.length ? { ...out, label } : undefined;
}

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
 * only for kept keys. `photo` stays and its grams follow the values. Nothing known gives `undefined`, so an empty object never travels.
 */
export function scaleMicros(
  m: Micros | null | undefined,
  k: (v: number, key: MicroKey) => number | undefined,
): Micros | undefined {
  if (!m) return undefined;
  const out: Micros = {};
  // `k` may depend on the key or drop it, so the factor for grams comes from a kept value.
  let factor: number | undefined;
  for (const key of MICRO_KEYS) {
    const v = m[key];
    const scaled = v === undefined ? undefined : k(v, key);
    if (scaled === undefined) continue;
    out[key] = scaled;
    if (v) factor ??= scaled / v;
    const share = m.known?.[key];
    if (share !== undefined && share < 1) (out.known ??= {})[key] = share;
  }
  const label = m.label?.filter((k) => out[k] !== undefined);
  if (label?.length) out.label = label;
  if (!Object.keys(out).length) return undefined;
  if (m.photo) {
    const items = m.photo.items?.map((i) => ({
      ...i,
      grams: i.grams * (factor ?? 1),
    }));
    out.photo = items ? { items } : {};
  }
  return out;
}

/**
 * The value is estimated from a photo (ADR-0074 §4). An AI dish saved before the `photo` mark
 * has only the model's fiber, an estimate too.
 */
export const isEstimate = (
  m: Micros | null | undefined,
  key: MicroKey,
  source?: string | null,
) =>
  m?.[key] !== undefined &&
  !m.label?.includes(key) &&
  (!!m.photo || (source === 'ai' && key === 'fiberG'));

/**
 * The micros for a dish that takes another source: an old AI fiber estimate gets the `photo` mark,
 * because without the source it would read as exact (OCT-1495).
 */
export const markEstimate = <M extends Micros | null | undefined>(
  m: M,
  source: string | null | undefined,
): M =>
  m && !m.photo && isEstimate(m, 'fiberG', source) ? { ...m, photo: {} } : m;

/**
 * The one sign before a value (ADR-0074 §6): a photo can't show added salt, so estimated sodium is
 * a lower bound; any other estimate is «≈»; exact but incomplete data is a lower bound.
 */
export const microSign = (
  key: MicroKey,
  estimated: boolean,
  partial: boolean,
): '≥' | '≈' | null =>
  estimated ? (key === 'sodiumMg' ? '≥' : '≈') : partial ? '≥' : null;

/** Below this kcal share with data the day shows sums without a % (OCT-786). */
export const MICRO_COVERAGE_PARTIAL = 0.5;
/** Below this the day's sum is incomplete («≥»). */
export const MICRO_COVERAGE_FULL = 1;

export interface MicrosDish {
  kcal: number;
  micros?: Micros | null;
  /** Tells an old AI fiber estimate (`isEstimate`); drinks have none. */
  source?: string | null;
}

export interface DayMicros {
  /** Sum over the dishes that know the key; absent when none does. */
  totals: Micros;
  /** kcal of dishes knowing the key / kcal of the day, 0..1; absent when the day has 0 kcal. */
  coverage: Micros;
  /** Keys whose sum includes an estimate from a photo. */
  estimated: MicroKey[];
  /** Lowest coverage over all keys. */
  minCoverage?: number;
  fiberCoverage?: number;
}

/**
 * Day totals and coverage; dishes and drink marks with 0 kcal add to totals but not to coverage
 * (ADR-0053 §5, ADR-0064 §4).
 * A partly known dish covers only its `known` share of its kcal (ADR-0063 §1).
 */
export function dayMicros(items: readonly MicrosDish[]): DayMicros {
  const kcal = items.reduce((s, i) => s + Math.max(i.kcal, 0), 0);
  const totals: Micros = {};
  const coverage: Micros = {};
  const estimated = MICRO_KEYS.filter((k) =>
    items.some((i) => isEstimate(i.micros, k, i.source)),
  );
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
  if (kcal === 0) return { totals, coverage, estimated };
  return {
    totals,
    coverage,
    estimated,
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
