import {
  DISH_GRAMS,
  amountGrams,
  amountModes,
  packPrefsSchema,
  type Amount,
  type AmountMode,
  type FoodHit,
  type Product,
} from '@oct/shared';
import { parseDecimal } from '../FormList/FormList';

/** ± in each mode: ¼ package, ½ serving, 1 piece (ADR-0037 §5). */
export const STEP = { pack: 0.25, serving: 0.5, piece: 1 } as const;
type CountMode = keyof typeof STEP;

/** At most 10 packages (AC-3.2); servings and pieces up to the dish limit. */
function maxOf(p: Product, mode: CountMode) {
  if (mode === 'pack') return 10;
  const unit = amountGrams(p, { mode, value: 1 });
  return Math.max(
    STEP[mode],
    Math.floor(DISH_GRAMS.max / unit / STEP[mode]) * STEP[mode],
  );
}

/** One step from `a` in its mode, to the next step on the grid (⅓ + ¼ → ½); never under one step. */
export function stepAmount(p: Product, a: Amount, dir: 1 | -1): Amount {
  if (a.mode === 'weight') return a;
  const step = STEP[a.mode];
  // Round off float noise first, so 0.75 / 0.25 is exactly 3.
  const steps = Math.round((a.value / step) * 1000) / 1000;
  const next = (dir > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * step;
  return {
    mode: a.mode,
    value: Math.max(step, Math.min(maxOf(p, a.mode), next)),
  };
}

/** The same grams in another mode, rounded to its step (e.g. 100 g of a 200 g pack → ½). */
export function toMode(p: Product, mode: AmountMode, grams: number): Amount {
  if (mode === 'weight') return { mode, value: Math.round(grams) };
  const step = STEP[mode];
  const units = grams / amountGrams(p, { mode, value: 1 });
  return {
    mode,
    value: Math.max(
      step,
      Math.min(maxOf(p, mode), Math.round(units / step) * step),
    ),
  };
}

/** The product allows more than grams: the row counts in shares. */
export const hasShares = (p: Product | undefined): p is Product =>
  !!p && amountModes(p).length > 1;

/** The sheet's modes: «Pieces» too while the count is unknown, to ask it (OCT-380 3.3). */
export function pickerModes(p: Product): AmountMode[] {
  const modes = amountModes(p);
  if (modes.includes('piece') || p.pieces === 1) return modes;
  return [...modes.slice(0, -1), 'piece', 'weight'];
}

/** The pick remembered for the code: «same as last time» (OCT-380 1.2). */
export const isLast = (p: Product, a: Amount) =>
  !!p.last &&
  p.last.mode === a.mode &&
  Math.abs(p.last.value - a.value) < 0.001;

/** Typed package weight in whole grams or ml, rounded before the check so 1–5000 holds for ounces too (E-7.6); null: invalid. */
export function parsePackG(s: string | null, toG: (n: number) => number) {
  const n = s === null ? null : parseDecimal(s.trim());
  const g = n === null ? NaN : Math.round(toG(n));
  return packPrefsSchema.shape.packG.safeParse(g).success ? g : null;
}

/** Typed piece count, a whole 1–1000; null: invalid. */
export function parsePieces(s: string | null) {
  const n = s === null ? null : parseDecimal(s.trim());
  return n !== null && packPrefsSchema.shape.pieces.safeParse(n).success
    ? n
    : null;
}

/** A household portion of a database food: «1 pc ≈ 180 g» (ADR-0042 §2). */
export type Portion = FoodHit['portions'][number];

/** The sheet's portion segments: the first weight of each kind, in the data's order, at most 3 (OCT-602). */
export function foodPortions(portions: Portion[]): Portion[] {
  const out: Portion[] = [];
  for (const p of portions)
    if (!out.some((o) => o.kind === p.kind)) out.push(p);
  return out.slice(0, 3);
}

/** A database food as a product: the picked portion is its serving, no package. */
export const foodProduct = (f: FoodHit, kind: Portion | null): Product => ({
  code: '',
  name: f.name,
  brand: null,
  kcal100: f.kcal100,
  protein100: f.protein100,
  fat100: f.fat100,
  carbs100: f.carbs100,
  per: f.per,
  servingG: kind?.g ?? null,
  servingText: null,
});

/** `grams` as a count of `g` portions on the ½ grid; null when they do not divide (tolerance, not `%` on floats). */
function halves(grams: number, g: number) {
  const twice = (grams / g) * 2;
  const n = Math.round(twice);
  return n >= 1 && Math.abs(twice - n) < 0.01 ? n / 2 : null;
}

/** Where the sheet opens: last grams as the first kind they divide into by ½, else as grams; none → 1 of the first kind, or 100 g. */
export function foodAmount(f: FoodHit): {
  kind: Portion | null;
  amount: Amount;
} {
  const kinds = foodPortions(f.portions);
  if (f.last === null)
    return kinds[0]
      ? { kind: kinds[0], amount: { mode: 'serving', value: 1 } }
      : { kind: null, amount: { mode: 'weight', value: 100 } };
  for (const k of kinds) {
    const value = halves(f.last, k.g);
    if (value !== null) return { kind: k, amount: { mode: 'serving', value } };
  }
  return { kind: null, amount: { mode: 'weight', value: f.last } };
}

/** Another kind keeps the grams: to the nearest ½ of it, at least ½; grams exactly. */
export const toKind = (grams: number, kind: Portion | null): Amount =>
  kind
    ? {
        mode: 'serving',
        value: Math.max(0.5, Math.round((grams / kind.g) * 2) / 2),
      }
    : { mode: 'weight', value: grams };
