import { nameKey, type Meal, type MealPatch } from '../meals.js';
import { groupDishes, normalizeParts, type DishGroup } from './parts.js';

/** What a user edit can change; ids, totals, illustrations and `recalcOffer` are left out (ADR-0022 §2). */
export type MealContent = Pick<
  Meal,
  'mealType' | 'eatenAt' | 'tzOffsetMin' | 'localDate'
> & {
  photo: { id: string } | null;
  split?: boolean;
  items: (Pick<
    Meal['items'][number],
    | 'name'
    | 'grams'
    | 'unit'
    | 'kcal'
    | 'proteinG'
    | 'fatG'
    | 'carbsG'
    | 'givenG'
  > & { partOf?: { id: string; name: string } | null })[];
};

/** The meal as `patch` would leave it, with the same fields the server writes in `PATCH`. */
export function applyMealPatch(
  meal: MealContent,
  patch: MealPatch,
): MealContent {
  return {
    mealType: patch.mealType ?? meal.mealType,
    eatenAt: 'eatenAt' in patch ? patch.eatenAt : meal.eatenAt,
    tzOffsetMin: 'eatenAt' in patch ? patch.tzOffsetMin : meal.tzOffsetMin,
    localDate: 'eatenAt' in patch ? patch.localDate : meal.localDate,
    photo: patch.photoId !== undefined ? { id: patch.photoId } : meal.photo,
    split: patch.split ?? meal.split,
    items: patch.items
      ? normalizeParts(patch.items).map((i) =>
          i.source === 'quick'
            ? { ...i, grams: null, unit: null }
            : { ...i, unit: i.unit ?? 'g' },
        )
      : meal.items,
  };
}

/** Same type, time, photo, split mark and dishes in order: a repeat of an applied edit, not a conflict. */
export function sameMealContent(a: MealContent, b: MealContent): boolean {
  return (
    a.mealType === b.mealType &&
    Date.parse(a.eatenAt) === Date.parse(b.eatenAt) &&
    a.tzOffsetMin === b.tzOffsetMin &&
    a.localDate === b.localDate &&
    (a.photo?.id ?? null) === (b.photo?.id ?? null) &&
    !!a.split === !!b.split &&
    a.items.length === b.items.length &&
    a.items.every((x, i) => sameDish(x, b.items[i]!))
  );
}

type Dish = MealContent['items'][number];

const sameDish = (x: Dish, y: Dish) =>
  sameFood(x, y) &&
  x.partOf?.id === y.partOf?.id &&
  x.partOf?.name === y.partOf?.name;

/** The row's own data, whatever dish it is a part of. */
const sameFood = (x: Dish, y: Dish) =>
  x.name === y.name &&
  x.grams === y.grams &&
  x.unit === y.unit &&
  x.kcal === y.kcal &&
  x.proteinG === y.proteinG &&
  x.fatG === y.fatG &&
  x.carbsG === y.carbsG &&
  (x.givenG ?? 0) === (y.givenG ?? 0);

/** One dish of two versions: null on a side that lacks it (added or removed). */
export type DishDiff<D extends Dish = Dish> = {
  mine: D | null;
  theirs: D | null;
  changed: boolean;
};

/**
 * A dish with parts of two versions (ADR-0084 §2): null on a side that has no such dish. A part
 * with both sides is there: as a row of its own when its `partOf` is null.
 */
export type WholeDiff<D extends Dish = Dish> = {
  mine: DishGroup<D> | null;
  theirs: DishGroup<D> | null;
  changed: boolean;
  parts: DishDiff<D>[];
};

/**
 * Two versions of a meal for the conflict screen (ADR-0022 §4): which fields differ, and the dishes.
 * Dishes with parts pair by `id`, then by name, their parts within the pair; the rest by `nameKey`,
 * repeated names in order. Mine come in their order, then the dishes only theirs have.
 */
