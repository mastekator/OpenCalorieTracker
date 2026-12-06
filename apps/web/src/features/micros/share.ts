import {
  MICRO_COVERAGE_FULL,
  MICRO_COVERAGE_PARTIAL,
  MICRO_KEYS,
  type DayMicros,
  type MicroKey,
} from '@oct/shared';

/**
 * Share of the reference a row shows (OCT-786): null under PARTIAL coverage (sums only),
 * `atLeast` («≥») below FULL. No coverage means a 0 kcal day: nothing is missing.
 */
export function microShare(
  value: number,
  ref: number,
  coverage: number | undefined,
) {
  const c = coverage ?? MICRO_COVERAGE_FULL;
  if (c < MICRO_COVERAGE_PARTIAL) return null;
  return { ratio: value / ref, atLeast: c < MICRO_COVERAGE_FULL };
}

/** The coverage line: the lowest over the nutrients some dish knows, fiber apart (OCT-786 §5). */
export function coverageOf(day: DayMicros) {
  const known = MICRO_KEYS.filter(
    (k) => k !== 'fiberG' && day.totals[k] !== undefined,
  );
  const micros = known.length
    ? Math.min(...known.map((k) => day.coverage[k] ?? 1))
    : day.minCoverage === undefined
      ? 1
      : 0;
  return { micros, fiber: day.fiberCoverage ?? 1 };
}

export const microUnit = (key: MicroKey) =>
  key.endsWith('Mcg') ? 'mcg' : key.endsWith('Mg') ? 'mg' : 'g';

/** Below 100 with one decimal, otherwise whole with grouping (OCT-786). */
export const microNum = (locale: string, v: number) =>
  new Intl.NumberFormat(locale, {
    maximumFractionDigits: v < 100 ? 1 : 0,
  }).format(v);

export const microPct = (locale: string, ratio: number) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(ratio);
