import {
  matchIllustration,
  mealIllustration,
  type IllustrationId,
} from '../illustrations/dictionary.js';
import type { MealItem } from '../meals.js';
import { scaleItem, type Nutrients } from '../nutrition.js';

/** The dish a row is a part of; rows with the same `id` in a meal are one dish (ADR-0084 §1). */
type PartOf = { id: string; name: string };
type Row = { source?: string; partOf?: PartOf | null };

/**
 * The only place with the rules of a dish with parts (ADR-0084 §1): a quick row is never a part,
 * a dish left with one part is an ordinary row, the first part gives the name and the picture.
 */
export function normalizeParts<T extends Row>(items: readonly T[]): T[] {
  const dishes = new Map<string, { first: PartOf; count: number }>();
  for (const { source, partOf } of items) {
    if (!partOf || source === 'quick') continue;
    const dish = dishes.get(partOf.id);
    if (dish) dish.count++;
    else dishes.set(partOf.id, { first: partOf, count: 1 });
  }
  return items.map((i) => {
    if (!i.partOf) return i;
    const dish = i.source === 'quick' ? undefined : dishes.get(i.partOf.id);
    return { ...i, partOf: dish && dish.count > 1 ? dish.first : null };
  });
}

/** An ordinary row (`partOf` null) or a dish with its parts; `at` — their positions in the meal. */
export type DishGroup<T extends Row> = {
  partOf: NonNullable<T['partOf']> | null;
  items: T[];
  at: number[];
};

/** The meal as dishes, each at the place of its first part; parts need not stand together. */
export function groupDishes<T extends Row>(items: readonly T[]) {
  const groups: DishGroup<T>[] = [];
  const dishes = new Map<string, DishGroup<T>>();
  normalizeParts(items).forEach((item, pos) => {
    const partOf = (item.partOf ?? null) as DishGroup<T>['partOf'];
    const dish = partOf && dishes.get(partOf.id);
    if (dish) {
      dish.items.push(item);
      dish.at.push(pos);
      return;
    }
    const group = { partOf, items: [item], at: [pos] };
    if (partOf) dishes.set(partOf.id, group);
    groups.push(group);
  });
  return groups;
}

/** Names for a list of what was eaten: a dish instead of its parts. */
export const dishNames = (items: readonly (Row & { name: string })[]) =>
  groupDishes(items).map((g) => g.partOf?.name ?? g.items[0]!.name);

type WholeRow = Pick<
  MealItem,
  'name' | 'grams' | 'kcal' | 'proteinG' | 'fatG' | 'carbsG' | 'illustration'
> & {
  source?: string;
  partOf?: (PartOf & { illustration: IllustrationId }) | null;
};

/** A dish as one row: its name and picture, the sums of its parts; 1 ml counts as 1 g. */
export type WholeDish<T> = Omit<WholeRow, 'partOf' | 'source'> & {
  unit: 'g';
  parts: T[];
};

/**
 * The meal with every dish as one row, for lists, pictures and frequent dishes (ADR-0084 §9).
 * Not for vitamins, streaks and Health: they read the rows themselves.
 */
export const wholeDishes = <T extends WholeRow>(
  items: readonly T[],
): (T | WholeDish<T>)[] =>
  groupDishes(items).map(({ partOf, items: parts }) => {
    if (!partOf) return parts[0]!;
    const sum = (k: 'grams' | 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
      parts.reduce((s, p) => s + (p[k] ?? 0), 0);
    return {
      name: partOf.name,
      illustration: partOf.illustration,
      grams: sum('grams'),
      unit: 'g',
      kcal: sum('kcal'),
      proteinG: sum('proteinG'),
      fatG: sum('fatG'),
      carbsG: sum('carbsG'),
      parts,
    };
  });

export const wholeMeals = <M extends { items: readonly WholeRow[] }>(
  meals: readonly M[],
) => meals.map((m) => ({ ...m, items: wholeDishes(m.items) }));

/** A row before its dish's picture is known: `illustration` picked by hand, `remembered` for the name. */
type UnresolvedItem = Pick<MealItem, 'illustration' | 'kcal'> & {
  source?: string;
  partOf?:
    | (PartOf & {
        illustration?: IllustrationId | null;
        remembered?: IllustrationId | null;
      })
    | null;
};

/**
 * Rows as the API returns them (ADR-0084 §1). The picture of a dish: picked by hand → remembered
 * for its name → matched by name → that of the part with the most kcal, the first on a tie.
 */
export function resolveParts<T extends UnresolvedItem>(items: readonly T[]) {
  type Resolved = Omit<T, 'partOf'> & Pick<MealItem, 'partOf'>;
  const out = [...items] as Resolved[];
  for (const { partOf, items: parts, at } of groupDishes(items)) {
    if (!partOf) {
      out[at[0]!] = parts[0] as Resolved;
      continue;
    }
    const { id, name, illustration, remembered } = partOf;
    const matched = matchIllustration(name);
    const whole = {
      id,
      name,
      illustration:
        illustration ??
        remembered ??
        (matched === 'plate'
          ? // Quick rows are never parts.
            (mealIllustration(parts) as IllustrationId)
          : matched),
      illustrationManual: illustration != null,
    };
    parts.forEach((p, n) => (out[at[n]!] = { ...p, partOf: whole }));
  }
  return out;
}

/** Weights are stored with one decimal, so they are shared in tenths. */
const tenths = (grams: number) => Math.round(grams * 10);

/**
 * The parts of a dish at its new weight (ADR-0084 §5), always from the parts before the weight
 * was touched, so going back gives the same values. The parts add up to `grams` exactly and none
 * is under 0.1 g; null when that, or 5000 g for one part, cannot be met. 1 ml counts as 1 g.
 */
export function scaleDish<T extends Nutrients & { grams: number }>(
  parts: readonly T[],
  grams: number,
): T[] | null {
  const total = tenths(grams);
  if (total < parts.length) return null;
  const weights = parts.map((p) => tenths(p.grams));
  const shares = parts.map(() => 1);
  // Parts that would get under 0.1 g take 0.1; the rest then get less, so look again.
  let free = weights.map((_, i) => i);
  let left = total;
  let sum = 0;
  for (;;) {
    sum = free.reduce((s, i) => s + weights[i]!, 0);
    const kept = free.filter((i) => left * weights[i]! >= sum);
    if (kept.length === free.length) break;
    left -= free.length - kept.length;
    free = kept;
  }
  for (const i of free) shares[i] = Math.floor((left * weights[i]!) / sum);
  // What rounding down left goes to the largest fractions, one tenth each.
  const rest = total - shares.reduce((s, v) => s + v, 0);
  const fraction = (i: number) => (left * weights[i]!) % sum;
  for (const i of free
    .sort((a, b) => fraction(b) - fraction(a) || a - b)
    .slice(0, rest))
    shares[i]!++;
  if (shares.some((v) => v > 50_000)) return null;
  return parts.map((p, i) =>
    shares[i] === weights[i] ? p : scaleItem(p, shares[i]! / 10),
  );
}