export function diffMeals<M extends MealContent>(mine: M, theirs: M) {
  type D = M['items'][number];
  type Group = DishGroup<D>;
  const fields = (['mealType', 'eatenAt', 'photo'] as const).filter((f) =>
    f === 'mealType'
      ? mine.mealType !== theirs.mealType
      : f === 'eatenAt'
        ? Date.parse(mine.eatenAt) !== Date.parse(theirs.eatenAt) ||
          mine.tzOffsetMin !== theirs.tzOffsetMin ||
          mine.localDate !== theirs.localDate
        : (mine.photo?.id ?? null) !== (theirs.photo?.id ?? null),
  );
  const left = normalizeParts<D>(mine.items);
  const right = normalizeParts<D>(theirs.items);
  const groups = groupDishes<D>(left);
  const others = groupDishes<D>(right);

  const twins = new Map<Group, Group>();
  const free = others.filter((g) => g.partOf);
  type Part = NonNullable<Dish['partOf']>;
  for (const same of [
    (a: Part, b: Part) => a.id === b.id,
    (a: Part, b: Part) => nameKey(a.name) === nameKey(b.name),
  ])
    for (const g of groups) {
      if (!g.partOf || twins.has(g)) continue;
      const i = free.findIndex((o) => same(g.partOf!, o.partOf!));
      if (i >= 0) twins.set(g, free.splice(i, 1)[0]!);
    }
  const twinIds = new Map(
    [...twins].map(([g, o]) => [g.partOf!.id, o.partOf!.id]),
  );

  // Positions of the paired rows, both ways.
  const to = new Map<number, number>();
  const from = new Map<number, number>();
  const pair = (fits: (m: D, t: D) => boolean) =>
    left.forEach((m, i) => {
      if (to.has(i)) return;
      const j = right.findIndex(
        (t, j) =>
          !from.has(j) && nameKey(t.name) === nameKey(m.name) && fits(m, t),
      );
      if (j < 0) return;
      to.set(i, j);
      from.set(j, i);
    });
  pair(
    (m, t) =>
      !!m.partOf && !!t.partOf && twinIds.get(m.partOf.id) === t.partOf.id,
  );
  // A dish taken apart in one version: its parts are rows of their own there, not gone.
  pair((m, t) => !m.partOf !== !t.partOf && sameFood(m, t));
  pair((m, t) => !m.partOf && !t.partOf);
  pair((m, t) => !m.partOf !== !t.partOf);

  const row = (i?: number, j?: number): DishDiff<D> => {
    const m = i === undefined ? null : left[i]!;
    const t = j === undefined ? null : right[j]!;
    return { mine: m, theirs: t, changed: !m || !t || !sameFood(m, t) };
  };
  const whole = (m: Group | null, t: Group | null): WholeDiff<D> => {
    const parts = [
      ...(m?.at ?? []).map((i) => row(i, to.get(i))),
      ...(t?.at ?? [])
        .filter((j) => !m?.at.includes(from.get(j)!))
        .map((j) => row(from.get(j), j)),
    ].map((p) =>
      // In the dish in one version, beside it in the other.
      m && t && !p.mine?.partOf !== !p.theirs?.partOf
        ? { ...p, changed: true }
        : p,
    );
    return {
      mine: m,
      theirs: t,
      parts,
      changed:
        m?.partOf?.name !== t?.partOf?.name || parts.some((p) => p.changed),
    };
  };
  const dishes: (DishDiff<D> | WholeDiff<D>)[] = [];
  for (const g of groups) {
    const j = to.get(g.at[0]!);
    if (g.partOf) dishes.push(whole(g, twins.get(g) ?? null));
    // Paired with a part: shown in that part's dish.
    else if (j === undefined || !right[j]!.partOf) dishes.push(row(g.at[0], j));
  }
  for (const g of others) {
    if (g.partOf) {
      if (free.includes(g)) dishes.push(whole(null, g));
    } else if (!from.has(g.at[0]!)) dishes.push(row(undefined, g.at[0]));
  }
  return { fields, dishes };
}
