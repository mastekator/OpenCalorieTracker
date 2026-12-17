import type { Database } from 'better-sqlite3';
import {
  MICRO_KEYS,
  MICRO_MAX_100,
  type DishUnit,
  type EdibleChoice,
  type Micros,
  type PackPrefs,
} from '@oct/shared';

/** What a meal dish or a recipe ingredient teaches the server about the user's products. */
export interface RememberedItem {
  name: string;
  grams: number;
  unit?: DishUnit;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  source: string;
  barcode?: string;
  foodId?: string | null;
  pack?: PackPrefs;
  edible?: EdibleChoice;
  micros?: Micros | null;
}

/**
 * Returns `rememberMicros(userId, code, micros, grams, now)` (ADR-0064 §3): the keys in `label`, per
 * 100 g/ml, merge into the ones remembered for the barcode; other keys stay as they are.
 */
export function microsRememberer(db: Database) {
  const merge = db.prepare(
    `INSERT INTO user_product_micros (user_id, code, micros_100, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, code) DO UPDATE SET
       micros_100 = json_patch(micros_100, excluded.micros_100), updated_at = excluded.updated_at`,
  );
  return (
    userId: number,
    code: string | null | undefined,
    m: Micros | null | undefined,
    grams: number,
    now: number,
  ) => {
    if (!code) return;
    const per100 = labelPer100(m, grams);
    if (Object.keys(per100).length)
      merge.run(userId, code, JSON.stringify(per100), now);
  };
}

/** The `label` keys of `m` per 100 g/ml, as remembered (ADR-0064 §3). */
function labelPer100(m: Micros | null | undefined, grams: number) {
  const per100: Micros = {};
  if (!m?.label?.length || !(grams > 0)) return per100;
  for (const k of m.label) {
    const v = m[k];
    if (v === undefined) continue;
    const n = Math.round((v * 100_000) / grams) / 1000;
    // A value past the per-100 cap is broken, as from any other source (ADR-0053 §3).
    if (n <= MICRO_MAX_100[k]) per100[k] = n;
  }
  return per100;
}

/**
 * Whether an edit brings label values per 100 other than the old entry's (OCT-1114): a mere
 * volume or weight change re-sends the old values scaled and must not undo a newer label.
 * Tolerance: 1% plus a total rounded to 0.1. An old value sent back on purpose is not remembered again.
 */
export function labelChanged(
  next: Micros | null | undefined,
  nextGrams: number,
  prev: Micros | null | undefined,
  prevGrams: number,
) {
  const a = labelPer100(next, nextGrams);
  const b = labelPer100(prev, prevGrams);
  return MICRO_KEYS.some((k) => {
    const x = a[k];
    if (x === undefined) return false;
    const y = b[k];
    return (
      y === undefined ||
      Math.abs(x - y) > 0.01 * Math.max(x, y) + 5 / nextGrams + 5 / prevGrams
    );
  });
}

/**
 * Returns `rememberProduct(userId, code, name, totals, grams, unit, now)`: the user's own product,
 * per 100 g or ml of the unit (ADR-0034 §6, ADR-0038 §2), for meals, recipes and drinks alike.
 */
export function productRememberer(db: Database) {
  const product = db.prepare(
    `INSERT INTO user_products (user_id, code, name, kcal_100, protein_100, fat_100, carbs_100,
       per, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, code) DO UPDATE SET name = excluded.name,
       kcal_100 = excluded.kcal_100, protein_100 = excluded.protein_100,
       fat_100 = excluded.fat_100, carbs_100 = excluded.carbs_100, per = excluded.per,
       updated_at = excluded.updated_at`,
  );
  const per100 = (v: number, g: number) => Math.round((v * 1000) / g) / 10;
  return (
    userId: number,
    code: string,
    name: string,
    t: { kcal: number; proteinG: number; fatG: number; carbsG: number },
    grams: number,
    unit: DishUnit,
    now: number,
  ) =>
    product.run(
      userId,
      code,
      name,
      per100(t.kcal, grams),
      per100(t.proteinG, grams),
      per100(t.fatG, grams),
      per100(t.carbsG, grams),
      unit,
      now,
      now,
    );
}

/**
 * Prepares the statements once and returns `rememberItem(userId, item, now)` (ADR-0040 §2):
 * the user's own product, the pack choice and the edible share, for meals and recipes alike.
 */
export function rememberer(db: Database) {
  // Fields the client did not send keep their stored value; mode and value go as a pair.
  const prefs = db.prepare(
    `INSERT INTO product_prefs (user_id, code, pack_g, pieces, amount_mode, amount_value, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, code) DO UPDATE SET
       pack_g = COALESCE(excluded.pack_g, pack_g),
       pieces = COALESCE(excluded.pieces, pieces),
       amount_mode = COALESCE(excluded.amount_mode, amount_mode),
       amount_value = COALESCE(excluded.amount_value, amount_value),
       updated_at = excluded.updated_at`,
  );
  const edible = db.prepare(
    `INSERT INTO edible_prefs (user_id, key, pct, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, key) DO UPDATE SET pct = excluded.pct, updated_at = excluded.updated_at`,
  );
  const product = productRememberer(db);
  const micros = microsRememberer(db);
  return (userId: number, i: RememberedItem, now: number) => {
    micros(userId, i.barcode, i.micros, i.grams, now);
    if (i.barcode && i.pack)
      prefs.run(
        userId,
        i.barcode,
        i.pack.packG ?? null,
        i.pack.pieces ?? null,
        i.pack.amount?.mode ?? null,
        i.pack.amount?.value ?? null,
        now,
      );
    // The last weight of a food database product, offered first next time (ADR-0042 §5).
    if (i.foodId && i.source === 'food' && i.grams > 0)
      prefs.run(userId, i.foodId, null, null, 'weight', i.grams, now);
    if (i.edible) edible.run(userId, i.edible.key, i.edible.pct, now);
    // Only values the user typed in are remembered; grams > 0: a recipe ingredient may weigh 0 g ("to taste").
    if (
      i.barcode &&
      i.kcal > 0 &&
      i.grams > 0 &&
      (i.source === 'label' || i.source === 'manual')
    )
      product(userId, i.barcode, i.name, i, i.grams, i.unit ?? 'g', now);
  };
}
