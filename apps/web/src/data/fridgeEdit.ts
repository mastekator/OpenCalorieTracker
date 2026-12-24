import {
  fridgeItemSchema,
  type FridgeItem,
  type FridgeItemUpdate,
} from '@oct/shared';
import { ApiError } from '../api/client';

type Fields = Omit<FridgeItemUpdate, 'baseRev'>;

/** Fields that mean something only together: they are kept or replaced as one (OCT-1281). */
const GROUPS = {
  name: (i: Fields) => ({ name: i.name }),
  amount: (i: Fields) => ({ qty: i.qty, unit: i.unit, pieceG: i.pieceG }),
  nutrition: (i: Fields) => ({
    per100: i.per100,
    source: i.source,
    foodId: i.foodId,
    barcode: i.barcode,
  }),
};
export type FridgeGroup = keyof typeof GROUPS;
const NAMES = Object.keys(GROUPS) as FridgeGroup[];

const same = (group: FridgeGroup, a: Fields, b: Fields) => {
  const text = (i: Fields) => {
    const p = i.per100;
    return JSON.stringify({
      ...GROUPS[group](i),
      ...(group === 'nutrition' && {
        per100: p && [p.kcal, p.proteinG, p.fatG, p.carbsG],
      }),
    });
  };
  return text(a) === text(b);
};

/**
 * The user's edit of `base` put on top of `now`, what the server has instead. `mine` are the groups
 * the user changed, `theirs` the ones changed meanwhile, `conflicts` both, to different values.
 */
export function mergeFridgeEdit(
  base: FridgeItem,
  input: FridgeItemUpdate,
  now: FridgeItem,
) {
  // An untouched amount is not sent (OCT-885).
  const edited = { ...input, qty: input.qty ?? base.qty };
  const mine = NAMES.filter((g) => !same(g, base, edited));
  const theirs = NAMES.filter((g) => !same(g, base, now));
  const update = { ...input };
  for (const g of NAMES)
    if (!mine.includes(g)) Object.assign(update, GROUPS[g](now));
  if (!mine.includes('amount')) update.qty = undefined;
  return {
    update,
    mine,
    theirs,
    conflicts: mine.filter((g) => theirs.includes(g) && !same(g, edited, now)),
  };
}

/** The item as the server has it when `err` says that it changed since the edit started. */
export const fridgeConflict = (err: unknown) =>
  err instanceof ApiError && err.code === 'fridge_conflict'
    ? fridgeItemSchema.safeParse(err.details).data
    : undefined;
