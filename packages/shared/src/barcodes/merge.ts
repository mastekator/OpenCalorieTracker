import type { AiQuestion, RecognizedDish } from '../recognition.js';
import { normalizeParts } from '../meals/parts.js';
import { scaleMicros } from '../micros/micros.js';
import { round1, type DishUnit } from '../units.js';
import { amountGrams, defaultAmount } from './amount.js';
import type {
  BarcodeLookup,
  PhotoBarcodesResponse,
  Product,
} from './barcodes.js';

/** A recognized dish with the package hints of ADR-0034 §2. */
export type PackageHintDish = RecognizedDish & {
  /** The code from the `<barcodes>` tag this dish is the package of. */
  barcode?: string | null;
  /** The numbers were read from the package's nutrition table. */
  label?: boolean;
  /** The printed digits that differ from `barcode`, looked up by the server (ADR-0036 §3). */
  printed?: { code: string; result: BarcodeLookup };
  /** Net weight of the whole package printed on it (ADR-0050 §1). */
  packG?: number;
  /** Pieces in the package, when printed (ADR-0050 §1). */
  pieces?: number;
};

/** A dish for the edit screen after `mergePackages`. */
export type MergedDish = Omit<RecognizedDish, 'confidence' | 'ref' | 'unit'> & {
  unit: DishUnit;
  source: 'ai' | 'barcode' | 'label';
  barcode: string | null;
  /** AI dishes only. */
  confidence?: number;
  /** `source: 'barcode'`: whose product the numbers are (OFF needs attribution). */
  from?: NonNullable<BarcodeLookup['from']>;
  /** Found without kcal and no label: the AI's estimate, ask to check it (E-12). */
  check?: true;
  /** A dish without a found product: the printed package weight and pieces, counted in shares (ADR-0050 §2). */
  packG?: number;
  pieces?: number;
  /** Another code the AI read on the package, offered as «Replace» (ADR-0036 §4). */
  alt?: {
    code: string;
    product: Product | null;
    from?: NonNullable<BarcodeLookup['from']>;
  };
};

const NAME_MAX = 80;

/** "Found" in ADR-0036 §4: a product with kcal. */
const isHit = (
  r: BarcodeLookup | undefined,
): r is BarcodeLookup & {
  product: Product & { kcal100: number };
  from: NonNullable<BarcodeLookup['from']>;
} => r?.product?.kcal100 != null && r.from != null;

export function fromProduct(
  product: Product,
  kcal100: number,
  fallbackName: string,
) {
  const grams = amountGrams(product, defaultAmount(product));
  const of = (per100: number | null) => round1(((per100 ?? 0) * grams) / 100);
  const micros = scaleMicros(product.micros, (v) => (v * grams) / 100);
  return {
    name: (product.name ?? product.brand ?? fallbackName).slice(0, NAME_MAX),
    grams,
    kcal: of(kcal100),
    proteinG: of(product.protein100),
    fatG: of(product.fat100),
    carbsG: of(product.carbs100),
    unit: product.per,
    // Nutrition per 100 ml: a drink, it counts toward water (OCT-597).
    ...(product.per === 'ml' && { drink: true }),
    ...(product.per === 'ml' && product.alcohol && { alcohol: true }),
    ...(micros && { micros }),
  };
}

/**
 * Glues the AI's dishes and the products found by the photo's barcodes (ADR-0034 §2).
 * One code gives one dish (E-11): later AI dishes with the same code are dropped.
 * A row with a package on it stands apart from the dish on its plate (ADR-0084 §3).
 * `from` gets, for each glued AI dish, its index in `dishes`, to move questions with it (OCT-1198).
 */
