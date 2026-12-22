import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { ChefHat, X, Zap } from 'lucide-react';
import {
  amountGrams,
  defaultAmount,
  DISH_GRAMS,
  fromPer100,
  kcalFromMacros,
  macrosMismatch,
  normalizeGtin,
  per100,
  round1,
  scaleMicros,
  type Amount,
  type DishUnit,
  type FoodHit,
  type Micros,
  type Nutrients,
  type Product,
  type Recipe,
  type Units,
} from '@oct/shared';
import { AmountPicker, type Pack } from '../AmountPicker/AmountPicker';
import {
  foodAmount,
  foodPortions,
  foodProduct,
  parsePackG,
  parsePieces,
  type Portion,
} from '../AmountPicker/amount';
import { matchRecipes } from '../../features/kitchen/matchRecipes';
import type { BarcodeResult } from '../../data/products';
import type { HistoryDish } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Badge } from '../Badge/Badge';
import { Banner } from '../Banner/Banner';
import {
  BarcodeField,
  type BarcodePhoto,
  barcodeError,
} from '../BarcodeField/BarcodeField';
import { Button } from '../Button/Button';
import { Field } from '../Field/Field';
import { parseDecimal } from '../FormList/FormList';
import { List, ListRow } from '../List/List';
import { Segment } from '../Segment/Segment';
import { RecipeThumb } from '../RecipeThumb/RecipeThumb';
import { Sheet } from '../Sheet/Sheet';
import { unitOf, useWeight, weightIn } from '../weightUnits';
import { FoodSearch, type SearchFoods, type SearchOff } from './FoodSearch';
import './ManualDishSheet.css';
import { SEP } from '../../i18n/translate';

/**
 * `barcode`: normalized; the server remembers the dish as the user's product (AC-4.5),
 * `unit` as its `per` (ADR-0038 §3).
 */
export type ManualDish = Nutrients & {
  name: string;
  grams: number;
  barcode?: string;
  /** 'ml': `grams` are millilitres (ADR-0038); none: grams, as older records. */
  unit?: DishUnit;
  /** A product found by `barcode`: «How much you ate» and the typed package (OCT-418). */
  amount?: Amount;
  /** Also typed for a code not found: remembered for it like the dish sheet's (ADR-0037 §4). */
  pack?: Pack;
  /** The found product with the typed package: what `amount` is a share of. */
  product?: Product;
  /** Picked from the food database with its values untouched (ADR-0042 §5). */
  foodId?: string;
};
type Basis = 'per100' | 'portion';

/** Last «Per 100 g / Per serving» choice on this device (OCT-16 §4). */
export const BASIS_KEY = 'oct.manualBasis';
/** Above this share kcal and macros disagree: a soft warning (AC-5.4). */
const MISMATCH = 0.3;

