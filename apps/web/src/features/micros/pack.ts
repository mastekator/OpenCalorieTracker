import {
  MICRO_KEYS,
  fromPrinted,
  type MicroKey,
  type Micros,
  type Printed,
} from '@oct/shared';

/** A typed package value's unit: the module's, or sodium as salt, or vitamin D in IU. */
export type PackUnit = Printed['unit'] | 'salt';
/** Filled form fields in the module's units, per 100 g/ml. */
export type Pack100 = Partial<Record<MicroKey, number>>;

/**
 * A typed value printed for `basis` g/ml, per 100 in the module's unit; `undefined` above
 * the per-100 cap (AC-B.7). Same conversion as the server's label read (ADR-0064 §2).
 */
export function packPer100(
  key: MicroKey,
  value: number,
  unit: PackUnit,
  basis: number,
): number | undefined {
  const v = fromPrinted(
    [
      unit === 'salt'
        ? { key: 'salt', value, unit: 'g' }
        : { key, value, unit },
    ],
    basis,
  )?.[key];
  return v === undefined ? undefined : (v * 100) / basis;
}

/** Per-100 values at `grams`. */
export const packAt = (p: Pack100, grams: number): Pack100 =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (v * grams) / 100]));

/**
 * «From the package» over the dish's micros (ADR-0064 §6): a filled key replaces the value,
 * counts fully (no `known` share) and goes in `label`; the rest stays as it was.
 */
export function mergePack(
  m: Micros | null | undefined,
  filled: Pack100,
): Micros | undefined {
  const keys = MICRO_KEYS.filter((k) => filled[k] !== undefined);
  if (!keys.length) return m ?? undefined;
  const out: Micros = { ...m };
  for (const k of keys) out[k] = filled[k];
  const known = { ...m?.known };
  // An absent share is 1: the package value is the whole of it.
  for (const k of keys) delete known[k];
  if (Object.keys(known).length) out.known = known;
  else delete out.known;
  out.label = MICRO_KEYS.filter(
    (k) => keys.includes(k) || m?.label?.includes(k),
  );
  return out;
}
