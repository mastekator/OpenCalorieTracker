import { scaleMicros, type Micros } from '../micros/micros.js';
import { scaleItem, type Nutrients } from '../nutrition.js';
import { round1 } from '../units.js';

/** A stored dish or one about to be saved; a quick dish has no `grams`. */
type Splittable = Nutrients & {
  grams?: number | null;
  aiGrams?: number | null;
  givenG?: number | null;
};

/**
 * `mine` of `parts` out of `total` whole units; null when either share is below one unit, checked in
 * integers before rounding. The rounded shares are then at least one unit too.
 */
const share = (
  total: number,
  parts: number,
  mine: number,
  round: (v: number) => number,
) =>
  total * mine < parts || total * (parts - mine) < parts
    ? null
    : round((total * mine) / parts);

/** Grams are stored with one decimal, so they are shared in tenths: [mine, given]. */
const shareGrams = (
  grams: number,
  parts: number,
  mine: number,
): [number, number] | null => {
  const total = Math.round(grams * 10);
  const kept = share(total, parts, mine, Math.round);
  return kept === null ? null : [kept / 10, (total - kept) / 10];
};

/** The whole minus my share, so nothing is lost to rounding (AC-B.4). */
const rest = (whole: Nutrients, mine: Nutrients): Nutrients => {
  const micros = scaleMicros(
    whole.micros,
    (v, k) => v - (mine.micros?.[k] ?? 0),
  );
  return {
    kcal: whole.kcal - mine.kcal,
    proteinG: whole.proteinG - mine.proteinG,
    fatG: whole.fatG - mine.fatG,
    carbsG: whole.carbsG - mine.carbsG,
    ...(micros && { micros }),
  };
};

function splitItem<T extends Splittable>(
  item: T,
  parts: number,
  mine: number,
): { mine: T; given: T } | null {
  if (item.grams == null) {
    // Only kcal: whole ones, mine rounded up; the macros by the parts (AC-B.6).
    const kcal = share(item.kcal, parts, mine, Math.ceil);
    if (kcal === null) return null;
    const kept = {
      ...item,
      kcal,
      proteinG: (item.proteinG * mine) / parts,
      fatG: (item.fatG * mine) / parts,
      carbsG: (item.carbsG * mine) / parts,
    };
    return { mine: kept, given: { ...item, ...rest(item, kept) } };
  }
  const grams = shareGrams(item.grams, parts, mine);
  if (!grams) return null;
  const { micros, aiGrams, givenG, ...dish } = item;
  const ai = aiGrams == null ? null : shareGrams(aiGrams, parts, mine);
  const kept = scaleItem({ ...dish, micros, grams: item.grams }, grams[0]);
  return {
    mine: {
      ...kept,
      ...(ai && { aiGrams: ai[0] }),
      givenG: round1((givenG ?? 0) + grams[1]),
    } as unknown as T,
    given: {
      ...dish,
      ...rest(item, kept),
      grams: grams[1],
      ...(ai && { aiGrams: ai[1] }),
    } as unknown as T,
  };
}

/**
 * Splits dishes into `parts`, `mine` of them kept (ADR-0073 §1); null when a share of any dish is
 * too small: under 0.1 g, or 1 kcal of a dish without grams. Unknown values stay unknown on both
 * sides, `aiGrams` too when a share of it is too small. `givenG` of mine adds up over repeated splits.
 */
export function splitItems<T extends Splittable>(
  items: T[],
  parts: number,
  mine: number,
): { mine: T[]; given: T[] } | null {
  const out: { mine: T[]; given: T[] } = { mine: [], given: [] };
  for (const item of items) {
    const s = splitItem(item, parts, mine);
    if (!s) return null;
    out.mine.push(s.mine);
    out.given.push(s.given);
  }
  return out;
}