/** Comma or dot; '' → 0 for the macros (empty = 0), null when not a number ≥ 0. */
const parse = (text: string, empty: number | null = null) => {
  const n = parseDecimal(text.trim());
  if (n === null) return empty;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

type Fields =
  | 'barcode'
  | 'name'
  | 'weight'
  | 'packG'
  | 'pieces'
  | 'kcal'
  | 'proteinG'
  | 'fatG'
  | 'carbsG'
  | 'fiberG';

type Props = {
  units: Units;
  /** Starting name, e.g. what was typed in the ingredient search. */
  name?: string;
  /** Sheet title; «Add dish manually» by default. */
  title?: string;
  /** «Add» with a valid dish: totals for its weight. */
  onAdd: (dish: ManualDish) => void;
  /** Close button, Esc, scrim, swipe down: the draft is dropped. */
  onClose: () => void;
  /** The user's recipes: recent ones before typing, matches first while typing (OCT-160 3.4). */
  recipes?: Recipe[];
  /** A recipe tapped: the screen opens its portion sheet. */
  onRecipe?: (recipe: Recipe) => void;
  /** Set: the «Barcode» field goes first (OCT-313 §3). */
  lookup?: (code: string) => Promise<BarcodeResult>;
  /** Starting barcode, e.g. read from a photo. */
  barcode?: string;
  /** `barcode` was read from a photo without AI and not found (OCT-313 3.4); who can turn AI on. */
  photoNotFound?: 'admin' | 'user';
  /** «How much you used» in a recipe; «How much you ate» by default. */
  amountTitle?: string;
  /** Set: the sheet opens as a search (OCT-587 §1); «Product database» from it. */
  foods?: SearchFoods;
  /** Set: Open Food Facts by name under the database (OCT-603); only when the user turned OFF on. */
  off?: SearchOff;
  /** «Earlier»: dishes from the diary (findHistoryDishes). */
  history?: (q: string) => Promise<HistoryDish[]>;
  /** «Earlier»: own products on this device. */
  products?: Product[];
  /** Set: «Just kcal» under the name opens the quick form; the typed name becomes its label (OCT-592 §1). */
  onQuick?: (name: string) => void;
  /** «Cooked at home», first in the search (OCT-629 §2); gets the typed name to filter by. */
  cooked?: (name: string) => ReactNode;
  /** The micros module is on: the optional «Fiber» field shows (ADR-0053 §3). */
  microsEnabled?: boolean;
  /** Picked before the sheet opened (the ingredient picker): it opens on the amount. */
  food?: FoodHit;
  /** Found before the sheet opened; pass its code as `barcode` too. */
  product?: Product;
  /** The camera in «Barcode» (BarcodeField `photo`). */
  barcodePhoto?: BarcodePhoto;
  /** A recipe (OCT-1025): a found product opens with the weight empty, its package weight only a hint. */
  blankAmount?: boolean;
};

/** Screen 5 (OCT-16 §4): a dish entered by hand, per 100 g or per serving. The screen mounts it while open. */
export function ManualDishSheet({
  units,
  name: initialName = '',
  title,
  onAdd,
  onClose,
  recipes = [],
  onRecipe,
  lookup,
  barcode: initialBarcode = '',
  photoNotFound,
  amountTitle,
  foods,
  off,
  history,
  products = [],
  onQuick,
  cooked,
  microsEnabled = false,
  food: pickedFood,
  product: pickedProduct,
  barcodePhoto,
  blankAmount,
}: Props) {
  const { t, num } = useT();
  // The switch's choice; a product found by the current barcode sets its own (AC-4).
  const [chosen, setChosen] = useState<DishUnit>('g');
  const [packUnit, setPackUnit] = useState<DishUnit | null>(null);
  const dishUnit = packUnit ?? chosen;
  const w = useWeight(units, dishUnit);
  const { us, ml } = w;
  const [text, setText] = useState<Record<Fields, string>>({
    barcode: initialBarcode,
    name: initialName,
    weight: '',
    kcal: '',
    proteinG: '',
    fatG: '',
    carbsG: '',
    fiberG: '',
    packG: '',
    pieces: '',
  });
  const [basis, setBasis] = useState<Basis>(() =>
    localStorage.getItem(BASIS_KEY) === 'portion' ? 'portion' : 'per100',
  );
  // Errors show after leaving a field or on «Add» (§4).
  const [touched, setTouched] = useState<Partial<Record<Fields, boolean>>>({});
  const refs = useRef<Partial<Record<Fields, HTMLInputElement | null>>>({});
  // The code was looked up and not found: the package fields show (OCT-380 5.2).
  const [notFound, setNotFound] = useState(!!photoNotFound);
  const latest = useRef(text);
  latest.current = text;
  // A product found with kcal: counted by «How much you ate», not typed per 100 g (ADR-0037 §3–4).
  const [prod, setProd] = useState<Product | null>(null);
  const [amount, setAmount] = useState<Amount>({ mode: 'weight', value: 100 });
  const [pickG, setPickG] = useState<number | null>(null);
  const [pack, setPack] = useState<Pack>({});
  // A food picked from the database: counted by its portions, only grams saved (OCT-602).
  const [food, setFood] = useState<FoodHit | null>(null);
  const [kind, setKind] = useState<Portion | null>(null);
  // The query the food was picked from: × goes back to it (OCT-587 2.1).
  const query = useRef('');
  const merged = prod ? { ...prod, ...pack } : food && foodProduct(food, kind);
  // Search first, unless a barcode came with the sheet (OCT-587 §1).
  const [searching, setSearching] = useState(
    !!foods && !initialBarcode && !photoNotFound && !pickedFood,
  );
  // Typed kcal or macros make it the user's own numbers: the link goes (OCT-601).
  const [foodId, setFoodId] = useState<string | null>(null);
  // Per 100 of a dish picked from «Earlier»; dropped with the link when numbers are typed.
  const [micros100, setMicros100] = useState<Micros>();
  const prefilledFiber = useRef('');
  const [autoFind, setAutoFind] = useState(false);
  // After the sheet's own focus on its title: the search opens with the keyboard (OCT-587 1.1).
  useEffect(() => {
    if (searching) refs.current.name?.focus();
    // Once, on open.
  }, []);

  const name = text.name.trim();
  const found = onRecipe ? matchRecipes(recipes, name) : [];
  const weight = parse(text.weight);
  const g = merged ? pickG : weight === null ? null : w.toG(weight);
  const grams =
    g !== null && g >= DISH_GRAMS.min && g <= DISH_GRAMS.max ? g : null;
  const entered = {
    kcal: parse(text.kcal),
    proteinG: parse(text.proteinG, 0),
    fatG: parse(text.fatG, 0),
    carbsG: parse(text.carbsG, 0),
  };
  const askPack = notFound && !!lookup;
  const packG = text.packG.trim() ? parsePackG(text.packG, w.toG) : null;
  const pieces = text.pieces.trim() ? parsePieces(text.pieces) : null;
  const badCode = barcodeError(text.barcode);
  const errors: Partial<Record<Fields, string>> = {
    ...(badCode && { barcode: t(badCode) }),
    ...(!name && { name: t('edit.dish.name_err') }),
    ...(grams === null && {
      weight: t(
        !text.weight.trim()
          ? ml
            ? 'manual_dish.err.volume_empty'
            : 'manual_dish.err.weight_empty'
          : ml
            ? us
              ? 'edit.weight.err_fl_oz'
              : 'edit.weight.err_ml'
            : us
              ? 'edit.weight.err_oz'
              : 'edit.weight.err_g',
      ),
    }),
    // Optional: an empty field is no error.
    ...(askPack &&
      text.packG.trim() &&
      packG === null && { packG: t('edit.dish.pack.err.weight') }),
    ...(askPack &&
      text.pieces.trim() &&
      pieces === null && { pieces: t('edit.dish.pack.err.pieces') }),
  };
  const values: Nutrients = merged
    ? {
        kcal: merged.kcal100!,
        proteinG: merged.protein100 ?? 0,
        fatG: merged.fat100 ?? 0,
        carbsG: merged.carbs100 ?? 0,
      }
    : (entered as Nutrients);
  const totals =
    grams === null
      ? null
      : merged || basis === 'per100'
        ? fromPer100(values, grams)
        : values;
  for (const k of ['kcal', 'proteinG', 'fatG', 'carbsG'] as const)
    if (merged) continue;
    else if (entered[k] === null)
      errors[k] = t(
        k === 'kcal' && !text.kcal.trim()
          ? 'manual_dish.err.kcal_empty'
          : 'manual_dish.err.number',
      );
    // Over the API limits the queued meal would be refused (mealItemInputSchema).
    else if (totals && totals[k] > (k === 'kcal' ? 10000 : 1000))
      errors[k] = t('manual_dish.err.too_big');
  // Empty is «no data», not zero; on the same basis as kcal, at most the dish's own weight.
  // A picked product or food hides the form, its typed fiber with it.
  // The prefilled per-100 string is rounded: untouched, the exact micros100 fiber stands.
  const typedFiber =
    microsEnabled &&
    !merged &&
    text.fiberG.trim() !== '' &&
    !(
      micros100?.fiberG !== undefined && text.fiberG === prefilledFiber.current
    );
  const fiber = typedFiber ? parse(text.fiberG) : null;
  const fiberG =
    fiber === null || grams === null
      ? null
      : basis === 'per100'
        ? (fiber * grams) / 100
        : fiber;
  if (typedFiber)
    if (fiber === null) errors.fiberG = t('manual_dish.err.number');
    else if (fiberG !== null && fiberG > grams!)
      errors.fiberG = t('manual_dish.err.too_big');
  const shown = (k: Fields) => (touched[k] ? errors[k] : undefined);
  // Only with macros entered: kcal alone is not a mismatch.
  const anyMacro = !!(
    text.proteinG.trim() ||
    text.fatG.trim() ||
    text.carbsG.trim()
  );
  const mismatch =
    !merged &&
    anyMacro &&
    Object.values(entered).every((v) => v !== null) &&
    macrosMismatch(values.kcal, values.proteinG, values.fatG, values.carbsG) >
      MISMATCH;

  const set = (k: Fields) => (e: { target: { value: string } }) => {
    if (k === 'kcal' || k === 'proteinG' || k === 'fatG' || k === 'carbsG') {
      setFoodId(null);
      // Own numbers: only keys read from the package stay, the rest was the source's (ADR-0064 §2, E-6).
      // A photo estimate comes from the food and its weight, not from kcal: it stays (ADR-0074 §5).
      setMicros100((m) =>
        m?.photo
          ? m
          : scaleMicros(m, (v, key) =>
              m?.label?.includes(key) ? v : undefined,
            ),
      );
    }
    // A typed fiber is no longer the database's numbers, but the other micros stay.
    if (k === 'fiberG') setFoodId(null);
    setText((s) => ({ ...s, [k]: e.target.value }));
  };
  const blur = (k: Fields) => () => {
    // Leaving an empty search (e.g. for a cooked row's «⋯») isn't a mistake yet.
    if (searching && !text[k]) return;
    setTouched((s) => ({ ...s, [k]: true }));
  };

  const add = () => {
    if (searching) return;
    const first = (Object.keys(text) as Fields[]).find((k) => errors[k]);
    if (first || !totals || grams === null) {
      // Render the errors first, so focusing reads them via aria-describedby (WCAG 3.3.1).
      flushSync(() =>
        setTouched(Object.fromEntries(Object.keys(text).map((k) => [k, true]))),
      );
      // A found product's weight lives in the amount picker, not in `refs` (OCT-1025).
      if (first)
        (
          refs.current[first] ??
          document.querySelector<HTMLInputElement>('.portion__grams input')
        )?.focus();
      return;
    }
    if (!merged) localStorage.setItem(BASIS_KEY, basis);
    // Micros per 100: a food's from the database, a product's from Open Food Facts.
    const m100 = food ? food.micros100 : merged ? merged.micros : micros100;
    const micros = scaleMicros(m100, (v) => (v * grams) / 100);
    const code = normalizeGtin(text.barcode);
    onAdd({
      ...(code && { barcode: code }),
      name,
      grams: round1(grams),
      ...unitOf(merged ? merged.per : dishUnit),
      // Not a product of the user's: no `product`, so it stays out of «my products».
      ...(prod && merged && { amount, pack, product: merged }),
      ...(foodId && (!merged || food) && { foodId }),
      ...((micros || fiberG !== null) && {
        // Typed fiber is exact: share 1, which scaleMicros drops from `known`.
        micros: scaleMicros(
          {
            ...micros,
            ...(fiberG !== null && {
              fiberG: round1(fiberG),
              known: { ...micros?.known, fiberG: 1 },
            }),
          },
          (v) => v,
        ),
      }),
      kcal: round1(totals.kcal),
      proteinG: round1(totals.proteinG),
      fatG: round1(totals.fatG),
      carbsG: round1(totals.carbsG),
      ...(code &&
        askPack &&
        (packG || pieces) && {
          pack: { ...(packG && { packG }), ...(pieces && { pieces }) },
        }),
    });
  };

  // Fills only what is still empty, per 100 g; the weight is the package serving (OCT-313 3.2).
  const fillFrom = ({ product }: Pick<BarcodeResult, 'product'>) => {
    setNotFound(!product);
    if (!product) return refs.current.name?.focus();
    // The fields as they are now: the user may have typed while the lookup ran.
    const text = latest.current;
    const empty = (k: Fields) => !text[k].trim();
    // Found with kcal: it beats numbers typed by hand, only a typed name stays (OCT-418).
    if (product.kcal100 != null) {
      const a = defaultAmount(product);
      setProd(product);
      setPack({});
      // Blank: grams empty, a mode switch starts from the default amount's grams.
      setAmount(
        blankAmount ? { mode: 'weight', value: amountGrams(product, a) } : a,
      );
      setPickG(blankAmount ? null : amountGrams(product, a));
      if (empty('name'))
        setText({ ...text, name: product.name ?? product.brand ?? '' });
      return;
    }
    // Calories typed by hand keep their basis: the macros per 100 g would not match them.
    const per100 = empty('kcal');
    const put = (k: Fields, v: string | number | null) =>
      empty(k) && v !== null && (per100 || k === 'name' || k === 'weight')
        ? String(v)
        : text[k];
    setPackUnit(product.per);
    const g = amountGrams(product, defaultAmount(product));
    setText({
      ...text,
      name: put('name', product.name ?? product.brand),
      weight: blankAmount
        ? text.weight
        : put('weight', weightIn(units, product.per).show(g)),
      kcal: put('kcal', product.kcal100),
      proteinG: put('proteinG', product.protein100),
      fatG: put('fatG', product.fat100),
      carbsG: put('carbsG', product.carbs100),
    });
    if (per100) setBasis('per100');
  };

  // A search row picked: the form per 100 g / ml with the weight focused (OCT-601).
  const fillPer100 = (
    name: string,
    v: Nutrients,
    unit: DishUnit,
    grams: number,
    food: string | null,
    m100?: Micros,
  ) => {
    prefilledFiber.current =
      m100?.fiberG === undefined ? '' : String(round1(m100.fiberG));
    flushSync(() => {
      setSearching(false);
      setMicros100(m100);
      setChosen(unit);
      setBasis('per100');
      setFoodId(food);
      setText((s) => ({
        ...s,
        name,
        weight: String(round1(weightIn(units, unit).show(grams))),
        kcal: String(round1(v.kcal)),
        proteinG: String(round1(v.proteinG)),
        fatG: String(round1(v.fatG)),
        carbsG: String(round1(v.carbsG)),
        fiberG: prefilledFiber.current,
      }));
    });
    refs.current.weight?.focus();
  };
  const pickFood = (f: FoodHit) => {
    const start = foodAmount(f);
    query.current = text.name;
    setSearching(false);
    setFood(f);
    setFoodId(f.id);
    setKind(start.kind);
    setAmount(start.amount);
    setPickG(amountGrams(foodProduct(f, start.kind), start.amount));
    setText((s) => ({ ...s, name: f.name }));
  };
  // × on the picked food: the search again, with the same query.
  const unpickFood = () => {
    flushSync(() => {
      setFood(null);
      setFoodId(null);
      setSearching(true);
      setText((s) => ({ ...s, name: query.current }));
    });
    refs.current.name?.focus();
  };
  // «Change» under the per-100 line: the usual fields with these values and grams.
  const editFood = (f: FoodHit) => {
    setFood(null);
    fillPer100(
      f.name,
      {
        kcal: f.kcal100,
        proteinG: f.protein100,
        fatG: f.fat100,
        carbsG: f.carbs100,
      },
      f.per,
      pickG ?? 100,
      f.id,
      f.micros100,
    );
  };
  const pickHistory = (d: HistoryDish) =>
    fillPer100(
      d.name,
      {
        kcal: (d.kcal * 100) / d.grams,
        proteinG: (d.proteinG * 100) / d.grams,
        fatG: (d.fatG * 100) / d.grams,
        carbsG: (d.carbsG * 100) / d.grams,
      },
      d.unit ?? 'g',
      d.grams,
      d.foodId ?? null,
      scaleMicros(d.micros, (v) => (v * 100) / d.grams),
    );
  const pickProduct = (p: Product) => {
    setSearching(false);
    // The product's own name replaces the query.
    latest.current = { ...latest.current, barcode: p.code, name: '' };
    fillFrom({ product: p });
  };
  // Before paint and before any tap: «Add» must never see the sheet without the pick.
  useLayoutEffect(() => {
    if (pickedFood) pickFood(pickedFood);
    else if (pickedProduct) fillFrom({ product: pickedProduct });
    // Once, on open.
  }, []);
  const toForm = () => {
    flushSync(() => setSearching(false));
    refs.current.weight?.focus();
  };

  const required = (label: string) =>
    `${label}${SEP}${t('manual_dish.required')}`;
  const field = (k: Fields) => ({
    ref: (el: HTMLInputElement | null) => {
      refs.current[k] = el;
    },
    value: text[k],
    onChange: set(k),
    onBlur: blur(k),
    error: shown(k),
    autoComplete: 'off',
  });

  const quickRow = onQuick && (
    <List>
      <ListRow
        icon={<Zap />}
        description={t('manual_dish.quick_hint')}
        onClick={() => onQuick(text.name.trim())}
      >
        {t('manual_dish.quick')}
      </ListRow>
    </List>
  );

  const recipeList = found.length > 0 && (
    <List
      title={t(name ? 'manual_dish.recipes' : 'manual_dish.recipes_recent')}
      // The search hint already says it (OCT-587 1.1).
      footer={name || searching ? undefined : t('manual_dish.recipes_footer')}
    >
      {found.map((r) => (
        <ListRow
          key={r.id}
          icon={<RecipeThumb recipe={r} />}
          // Same names differ by kcal per 100 g (OCT-160 3.4); the recent group's title already says «recipes».
          description={
            <>
              {name && (
                <Badge>
                  <ChefHat aria-hidden="true" />
                  {t('manual_dish.recipe')}
                </Badge>
              )}{' '}
              {t('recipes.per100', { k: num(per100(r).kcal) })}
            </>
          }
          onClick={() => onRecipe?.(r)}
        >
          {r.name}
        </ListRow>
      ))}
    </List>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={title ?? t('manual_dish.title')}
      footer={
        searching ? undefined : (
          <Button onClick={add}>{t('manual_dish.add')}</Button>
        )
      }
    >
      {searching ? (
        <div className="manual-dish">
          <Field
            {...field('name')}
            label={t('manual_dish.search.label')}
            type="search"
            maxLength={80}
            placeholder={t('manual_dish.search.ph')}
            action={
              text.name && (
                <button
                  type="button"
                  className="field__action"
                  aria-label={t('manual_dish.search.clear')}
                  onClick={() => {
                    setText((s) => ({ ...s, name: '' }));
                    refs.current.name?.focus();
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )
            }
          />
          {cooked?.(text.name)}
          {quickRow}
          {/* Recent recipes before typing, as before the search (OCT-160 3.4). */}
          {!name && recipeList}
          <FoodSearch
            query={text.name}
            units={units}
            recipes={recipes}
            products={products.filter((p) => p.savedAt)}
            history={history}
            foods={foods}
            off={off}
            onBarcode={
              lookup &&
              ((code) => {
                setText((s) => ({ ...s, barcode: code, name: '' }));
                setAutoFind(true);
                setSearching(false);
              })
            }
            onRecipe={onRecipe}
            onHistory={pickHistory}
            onProduct={pickProduct}
            onFood={pickFood}
            onManual={toForm}
          />
        </div>
      ) : (
        <div className="manual-dish">
          {photoNotFound && (
            <Banner tone="notice">
              {t('manual_dish.barcode.photo_not_found')}
              <br />
              {t(`manual_dish.barcode.ai_for_labels.${photoNotFound}`)}
            </Banner>
          )}
          {lookup && !food && (
            <BarcodeField
              ref={(el) => {
                refs.current.barcode = el;
              }}
              value={text.barcode}
              onChange={(v) => {
                // Now, not on render: a photo's code is followed by `fillFrom` in the same tick.
                latest.current = { ...latest.current, barcode: v };
                setText((s) => ({ ...s, barcode: v }));
                setNotFound(false);
                setProd(null);
                // Another code: the switch opens on the unit the amount is in.
                if (packUnit) setChosen(packUnit);
                setPackUnit(null);
              }}
              onBlur={blur('barcode')}
              error={shown('barcode')}
              lookup={lookup}
              blankAmount={blankAmount}
              onResult={fillFrom}
              autoFind={autoFind}
              photo={barcodePhoto}
            />
          )}
          {food ? (
            <Field
              label={t('manual_dish.name')}
              value={food.name}
              locked
              hint={t('manual_dish.from_base')}
              action={
                <button
                  type="button"
                  className="field__action"
                  aria-label={t('manual_dish.another')}
                  onClick={unpickFood}
                >
                  <X aria-hidden="true" />
                </button>
              }
            />
          ) : (
            <>
              <Field
                {...field('name')}
                label={required(t('manual_dish.name'))}
                maxLength={80}
                placeholder={t('manual_dish.name_ph')}
              />
              {quickRow}
              {recipeList}
            </>
          )}
          {merged ? (
            <>
              <AmountPicker
                title={amountTitle}
                product={merged}
                amount={amount}
                grams={pickG}
                units={units}
                label={t(
                  merged.per === 'ml'
                    ? 'edit.weight.label_ml'
                    : 'edit.weight.label',
                  { dish: name || merged.name || '' },
                )}
                onChange={(a, g) => {
                  setAmount(a);
                  setPickG(g);
                }}
                onPack={(p) => setPack((was) => ({ ...was, ...p }))}
                food={
                  food
                    ? {
                        portions: foodPortions(food.portions),
                        kind,
                        last: food.last,
                        onKind: setKind,
                      }
                    : undefined
                }
              />
              {totals && (
                // The same result line as the dish sheet (mockup 5.1).
                <p
                  className="manual-dish__numbers tabular-nums"
                  aria-live="polite"
                >
                  <span className="manual-dish__kcal">
                    {t('meal.kcal', { n: num(round1(totals.kcal)) })}
                  </span>{' '}
                  {t('edit.macros', {
                    p: num(round1(totals.proteinG)),
                    f: num(round1(totals.fatG)),
                    c: num(round1(totals.carbsG)),
                  })}
                </p>
              )}
              {food && (
                <div className="amount__package">
                  <p className="tabular-nums">
                    {t(
                      food.per === 'ml'
                        ? 'manual_dish.per100ml'
                        : 'manual_dish.per100',
                    )}
                    : {t('meal.kcal', { n: num(food.kcal100) })}
                    <br />
                    {t('edit.macros', {
                      p: num(food.protein100),
                      f: num(food.fat100),
                      c: num(food.carbs100),
                    })}
                  </p>
                  <Button small variant="plain" onClick={() => editFood(food)}>
                    {t('edit.dish.pack.change')}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <div
                className={`manual-dish__amount${packUnit ? ' manual-dish__amount--pack' : ''}`}
              >
                <Field
                  {...field('weight')}
                  label={required(
                    t(ml ? 'manual_dish.volume' : 'manual_dish.weight'),
                  )}
                  inputMode={us ? 'decimal' : 'numeric'}
                  // The switch already names g / ml; ounces still need theirs.
                  suffix={packUnit || us ? w.u : undefined}
                  hint={packUnit ? t('manual_dish.unit_from_pack') : undefined}
                />
                {!packUnit && (
                  <Segment
                    label={t('manual_dish.unit')}
                    options={[
                      {
                        value: 'g',
                        label: t('unit.g'),
                        aria: t('manual_dish.grams'),
                      },
                      {
                        value: 'ml',
                        label: t('unit.ml'),
                        aria: t('manual_dish.milliliters'),
                      },
                    ]}
                    value={chosen}
                    onChange={setChosen}
                  />
                )}
              </div>
              <div className="manual-dish__basis">
                <span className="manual-dish__label">
                  {t('manual_dish.basis')}
                </span>
                <Segment
                  label={t('manual_dish.basis')}
                  options={[
                    {
                      value: 'per100',
                      label: t(
                        ml ? 'manual_dish.per100ml' : 'manual_dish.per100',
                      ),
                    },
                    { value: 'portion', label: t('manual_dish.perPortion') },
                  ]}
                  value={basis}
                  onChange={setBasis}
                />
              </div>
              <Field
                {...field('kcal')}
                label={required(t('manual_dish.kcal'))}
                inputMode="decimal"
              />
              {mismatch && (
                <Banner tone="warning">
                  {t('manual_dish.warn.mismatch', {
                    n: num(
                      kcalFromMacros(
                        values.proteinG,
                        values.fatG,
                        values.carbsG,
                      ),
                    ),
                  })}
                </Banner>
              )}
              <div className="manual-dish__macros">
                {(
                  [
                    ['proteinG', 'protein'],
                    ['fatG', 'fat'],
                    ['carbsG', 'carbs'],
                  ] as const
                ).map(([k, label]) => (
                  <Field
                    key={k}
                    {...field(k)}
                    label={t(`manual_dish.${label}`)}
                    inputMode="decimal"
                    suffix={t('unit.g')}
                  />
                ))}
              </div>
              {microsEnabled && (
                <Field
                  {...field('fiberG')}
                  label={t('manual_dish.fiber')}
                  inputMode="decimal"
                  suffix={t('unit.g')}
                  hint={t('manual_dish.fiber_hint')}
                />
              )}
              {basis === 'per100' && totals && entered.kcal !== null && (
                <p
                  className="manual-dish__total tabular-nums"
                  aria-live="polite"
                >
                  {t('manual_dish.total', {
                    weight: `${text.weight.trim()}\u00a0${w.u}`,
                    kcal: num(totals.kcal),
                  })}
                </p>
              )}
            </>
          )}
          {/* Optional, under the required kcal and macros (OCT-380 5.2). */}
          {askPack && (
            <>
              <Field
                {...field('packG')}
                label={t('edit.dish.pack.weight')}
                inputMode={us ? 'decimal' : 'numeric'}
                suffix={w.u}
                hint={t('edit.dish.pack.weight_hint')}
              />
              <Field
                {...field('pieces')}
                label={t('edit.dish.pack.pieces')}
                inputMode="numeric"
                suffix={t('edit.amount.pcs')}
                placeholder={t('edit.dish.pack.pieces_ph')}
              />
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
