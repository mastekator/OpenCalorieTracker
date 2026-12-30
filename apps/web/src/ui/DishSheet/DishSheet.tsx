import { useRef, useState } from 'react';
import { ChartPie, Search, Undo2 } from 'lucide-react';
import { flushSync } from 'react-dom';
import {
  DISH_GRAMS,
  amountGrams,
  defaultAmount,
  fromProduct,
  scaleItem,
  type Amount,
  type DishUnit,
  type MergedDish,
  type Nutrients,
  type Product,
  grossKind,
  type Units,
} from '@oct/shared';
import type { RowEdible } from '../../features/meals/refine';
import type { BarcodeResult } from '../../data/products';
import { mergePack, packAt, type Pack100 } from '../../features/micros/pack';
import type { PackResult } from '../../features/micros/usePackRead';
import { useT } from '../../i18n';
import {
  AltBarcodeHint,
  type AltHintState,
} from '../AltBarcodeHint/AltBarcodeHint';
import { AmountPicker, type Pack } from '../AmountPicker/AmountPicker';
import { hasShares } from '../AmountPicker/amount';
import { Button } from '../Button/Button';
import { DishMicros } from '../DishMicros/DishMicros';
import { List, ListRow } from '../List/List';
import { DishSourceBlock } from '../DishSourceBlock/DishSourceBlock';
import {
  EdibleBlock,
  EdibleSource,
  edibleGramsOf,
} from '../EdibleBlock/EdibleBlock';
import type { PackageKind } from '../SourceBadge/SourceBadge';
import { useWeight } from '../weightUnits';
import { Field } from '../Field/Field';
import {
  ReplaceDishSheet,
  type ReplaceSearch,
  type Swap,
} from '../ManualDishSheet/ReplaceDishSheet';
import { PackageMicrosForm } from '../PackageMicrosForm/PackageMicrosForm';
import { Sheet } from '../Sheet/Sheet';
import { useToast } from '../Toast/Toast';
import { WeightStepper } from '../WeightStepper/WeightStepper';
import './DishSheet.css';
import { SEP } from '../../i18n/translate';

/**
 * «Replace» in the sheet: the new code and, when it has a product, the dish from it (AC-3, AC-4);
 * or `swap`, the dish picked by «Find in database» (ADR-0042 §7).
 */
export type Replaced =
  | {
      barcode: string;
      dish?: Nutrients & {
        name: string;
        grams: number;
        unit: DishUnit;
        from: NonNullable<BarcodeResult['from']>;
      };
    }
  | { swap: Swap };

type Props = {
  /** Values every recalculation starts from (AC-3.2); `name` is the current name. */
  original: Nutrients & { name: string; grams: number; unit?: DishUnit };
  /** Current weight on the screen. */
  grams: number;
  units: Units;
  /** A package dish: where its numbers come from, and the package's serving if known (OCT-313 2.6). */
  source?: {
    /** `code`: an AI dish with `alt`, only its code shows (OCT-383 3.4). */
    kind: PackageKind | 'code';
    code: string | null;
    servingG?: number | null;
    savedAt?: string;
  };
  /** Another code the AI read on the package (ADR-0036 §5); `lookup` searches it when it has no product. */
  alt?: MergedDish['alt'];
  lookup?: (code: string) => Promise<BarcodeResult>;
  /** The dish's product: the weight becomes «How much you ate» (ADR-0037 §5). */
  product?: Product;
  /** The amount the dish is at; none: its grams. */
  amount?: Amount;
  /** Gross weight → edible share (ADR-0039 §5): «Peeled · Whole» and «Change %» instead of the weight. */
  edible?: RowEdible;
  /** «Done» with a non-empty name and a valid weight; `replaced` after «Replace»; `amount` and the typed `pack` with a product. */
  onDone: (
    name: string,
    grams: number,
    replaced?: Replaced,
    amount?: Amount,
    pack?: Pack,
    edible?: RowEdible,
    micros100?: Pack100,
  ) => void;
  onDelete: () => void;
  /** Close button, Esc, scrim, swipe down: the draft is dropped. */
  onClose: () => void;
  /** «How much you used» in a recipe; «How much you ate» by default. */
  amountTitle?: string;
  /** The edible block's label, «Goes into the recipe» in a recipe. */
  edibleTitle?: string;
  /** «Remove from list» in a review list, «Delete part»; «Delete» by default. */
  deleteLabel?: string;
  /** «Ingredient» in a recipe, «Part of a dish»; «Dish» by default. */
  title?: string;
  /** Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1). */
  find?: ReplaceSearch;
  /** Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3). */
  revert?: { kcal: number; onRevert: () => void };
  /** The micros module is on: the dish's source, for its micros block (ADR-0053 §8); none: no block. */
  microsSource?: string;
  /** Set with `microsSource`: «From the package» is offered (ADR-0064 §6); `read`: AI with photos is ready. */
  packMicros?: { read?: (file: File) => Promise<PackResult> };
  /** A dish of a saved meal: «Split this dish» applies the sheet as «Done» does, then calls this. */
  onSplit?: () => void;
  splitDisabled?: boolean;
  /** Not in the accent colour: the meal came from another person (OCT-1534 §3). */
  splitQuiet?: boolean;
  /** «Split this part» for a part of a dish; «Split this dish» by default. */
  splitLabel?: string;
};

/** Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open. */
export function DishSheet({
  original,
  grams: initial,
  units,
  source,
  alt,
  lookup,
  product,
  amount: initialAmount,
  edible: initialEdible,
  onDone,
  onDelete,
  onClose,
  amountTitle,
  edibleTitle,
  deleteLabel,
  title,
  find,
  revert,
  microsSource,
  packMicros,
  onSplit,
  splitDisabled = false,
  splitQuiet = false,
  splitLabel,
}: Props) {
  const { t, num } = useT();
  const toast = useToast();
  const [name, setName] = useState(original.name);
  // An out-of-range AI weight starts invalid, so «Done» can't pass it on as valid (AC-3.4).
  const [grams, setGrams] = useState<number | null>(
    initial >= DISH_GRAMS.min && initial <= DISH_GRAMS.max ? initial : null,
  );
  const [nameErr, setNameErr] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  // «Replace» is part of the draft: «Close» drops it (OCT-383 2.2).
  const [replaced, setReplaced] =
    useState<Extract<Replaced, { barcode: string }>>();
  // «Find in database»: the search open, then the dish picked (part of the draft too).
  const [finding, setFinding] = useState(false);
  const [swap, setSwap] = useState<Swap>();
  // «Replace» brings another product: its amount starts over (AC-5.2).
  const [prod, setProd] = useState(product);
  const [amount, setAmount] = useState<Amount>(
    initialAmount ?? { mode: 'weight', value: initial },
  );
  // Typed in the sheet, kept with the dish until the meal is saved (AC-2.5).
  const [pack, setPack] = useState<Pack>({});
  // The share is part of the draft too: «Close» drops it.
  const [edible, setEdible] = useState(initialEdible);
  // «From the package»: the step open, then its fields per 100 (part of the draft too).
  const [packing, setPacking] = useState(false);
  const [pack100, setPack100] = useState<Pack100>({});
  const merged = prod && { ...prod, ...pack };
  const [hint, setHint] = useState<AltHintState | undefined>(
    alt && {
      kind: 'offer',
      code: alt.code,
      ...(alt.product?.kcal100 != null && {
        product: {
          name: fromProduct(alt.product, alt.product.kcal100, original.name)
            .name,
          kcal100: alt.product.kcal100,
          mine: alt.from === 'mine',
        },
      }),
    },
  );
  const base = swap ? { ...swap, grams: 100 } : (replaced?.dish ?? original);
  const unit = prod?.per ?? base.unit ?? 'g';
  const w = useWeight(units, unit);
  const label = t(
    unit === 'ml' ? 'edit.weight.label_ml' : 'edit.weight.label',
    {
      dish: name.trim() || base.name,
    },
  );
  // A product's unit is the package's, not a choice (OCT-378 2.3); grams stay as they were.
  const fromPack =
    unit === 'ml' && (replaced?.dish || (source && source.kind !== 'code'));
  // A name change never recalculates: the numbers follow the weight only (AC-3.5).
  const shown = scaleItem(base, grams ?? initial);
  const micros = mergePack(shown.micros, packAt(pack100, grams ?? initial));

  const take = (
    code: string,
    r: Pick<BarcodeResult, 'product' | 'from'>,
  ): boolean => {
    if (r.product?.kcal100 == null || !r.from) return false;
    const dish = {
      ...fromProduct(r.product, r.product.kcal100, original.name),
      from: r.from,
    };
    setReplaced({ barcode: code, dish });
    // Another product: the gross weight was about the old one.
    setEdible(undefined);
    setName(dish.name);
    setNameErr(false);
    setProd(r.product);
    setPack({});
    // Printed values were about the old product; kept, they would be saved under the new code.
    setPack100({});
    setPacking(false);
    const a = defaultAmount(r.product);
    setAmount(a);
    setGrams(hasShares(r.product) ? amountGrams(r.product, a) : dish.grams);
    return true;
  };

  const replace = async () => {
    if (!alt || hint?.kind !== 'offer') return;
    const ai = source?.kind === 'code';
    if (take(alt.code, { product: alt.product, from: alt.from ?? null }))
      return setHint({
        kind: 'result',
        result: { product: alt.product, from: alt.from!, off: 'found' },
        ai,
      });
    // No product: only the code changes, then the usual search (AC-4).
    setReplaced({ barcode: alt.code });
    setPack100({});
    setHint({ kind: 'searching', code: alt.code });
    let r: BarcodeResult;
    try {
      r = lookup
        ? await lookup(alt.code)
        : { product: null, from: null, off: 'down' };
    } catch {
      r = { product: null, from: null, off: 'down' };
    }
    take(alt.code, r);
    setHint({ kind: 'result', result: r, ai });
  };

  const servingG = replaced?.dish ? null : source?.servingG;

  const done = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      // Render the error first, so focusing the field reads it via aria-describedby (WCAG 3.3.1).
      flushSync(() => setNameErr(true));
      nameRef.current?.focus();
      return false;
    }
    if (grams === null) return false;
    onDone(
      trimmed,
      grams,
      swap ? { swap } : replaced,
      prod && amount,
      prod && pack,
      edible,
      // Only when typed: the callers' six-argument calls stay as they were.
      ...(Object.keys(pack100).length ? [pack100] : []),
    );
    return true;
  };

  const pick = (s: Swap) => {
    setFinding(false);
    setSwap(s);
    setName(s.name);
    setNameErr(false);
    // Another dish: the gross weight was about the old one; the weight itself stays.
    setEdible(undefined);
    setGrams(grams ?? initial);
  };
  const undo = () => {
    setSwap(undefined);
    setName(original.name);
    setEdible(initialEdible);
  };
  // The kcal before the replacement, at the weight now: «350 → 220 kcal» (OCT-587 4.3).
  const was = swap ? scaleItem(original, grams ?? initial).kcal : revert?.kcal;

  const code = replaced?.barcode ?? source?.code;
  if (packing)
    return (
      <PackageMicrosForm
        product={`${name.trim() || base.name}${SEP}${w.text(grams ?? initial)}`}
        unit={unit}
        grams={grams ?? initial}
        micros={micros}
        barcode={!!code}
        read={packMicros?.read}
        onBack={() => setPacking(false)}
        onSave={(p) => {
          // Back in «Dish» first, or the toast lands in the closing step.
          flushSync(() => setPacking(false));
          setPack100((was) => ({ ...was, ...p }));
          toast({
            text: t(code ? 'micros.pack.saved_barcode' : 'micros.pack.saved'),
          });
        }}
      />
    );

  if (finding && find)
    return (
      <ReplaceDishSheet
        {...find}
        name={name.trim() || original.name}
        grams={grams ?? initial}
        unit={unit}
        units={units}
        onPick={pick}
        onClose={() => setFinding(false)}
      />
    );

  return (
    <Sheet
      open
      onClose={onClose}
      title={title ?? t('edit.dish.title')}
      footer={
        <>
          <Button onClick={done}>{t('edit.dish.done')}</Button>
          <Button variant="danger-plain" onClick={onDelete}>
            {deleteLabel ?? t('edit.dish.delete')}
          </Button>
        </>
      }
    >
      <div className="dish-sheet">
        <Field
          ref={nameRef}
          label={t('edit.dish.name')}
          value={name}
          hint={t('edit.dish.name_hint')}
          error={nameErr ? t('edit.dish.name_err') : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setNameErr(false);
          }}
          action={
            find &&
            !swap &&
            !replaced &&
            !revert && (
              <Button variant="tonal" small onClick={() => setFinding(true)}>
                <Search aria-hidden="true" />
                {t('edit.dish.find')}
              </Button>
            )
          }
        />
        {edible && !edible.unlinked && !merged ? (
          <EdibleBlock
            edible={edible}
            title={edibleTitle}
            name={name.trim() || base.name}
            units={units}
            onChange={(e, g) => {
              setEdible(e);
              setGrams(g);
            }}
          />
        ) : merged ? (
          <AmountPicker
            title={amountTitle}
            // Another product after «Replace»: the typing form starts closed.
            key={merged.code}
            product={merged}
            amount={amount}
            grams={grams}
            units={units}
            label={label}
            onChange={(a, g) => {
              setAmount(a);
              setGrams(g);
            }}
            onPack={(p) => setPack((was) => ({ ...was, ...p }))}
          />
        ) : edible ? (
          // Weight set by hand: labelled and centred as in the edible block (OCT-504).
          <div className="amount__head">
            <span className="amount__label">{t('edit.edible.weight')}</span>
            <div className="portion__grams">
              <WeightStepper
                grams={grams}
                units={units}
                unit={unit}
                label={label}
                onChange={setGrams}
              />
            </div>
          </div>
        ) : (
          <WeightStepper
            grams={grams}
            units={units}
            unit={unit}
            label={label}
            onChange={setGrams}
          />
        )}
        {edible?.unlinked && !merged && (
          <p className="dish-sheet__serving dish-sheet__manual">
            {t('edit.edible.manual', {
              gross: w.text(edible.grossG),
              kind: edible.whole
                ? t('edit.edible.whole')
                : t(`edit.edible.gross_kind.${grossKind(edible.key)}`),
            })}{' '}
            <Button
              variant="plain"
              small
              aria-label={t('edit.edible.relink_label', {
                dish: name.trim() || base.name,
              })}
              onClick={() => {
                // The share's grams again, as «Restore» in the row.
                const linked = { ...edible, unlinked: undefined };
                setEdible(linked);
                setGrams(edibleGramsOf(linked));
              }}
            >
              {t('edit.edible.relink')}
            </Button>
          </p>
        )}
        {fromPack && (
          <p className="dish-sheet__serving">{t('edit.dish.unit_from_pack')}</p>
        )}
        {servingG && !prod && (
          <p className="dish-sheet__serving">
            {t('edit.dish.serving', {
              weight: w.text(servingG),
            })}
          </p>
        )}
        <p className="dish-sheet__numbers tabular-nums" aria-live="polite">
          <span className="dish-sheet__kcal">
            {t('meal.kcal', { n: num(shown.kcal) })}
          </span>{' '}
          {t('edit.macros', {
            p: num(shown.proteinG),
            f: num(shown.fatG),
            c: num(shown.carbsG),
          })}
        </p>
        {edible && !edible.unlinked && !merged && (
          <EdibleSource edible={edible} original={base} />
        )}
        {was !== undefined && (
          <div className="dish-sheet__swap tabular-nums" role="status">
            <span aria-hidden="true">
              {struck(
                t('edit.dish.replaced', {
                  old: '\u0000',
                  new: num(Math.round(shown.kcal)),
                  w: w.text(grams ?? initial),
                }),
                num(Math.round(was)),
              )}
            </span>
            <span className="dish-sheet__sr">
              {t('edit.dish.replaced_sr', {
                old: num(Math.round(was)),
                new: num(Math.round(shown.kcal)),
                w: w.text(grams ?? initial),
              })}
            </span>
            <Button
              variant="plain"
              small
              onClick={swap ? undo : revert?.onRevert}
            >
              <Undo2 aria-hidden="true" />
              {t('edit.dish.undo')}
            </Button>
          </div>
        )}
        {source && !swap && (
          <DishSourceBlock
            kind={
              replaced?.dish
                ? replaced.dish.from === 'mine'
                  ? 'mine'
                  : 'barcode'
                : source.kind
            }
            code={replaced?.barcode ?? source.code}
            original={base}
            savedAt={replaced?.dish ? undefined : source.savedAt}
          />
        )}
        {hint && !swap && (
          <AltBarcodeHint state={hint} onReplace={() => void replace()} />
        )}
        {microsSource && (
          <DishMicros
            micros={micros}
            source={
              swap ? swap.source : replaced?.dish ? 'barcode' : microsSource
            }
            amount={w.text(grams ?? initial)}
            units={units}
            onPack={packMicros && !swap ? () => setPacking(true) : undefined}
          />
        )}
        {onSplit && (
          <List>
            <ListRow
              accent={!splitQuiet}
              chevron
              icon={<ChartPie />}
              disabled={splitDisabled || grams === null}
              onClick={() => {
                if (!splitDisabled && grams !== null && done()) onSplit();
              }}
            >
              {splitLabel ?? t('split.dish')}
            </ListRow>
          </List>
        )}
      </div>
    </Sheet>
  );
}

/** Strikes `value` through inside a translated sentence. */
function struck(text: string, value: string) {
  const [before, after] = text.split('\u0000');
  return (
    <>
      {before}
      <del>{value}</del>
      {after}
    </>
  );
}