export function mergePackages(
  dishes: PackageHintDish[],
  lookups: PhotoBarcodesResponse['codes'],
  from: number[] = [],
): MergedDish[] {
  const found = new Map<string, BarcodeLookup>();
  for (const { code, result } of lookups)
    if (!found.has(code)) found.set(code, result);
  const used = new Set<string>();
  const out: MergedDish[] = [];

  const push = (i: number, d: MergedDish) => {
    out.push(d);
    from.push(i);
  };
  for (const [i, dish] of dishes.entries()) {
    const { barcode = null, label, confidence } = dish;
    const { name, grams, kcal, proteinG, fatG, carbsG } = dish;
    const unit: DishUnit = dish.unit === 'ml' ? 'ml' : 'g';
    const values = {
      name,
      grams,
      kcal,
      proteinG,
      fatG,
      carbsG,
      unit,
      // Lost here, every photo drink came to the edit screen as food (OCT-593).
      ...(dish.drink && { drink: true }),
      ...(dish.drink && dish.alcohol && { alcohol: true }),
    };
    // Lost here, every photo dish came to the edit screen without them (OCT-1268).
    const aiOnly = {
      ...(typeof dish.fiberG === 'number' && { fiberG: dish.fiberG }),
      ...(dish.mayContain && { mayContain: dish.mayContain }),
      ...(dish.micros && { micros: dish.micros }),
    };
    // Lost on a label dish, so a package with its table read had no shares (OCT-914).
    const pack = {
      ...(dish.packG && { packG: dish.packG }),
      ...(dish.packG && dish.pieces && { pieces: dish.pieces }),
    };
    if (barcode !== null) {
      if (used.has(barcode)) continue;
      used.add(barcode);
    }
    const lookup = barcode === null ? undefined : found.get(barcode);
    const printed =
      dish.printed && !used.has(dish.printed.code) ? dish.printed : undefined;
    // ADR-0036 §4: the printed code's product wins over a decoder's code that found none.
    if (printed && isHit(printed.result) && !isHit(lookup)) {
      used.add(printed.code);
      const { product, from } = printed.result;
      push(i, {
        ...fromProduct(product, product.kcal100, values.name),
        source: 'barcode',
        barcode: printed.code,
        from,
      });
      continue;
    }
    const alt =
      printed && barcode !== null
        ? isHit(lookup)
          ? isHit(printed.result)
            ? {
                code: printed.code,
                product: printed.result.product,
                from: printed.result.from,
              }
            : undefined
          : { code: printed.code, product: null }
        : undefined;
    const product = lookup?.product ?? null;
    const from = lookup?.from ?? null;
    if (product?.kcal100 != null && from) {
      push(i, {
        ...fromProduct(product, product.kcal100, values.name),
        source: 'barcode',
        barcode,
        from,
        ...(alt && { alt }),
      });
    } else if (label) {
      const name = product?.name?.slice(0, NAME_MAX) ?? values.name;
      push(i, {
        ...values,
        name,
        unit: product?.per ?? unit,
        ...(product?.per === 'ml' && { drink: true }),
        ...(product?.per === 'ml' && product.alcohol && { alcohol: true }),
        // The printed vitamins and minerals, lost here before (OCT-1113).
        ...(dish.micros && { micros: dish.micros }),
        source: 'label',
        barcode,
        ...(alt && { alt }),
        ...pack,
      });
    } else if (product) {
      const name = product.name?.slice(0, NAME_MAX) ?? values.name;
      push(i, {
        ...values,
        ...aiOnly,
        name,
        unit: product.per,
        source: 'ai',
        barcode,
        confidence,
        check: true,
        ...(alt && { alt }),
      });
    } else {
      push(i, {
        ...values,
        ...aiOnly,
        source: 'ai',
        barcode,
        confidence,
        ...(alt && { alt }),
        // Gross → edible the server applied (ADR-0039 §5); a package has no inedible parts.
        ...(dish.edible && { edible: dish.edible }),
        ...pack,
        // Lost here, a dish came to the edit screen as separate rows (OCT-1426).
        ...(barcode === null &&
          !dish.printed &&
          dish.partOf && { partOf: dish.partOf }),
      });
    }
  }

  // A product without kcal and no AI dish has no numbers: the client offers the label from `lookups`.
  for (const [code, { product, from }] of found) {
    if (used.has(code) || product?.kcal100 == null || !from) continue;
    out.push({
      ...fromProduct(product, product.kcal100, code),
      source: 'barcode',
      barcode: code,
      from,
    });
  }
  return normalizeParts(out);
}

/** Questions about the AI's dishes, pointed at the glued ones; a dropped dish's question goes (OCT-1198). */
export const remapQuestions = (questions: AiQuestion[], from: number[]) =>
  questions.flatMap((q) => {
    const dish = from.indexOf(q.dish);
    return dish < 0 ? [] : [{ ...q, dish }];
  });
