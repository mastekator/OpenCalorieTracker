import type { CompositionRow } from '../supplements/composition.js';
import { toCatalogUnit } from '../supplements/composition.js';
import {
  SUBSTANCE_KEYS,
  upperLevel,
  type SubstanceKey,
} from '../supplements/substances.js';
import {
  MICRO_COVERAGE_PARTIAL,
  MICRO_KEYS,
  topContributors,
  type DayMicros,
  type MicroKey,
  type MicrosDish,
} from './micros.js';

/** What the day total needs of a "taken" mark; `Dose` fits as it is. */
export interface DoseWithComposition {
  supplementId: number;
  deleted: boolean;
  composition?: readonly CompositionRow[] | null;
}

export interface SupplementTotals {
  /** Catalog substances in the catalog unit. */
  byKey: Partial<Record<SubstanceKey, number>>;
  /** The user's own substances, summed by name ignoring case; `name` as first entered. */
  custom: { name: string; mg: number }[];
  /** Amounts in IU that cannot be converted (ADR-0060 §1). */
  iuOnly: { key: SubstanceKey; iu: number }[];
  /** Per supplement and substance, in the catalog unit. */
  sources: { supplementId: number; key: SubstanceKey; amount: number }[];
}

const MG = { g: 1e3, mg: 1, mcg: 1e-3 } as const;
const isMicro = (k: SubstanceKey): k is MicroKey =>
  (MICRO_KEYS as readonly string[]).includes(k);

/** Sums of the day's marks; deleted marks and marks without a composition add nothing (ADR-0060 §5). */
export function daySupplementTotals(
  doses: readonly DoseWithComposition[],
): SupplementTotals {
  const byKey: SupplementTotals['byKey'] = {};
  const custom = new Map<string, { name: string; mg: number }>();
  const iu = new Map<SubstanceKey, number>();
  const sources = new Map<string, SupplementTotals['sources'][number]>();
  for (const dose of doses) {
    if (dose.deleted) continue;
    for (const row of dose.composition ?? []) {
      if (!('key' in row)) {
        const name = row.name.trim();
        const c = custom.get(name.toLowerCase()) ?? { name, mg: 0 };
        c.mg += row.amount * MG[row.unit];
        custom.set(name.toLowerCase(), c);
        continue;
      }
      const amount = toCatalogUnit(row);
      if (amount === null) {
        iu.set(row.key, (iu.get(row.key) ?? 0) + row.amount);
        continue;
      }
      byKey[row.key] = (byKey[row.key] ?? 0) + amount;
      const id = `${dose.supplementId}:${row.key}`;
      const s = sources.get(id) ?? {
        supplementId: dose.supplementId,
        key: row.key,
        amount: 0,
      };
      s.amount += amount;
      sources.set(id, s);
    }
  }
  return {
    byKey,
    custom: [...custom.values()],
    iuOnly: [...iu].map(([key, v]) => ({ key, iu: v })),
    sources: [...sources.values()],
  };
}

export interface MicroTotal {
  total: number;
  /** Absent — no data from food. */
  food?: number;
  /** Absent — no supplement gives the key. */
  supps?: number;
}

/**
 * Food plus supplements for the eight day keys; a key with no data from either is absent.
 * Coverage stays the food's (`food.coverage`), the % of the reference is from `total`.
 */
export function dayMicrosTotal(food: DayMicros, supps: SupplementTotals) {
  const out: Partial<Record<MicroKey, MicroTotal>> = {};
  for (const key of MICRO_KEYS) {
    const f = food.totals[key];
    const s = supps.byKey[key];
    if (f === undefined && s === undefined) continue;
    out[key] = {
      total: (f ?? 0) + (s ?? 0),
      ...(f !== undefined && { food: f }),
      ...(s !== undefined && { supps: s }),
    };
  }
  return out;
}

/** Whether the % of the reference shows: low food coverage hides it unless supplements alone reach it. */
export function percentShown(
  coverage: number | undefined,
  supps: number | undefined,
  reference: number | null | undefined,
) {
  if (!reference) return false;
  return (coverage ?? 0) >= MICRO_COVERAGE_PARTIAL || (supps ?? 0) >= reference;
}

/** "More from supplements": catalog keys outside the day's eight, own substances, IU-only rows. */
export function moreFromSupplements(supps: SupplementTotals) {
  return {
    substances: SUBSTANCE_KEYS.filter(
      (k) => !isMicro(k) && supps.byKey[k] !== undefined,
    ).map((key) => ({ key, amount: supps.byKey[key]! })),
    custom: supps.custom,
    iuOnly: supps.iuOnly,
  };
}

// EFSA sets these ULs for supplements only, food does not count (ADR-0060 §2).
export const SUPPS_ONLY_UL: readonly SubstanceKey[] = [
  'folateMcg',
  'magnesiumMg',
];

/** The UL when the day is strictly above it, else null; a neutral mark, not advice (ADR-0060 §5). */
export function aboveUpperLevel(
  key: SubstanceKey,
  food: number | undefined,
  supps: number | undefined,
  birthDate: string | null | undefined,
  date: string,
) {
  const ul = upperLevel(key, birthDate, date);
  if (ul === null) return null;
  const amount = (SUPPS_ONLY_UL.includes(key) ? 0 : (food ?? 0)) + (supps ?? 0);
  return amount > ul ? ul : null;
}

export type DayContributor<T, D = never> =
  | { kind: 'dish'; item: T; value: number; share: number }
  | { kind: 'drink'; item: D; value: number; share: number }
  | {
      kind: 'supplement';
      supplementId: number;
      name: string;
      value: number;
      share: number;
    };

/**
 * `topContributors` with drink marks and supplements next to dishes; shares are of the whole day.
 * `missing` counts dishes only: a glass of water without micros is not "no data" (ADR-0064 §4).
 */
export function dayContributors<
  T extends MicrosDish,
  D extends MicrosDish = never,
>(
  items: readonly T[],
  supps: SupplementTotals,
  names: ReadonlyMap<number, string>,
  key: MicroKey,
  n: number,
  drinks: readonly D[] = [],
) {
  const dishes = topContributors(items, key, items.length);
  const all: DayContributor<T, D>[] = [
    ...dishes.top.map(({ item, value }) => ({
      kind: 'dish' as const,
      item,
      value,
      share: 0,
    })),
    ...topContributors(drinks, key, drinks.length).top.map(
      ({ item, value }) => ({ kind: 'drink' as const, item, value, share: 0 }),
    ),
    ...supps.sources
      .filter((s) => s.key === key && s.amount > 0)
      .map((s) => ({
        kind: 'supplement' as const,
        supplementId: s.supplementId,
        name: names.get(s.supplementId) ?? '',
        value: s.amount,
        share: 0,
      })),
  ];
  const total = all.reduce((sum, c) => sum + c.value, 0);
  for (const c of all) c.share = c.value / total;
  return {
    top: all.sort((a, b) => b.value - a.value).slice(0, n),
    missing: dishes.missing,
  };
}
