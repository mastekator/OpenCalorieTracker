import { Fragment, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Camera,
  CircleAlert,
  CloudOff,
  Database,
  Pencil,
  ScanBarcode,
  SearchX,
  Sparkle,
} from 'lucide-react';
import { z } from 'zod';
import {
  defaultAmount,
  grossKind,
  ingredientsRecognitionSchema,
  type IngredientsRecognition,
  MAX_RECIPE_INGREDIENTS,
  photoAdd,
  photoMatch,
  round1,
  scaleItem,
  type Amount,
  type EdibleChoice,
  type FridgeItem,
  type PhotoFridgeRow,
  type Product,
  type RecipeInput,
  type RecognizedIngredient,
  type Units,
} from '@oct/shared';
import {
  aiLimitKey,
  api,
  ApiError,
  isDemoOff,
  type AiLimitKey,
} from '../../api/client';
import {
  useAiStatus,
  useIntegrations,
  useSettings,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { type Pack, useAmountText } from '../../ui/AmountPicker/AmountPicker';
import type { BarcodeResult } from '../../data/products';
import { Banner } from '../../ui/Banner/Banner';
import { BarcodeField } from '../../ui/BarcodeField/BarcodeField';
import { Button } from '../../ui/Button/Button';
import { DishSheet } from '../../ui/DishSheet/DishSheet';
import { parseDecimal } from '../../ui/FormList/FormList';
import { IngredientRow } from '../../ui/IngredientRow/IngredientRow';
import { List } from '../../ui/List/List';
import { RecognitionSteps } from '../../ui/RecognitionSteps/RecognitionSteps';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { unitOf, useWeight } from '../../ui/weightUnits';
import { edibleShare, type RowEdible } from '../meals/refine';
import { ImageDecodeError, prepareImage } from '../meals/prepareImage';
import {
  MAX_SHOTS,
  mapRows,
  shotRows,
  withShot,
  type Shot,
} from './photoShots';
import '../meals/RecognitionState.css';
import './IngredientPhotoSheet.css';
import { useAiConsent } from '../ai/AiConsent';

/** One found product going into the recipe: the ingredient and what the editor keeps beside it. */
export type PhotoIngredient = {
  ingredient: RecipeInput['ingredients'][number];
  from?: 'scale' | 'package';
  barcode?: string;
  product?: Product;
  amount?: Amount;
  pack?: Pack;
  /** The user's own share, remembered by the server on save (ADR-0039 §4). */
  edible?: EdibleChoice;
  /** Grams typed by hand: no weight tag («from scale», «estimate») any more. */
  byHand?: boolean;
};

type Props = {
  /** The photo picked in «+ Ingredient»; the sheet prepares, uploads and recognizes it. */
  file: File;
  units: Units;
  /** `barcode`: no AI on this device, the server only reads barcodes (`&ai=off`, OCT-1023). */
  kind?: 'ai' | 'barcode';
  /** Both set: «Enter barcode digits» when nothing was read; a found product goes to `onProduct`. */
  lookup?: (code: string) => Promise<BarcodeResult>;
  onProduct?: (product: Product) => void;
  /** Exactly one product on the only photo: the caller's form instead of a list of one (OCT-1056). */
  onSingle?: (item: RecognizedIngredient) => void;
  /** «Retake»: the file picker again. */
  onRetake: () => void;
  onManual: () => void;
  onClose: () => void;
} & (
  | {
      /** Rows the recipe still has room for: the rest are «won't fit» (AC-C2). */
      free: number;
      /** «Add · N»: appended to the recipe, nothing replaced (AC-C1). */
      onAdd: (rows: PhotoIngredient[]) => void;
      fridge?: undefined;
    }
  | {
      free?: undefined;
      onAdd?: undefined;
      /**
       * «Photograph the groceries» (OCT-791 G): rows to tick off, matches with `items` add up,
       * «Add N items» passes every row with its `skip` mark.
       */
      fridge: {
        items: FridgeItem[];
        onAdd: (rows: PhotoFridgeRow[]) => void;
      };
    }
);

type ReviewRow = {
  key: number;
  item: RecognizedIngredient;
  name: string;
  /** The weight field as typed, in the user's units. */
  grams: string;
  edible?: RowEdible;
  product?: Product;
  amount?: Amount;
  pack?: Pack;
  byHand?: boolean;
  /** Fridge: «not adding». */
  skip?: boolean;
};

const photoSchema = z.object({ photoId: z.string() });

/**
 * What «Take a photo» in «+ Ingredient» can do (OCT-1055): AI recognition ready → `ai`; else the
 * barcode lookup the server allows without AI (`offOff() === null`) → `barcode`; else no row.
 */
export function useIngredientPhoto(
  /** false: the screen asks the server itself; the stored answer is read, no second request. */
  ask = true,
): 'ai' | 'barcode' | undefined {
  const ai = useAiStatus(ask);
  const settings = useSettings();
  // shortcut: the admin's ban as last cached (no request on every editor mount); a stale copy gets the server's 409 as an error.
  const blocked = useIntegrations(false)?.barcode.blocked ?? false;
  if (ai.status?.recognition === 'ready') return 'ai';
  // Not loaded yet: no row, rather than the barcode one flashing before «ai».
  if (ask && ai.loading) return undefined;
  return settings?.offEnabled && !blocked ? 'barcode' : undefined;
}
/** Upload a prepared photo and read its products (`?mode=ingredients`); without AI only barcodes. */
export async function recognizeIngredients(
  blob: Blob,
  kind: 'ai' | 'barcode',
  withConsent: ReturnType<typeof useAiConsent>,
  signal: AbortSignal,
) {
  const { photoId } = await api('/api/photos', photoSchema, {
    method: 'POST',
    body: blob,
    signal,
  });
  const ask = () =>
    api(
      `/api/photos/${photoId}/recognize?mode=ingredients${kind === 'barcode' ? '&ai=off' : ''}`,
      ingredientsRecognitionSchema,
      { method: 'POST', signal },
    );
  // Without AI the photo goes to no model: nothing to consent to.
  return kind === 'ai' ? withConsent('photo', ask) : ask();
}

/** The camera in the «Barcode» field (OCT-1025); none when neither AI nor barcode lookup works. */
export function useBarcodePhoto(kind: 'ai' | 'barcode' | undefined) {
  const withConsent = useAiConsent();
  return (
    kind &&
    (async (file: File, signal: AbortSignal) =>
      recognizeIngredients(await prepareImage(file), kind, withConsent, signal))
  );
}

const MAX_G = 5000;
// Stable: an inline ref callback would focus the field again on every render.
const focus = (el: HTMLElement | null) => el?.focus();

let nextKey = 0;

/**
 * «Ingredients from photo» (OCT-435 3.1–3.6, 4.3, ADR-0040 §6): waiting, then the products of up
 * to 5 photos to check — weight source tags, gross → edible, «How much you used» — and «Add · N».
 * Empty and AI error states of the first photo keep the recipe as it is (E2); a later photo's
 * failure is a line in the sheet, the rows found before stay.
 */
export function IngredientPhotoSheet({
  file,
  units,
  kind = 'ai',
  lookup,
  onProduct,
  onSingle,
  free = MAX_RECIPE_INGREDIENTS,
  onAdd,
  fridge,
  onRetake,
  onManual,
  onClose,
}: Props) {
  const { t, num } = useT();
  const withConsent = useAiConsent();
  const w = useWeight(units);
  const amountText = {
    g: useAmountText(units, 'g'),
    ml: useAmountText(units, 'ml'),
  };
  const [shots, setShots] = useState<Shot<ReviewRow>[]>(() => [
    // The URL is made (and revoked) by the mount effect, so a StrictMode remount keeps a live one.
    { key: nextKey++, file, url: '', state: 'wait' },
  ]);
  const [editing, setEditing] = useState<number | null>(null);
  // Field hints after the first «Add», as in the other forms (OCT-873).
  const [tried, setTried] = useState(false);
  // Set: «Enter barcode digits» after an empty result, the digits typed so far.
  const [digits, setDigits] = useState<string | null>(null);
  // The first photo's failure: «No connection» or «Couldn't recognize».
  const [offline, setOffline] = useState(false);
  // Without AI: the barcode read on the only photo but not found, and why.
  const [miss, setMiss] = useState<
    NonNullable<IngredientsRecognition['missed']>[number] | null
  >(null);
  const [checking, setChecking] = useState(false);
  const count = useRef(1);
  count.current = shots.length;
  const moreInput = useRef<HTMLInputElement>(null);
  // Prepared once per photo: «Retry» uploads the same JPEG again, the server deleted the failed one (AC-B9).
  const blobs = useRef(new Map<number, Promise<Blob>>());
  // The latest run of each photo: an older or unmounted run's answer is dropped.
  const runs = useRef(new Map<number, number>());
  const urls = useRef<string[]>([]);
  // Closing the sheet cancels every upload and recognition still running: no quota spent for nothing.
  const ctrl = useRef(new AbortController());

  const recognize = async ({ key, file: f }: Shot<ReviewRow>) => {
    const run = nextKey++;
    runs.current.set(key, run);
    const settle = (state: Shot<ReviewRow>['state'], limit?: AiLimitKey) => {
      if (runs.current.get(key) === run)
        setShots((s) => withShot(s, key, state, limit));
    };
    settle('wait');
    const { signal } = ctrl.current;
    try {
      let blob = blobs.current.get(key);
      if (!blob) blobs.current.set(key, (blob = prepareImage(f)));
      const { items, missed } = await recognizeIngredients(
        await blob,
        kind,
        withConsent,
        signal,
      );
      const only = count.current === 1 && runs.current.get(key) === run;
      if (only && onSingle && items.length === 1) return onSingle(items[0]!);
      if (only) setMiss((!items.length && missed?.[0]) || null);
      settle(
        items.map((item) => ({
          key: nextKey++,
          item,
          name: item.name,
          // A match counted in pieces without a piece weight: the user types pieces (ADR-0055 §2).
          grams:
            fridge && photoMatch(item, fridge.items)?.pcs
              ? item.pieces
                ? String(item.pieces)
                : ''
              : String(w.as(item.unit).show(item.grams)),
          edible: item.edible,
          product: item.product,
          amount:
            item.weight === 'barcode' && item.product
              ? defaultAmount(item.product)
              : undefined,
        })),
      );
    } catch (err) {
      if (signal.aborted) return;
      if (!(err instanceof ApiError || err instanceof ImageDecodeError))
        throw err;
      if (isDemoOff(err)) return onClose();
      setOffline(err instanceof ApiError && err.code === 'network');
      settle('error', aiLimitKey(err));
    }
  };

  useEffect(() => {
    const c = (ctrl.current = new AbortController());
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    setShots((s) => s.map((x) => (x.key === first.key ? { ...x, url } : x)));
    void recognize(first);
    return () => {
      c.abort();
      runs.current.clear();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      urls.current = [];
    };
  }, []);

  const more = (f: File) => {
    const shot: Shot<ReviewRow> = {
      key: nextKey++,
      file: f,
      url: URL.createObjectURL(f),
      state: 'wait',
    };
    urls.current.push(shot.url);
    setShots((s) => [...s, shot]);
    void recognize(shot);
  };

  const rows = shotRows(shots);
  const setRow = (key: number, patch: Partial<ReviewRow>) =>
    setShots((s) =>
      mapRows(s, (rs) =>
        rs.map((r) => (r.key === key ? { ...r, ...patch } : r)),
      ),
    );
  const gramsOf = (r: ReviewRow) => {
    const n = parseDecimal(r.grams.trim());
    const g = n === null ? null : w.as(r.item.unit).toG(n);
    return g !== null && g >= 0 && g <= MAX_G ? g : null;
  };
  // AC-C2: rows past the recipe's room «won't fit»; «Add the first N» takes them in sheet order.
  const matchOf = (r: ReviewRow) => fridge && photoMatch(r.item, fridge.items);
  const piecesOf = (r: ReviewRow) => {
    const n = parseDecimal(r.grams.trim());
    return n !== null && n > 0 && n <= 1000 ? n : null;
  };
  const okRow = (r: ReviewRow) =>
    r.skip || (matchOf(r)?.pcs ? piecesOf(r) : gramsOf(r)) !== null;
  const fit = Math.min(rows.length, Math.max(free, 0));
  const fits = rows.slice(0, fit);
  const adding = fits.filter((r) => !r.skip).length;
  const valid = fits.every(okRow);

  const add = () => {
    if (!valid) {
      flushSync(() => setTried(true));
      document
        .querySelector<HTMLInputElement>(
          '.photo-ingredients [aria-invalid="true"]',
        )
        ?.focus();
      return;
    }
    send();
  };
  const send = () =>
    fridge
      ? fridge.onAdd(
          fits.map((r) => ({
            name: r.name,
            grams: gramsOf(r) ?? 0,
            unit: r.item.unit ?? 'g',
            per100: r.item.per100,
            source: r.item.source,
            barcode: r.item.barcode,
            pieces: piecesOf(r),
            skip: r.skip,
          })),
        )
      : onAdd(
          fits.map((r) => {
            const g = gramsOf(r)!;
            const v = scaleItem(r.item, g);
            const e = r.edible;
            return {
              ingredient: {
                name: r.name,
                grams: g,
                ...unitOf(r.item.unit),
                kcal: round1(v.kcal),
                proteinG: round1(v.proteinG),
                fatG: round1(v.fatG),
                carbsG: round1(v.carbsG),
                ...(v.micros && { micros: v.micros }),
                source: r.item.source,
              },
              ...(r.item.weight === 'scale' || r.item.weight === 'package'
                ? { from: r.item.weight }
                : {}),
              ...(r.byHand && { byHand: true }),
              barcode: r.item.barcode,
              product: r.product,
              amount: r.amount,
              pack: r.pack,
              ...(e?.chosen &&
                !e.unlinked && { edible: { key: e.key, pct: edibleShare(e) } }),
            };
          }),
        );

  /** «At home 1 000 → 1 930 ml» (or «At home 1 000 ml» while empty): the row adds up with an item already in the fridge. */
  const mergeNote = (r: ReviewRow) => {
    const m = !r.skip && matchOf(r);
    if (!m) return undefined;
    const g = gramsOf(r);
    const add = m.pcs
      ? piecesOf(r)
      : g === null
        ? null
        : photoAdd({ grams: g }, m);
    const unit = t(`fridge.unit.${m.item.unit}`);
    // «At home 6 pcs» until the amount is typed in.
    if (add === null)
      return t('fridge.photo.home', { a: `${num(m.item.qty)}\u00a0${unit}` });
    return t('fridge.photo.merge', {
      a: num(m.item.qty),
      b: `${num(round1(m.item.qty + add))}\u00a0${unit}`,
    });
  };

  const edibleLine = (r: ReviewRow, g: number | null) => {
    const e = r.edible;
    if (!e || e.unlinked || !g) return undefined;
    const wu = w.as(r.item.unit);
    return t('edit.edible.line', {
      gross: wu.text(e.grossG),
      kind: e.whole
        ? t('edit.edible.whole')
        : t(`edit.edible.gross_kind.${grossKind(e.key)}`),
      net: wu.text(g),
      pct: num(edibleShare(e)),
      source: t(`edit.edible.source.${e.chosen ? 'user' : e.source}`),
    });
  };
  /** «3 pcs ≈ 55 g» while the weight is still the model's estimate of whole items. */
  const noteOf = (r: ReviewRow, g: number | null) => {
    const edible = edibleLine(r, g);
    const count = r.item.pieces;
    if (!count || r.byHand || r.item.weight !== 'estimate' || g === null)
      return edible;
    const rest = edible
      ? `\u00b7 ${edible}`
      : `\u2248 ${w.as(r.item.unit).text(g)}`;
    return t('editor.products.pieces', { count, rest });
  };
  const shareOf = ({ product: p, amount: a }: ReviewRow) =>
    p && a && a.mode !== 'weight' ? amountText[p.per].row(p, a) : undefined;
  const open = rows.find((r) => r.key === editing);

  const first = shots[0]!;
  const one = shots.length === 1;
  const ai = kind === 'ai';
  const digitsButton = lookup && onProduct && (
    <Button variant="tonal" onClick={() => setDigits('')}>
      <ScanBarcode aria-hidden="true" />
      {t('editor.products.digits')}
    </Button>
  );
  // «Retry» when the database didn't answer: only the lookup runs again, the photo isn't sent.
  const lookAgain = async (code: string) => {
    setChecking(true);
    const r = await lookup!(code).finally(() => setChecking(false));
    if (r.product) return onProduct!(r.product);
    if (r.off !== 'down' && r.off !== 'offline')
      setMiss({ code, status: 'missing' });
  };
  let body;
  if (one && first.state === 'wait')
    body = (
      <div className="photo-ingredients__wait recog__wait" role="status">
        <div className="recog__photo">
          {first.url && <img src={first.url} alt="" />}
          <span className="recog__glint" aria-hidden="true" />
        </div>
        <p className="recog__title">
          {t(ai ? 'editor.products.wait' : 'editor.products.wait_barcode')}
        </p>
        <p className="recog__hint">
          {t(
            ai
              ? 'editor.products.wait_sub'
              : 'editor.products.wait_barcode_sub',
          )}
        </p>
        <RecognitionSteps
          label={t('recog.steps_a11y')}
          marks={{
            wait: t('recog.mark.wait'),
            run: t('recog.mark.run'),
            done: t('recog.mark.done'),
            skip: t('recog.mark.skip'),
            warn: t('recog.mark.warn'),
          }}
          steps={[
            ai
              ? {
                  title: t('editor.products.step_ai'),
                  caption: t('editor.products.step_ai_sub'),
                  mark: 'run',
                }
              : { title: t('editor.products.step_barcode'), mark: 'run' },
          ]}
        />
        <p className="photo-ingredients__note">
          {t('editor.products.not_kept')}
        </p>
      </div>
    );
  else if (one && first.state === 'error')
    body = (
      <ScreenState
        icon={offline ? <CloudOff /> : <CircleAlert />}
        tone="danger"
        role="alert"
        title={t(offline ? 'editor.products.offline' : 'editor.products.error')}
        action={
          <>
            <Button onClick={() => void recognize(first)}>
              {t('common.retry')}
            </Button>
            {!offline && digitsButton}
            <Button variant="plain" onClick={onManual}>
              {t('editor.products.manual')}
            </Button>
          </>
        }
      >
        {t(
          offline
            ? 'editor.products.offline_body'
            : (first.limit ??
                (fridge
                  ? 'fridge.photo.error_body'
                  : 'editor.products.error_body')),
        )}
      </ScreenState>
    );
  else if (one && !rows.length && miss?.status === 'missing')
    body = (
      <ScreenState
        icon={<SearchX />}
        role="status"
        title={t('editor.products.not_in_base')}
        action={
          <>
            <Button onClick={onManual}>
              <Pencil aria-hidden="true" />
              {t('editor.products.manual')}
            </Button>
            <Button variant="plain" onClick={onRetake}>
              {t('editor.products.retake')}
            </Button>
          </>
        }
      >
        {t('editor.products.not_in_base_body', { code: miss.code })}
      </ScreenState>
    );
  else if (one && !rows.length && miss?.status === 'down')
    body = (
      <ScreenState
        icon={<Database />}
        tone="danger"
        role="alert"
        title={t('editor.products.down')}
        action={
          <>
            {lookup && onProduct && (
              <Button
                loading={checking}
                onClick={() => void lookAgain(miss.code)}
              >
                {t('common.retry')}
              </Button>
            )}
            <Button variant="plain" onClick={onManual}>
              {t('editor.products.manual')}
            </Button>
          </>
        }
      >
        {t('editor.products.down_body', { code: miss.code })}
      </ScreenState>
    );
  else if (one && !rows.length && digits !== null && lookup && onProduct)
    body = (
      <div className="photo-ingredients__digits">
        <BarcodeField
          // The digits are typed at once, as in the mockup.
          ref={focus}
          value={digits}
          onChange={setDigits}
          lookup={lookup}
          // Not found: the field says why; «Back» leads to «Enter manually».
          onResult={(r) => r.product && onProduct(r.product)}
        />
        <Button variant="plain" onClick={() => setDigits(null)}>
          {t('editor.products.back')}
        </Button>
      </div>
    );
  else if (one && !rows.length)
    body = (
      <ScreenState
        icon={ai ? <SearchX /> : <ScanBarcode />}
        role="status"
        title={t(ai ? 'editor.products.none' : 'editor.products.no_code')}
        action={
          <>
            <Button onClick={onRetake}>
              <Camera aria-hidden="true" />
              {t('editor.products.retake')}
            </Button>
            {digitsButton}
            <Button variant="plain" onClick={onManual}>
              {t('editor.products.manual')}
            </Button>
          </>
        }
      >
        {t(ai ? 'editor.products.none_body' : 'editor.products.no_code_body')}
      </ScreenState>
    );
  else {
    const full = shots.length >= MAX_SHOTS;
    body = (
      <div className="photo-ingredients">
        <div className="photo-ingredients__shots">
          {shots.map((s, i) => (
            <span
              key={s.key}
              className="photo-ingredients__shot"
              role="img"
              aria-label={t('editor.products.shot', { n: num(i + 1) })}
            >
              {s.url && <img src={s.url} alt="" />}
              <span className="photo-ingredients__shot-n" aria-hidden="true">
                {num(i + 1)}
              </span>
              {s.state === 'wait' && (
                <span
                  className="button__spinner photo-ingredients__spinner"
                  aria-hidden="true"
                />
              )}
            </span>
          ))}
          {!full && (
            <button
              type="button"
              className="photo-ingredients__shot photo-ingredients__more"
              aria-label={t('editor.products.more_a11y')}
              onClick={() => moreInput.current?.click()}
            >
              <Camera aria-hidden="true" />
            </button>
          )}
          <span className="photo-ingredients__shots-note">
            {t(full ? 'editor.products.more_full' : 'editor.products.more')}
          </span>
        </div>
        <p className="photo-ingredients__hint">
          <Sparkle aria-hidden="true" />
          {t(fridge ? 'fridge.photo.note' : 'editor.products.note')}
        </p>
        <List>
          {shots.map((s, i) => {
            const n = num(i + 1);
            return (
              <Fragment key={s.key}>
                {!one && (
                  <li className="photo-ingredients__sep">
                    {t('editor.products.shot', { n })}
                  </li>
                )}
                {s.state === 'wait' ? (
                  <li className="list__item">
                    <div
                      className="list-row photo-ingredients__line"
                      role="status"
                    >
                      <span>
                        {t('editor.products.shot_wait')}
                        <span className="photo-ingredients__line-sub">
                          {t('editor.products.shot_wait_sub')}
                        </span>
                      </span>
                      <span
                        className="button__spinner photo-ingredients__spinner"
                        aria-hidden="true"
                      />
                    </div>
                  </li>
                ) : s.state === 'error' ? (
                  <li className="list__item">
                    <div
                      className="list-row photo-ingredients__line"
                      role="alert"
                    >
                      <span>
                        {t('editor.products.shot_error', { n })}
                        {s.limit && (
                          <span className="photo-ingredients__line-sub">
                            {t(s.limit)}
                          </span>
                        )}
                      </span>
                      <Button
                        small
                        variant="tonal"
                        onClick={() => void recognize(s)}
                      >
                        {t('common.retry')}
                      </Button>
                    </div>
                  </li>
                ) : !s.state.length ? (
                  <li className="list__item">
                    <div
                      className="list-row photo-ingredients__line"
                      role="status"
                    >
                      <span>{t('editor.products.shot_none', { n })}</span>
                    </div>
                  </li>
                ) : (
                  s.state.map((r) => {
                    const g = gramsOf(r);
                    const wu = w.as(r.item.unit);
                    const tag = r.byHand ? undefined : r.item.weight;
                    const pcs = !!matchOf(r)?.pcs;
                    return (
                      <IngredientRow
                        key={r.key}
                        name={r.name}
                        kcal={g === null ? 0 : scaleItem(r.item, g).kcal}
                        grams={r.grams}
                        units={units}
                        unit={r.item.unit}
                        error={
                          !tried
                            ? undefined
                            : pcs
                              ? piecesOf(r) === null && !r.skip
                                ? t('fridge.photo.pieces_err')
                                : undefined
                              : g === null && !r.skip
                                ? t('editor.grams_err', {
                                    max: wu.fmt(MAX_G),
                                    u: wu.u,
                                  })
                                : undefined
                        }
                        estimate={tag === 'estimate'}
                        barcode={r.item.weight === 'barcode'}
                        from={
                          tag === 'scale' || tag === 'package' ? tag : undefined
                        }
                        wontFit={!fits.includes(r)}
                        share={shareOf(r)}
                        note={fridge ? mergeNote(r) : noteOf(r, g)}
                        skipped={fridge && !!r.skip}
                        pcs={pcs}
                        onGramsChange={(grams) =>
                          setRow(r.key, {
                            grams,
                            byHand: true,
                            amount: undefined,
                            // Grams by hand: no longer the share of the gross weight.
                            edible: r.edible && { ...r.edible, unlinked: true },
                          })
                        }
                        onEdit={() =>
                          fridge
                            ? setRow(r.key, { skip: !r.skip })
                            : setEditing(r.key)
                        }
                      />
                    );
                  })
                )}
              </Fragment>
            );
          })}
        </List>
        <input
          ref={moreInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f && shots.length < MAX_SHOTS) more(f);
          }}
        />
      </div>
    );
  }

  const over = rows.length > fit;
  const footer = rows.length > 0 && (
    <>
      {over && !fridge && (
        <Banner tone="warning">
          {t('editor.products.limit_fit', {
            have: num(MAX_RECIPE_INGREDIENTS - free),
            n: num(fit),
          })}
        </Banner>
      )}
      <Button disabled={!adding} onClick={add}>
        {fridge
          ? t('fridge.photo.add', { count: adding })
          : over
            ? t('editor.products.add_first', { n: num(fit) })
            : t('editor.products.add', { n: num(rows.length) })}
      </Button>
    </>
  );

  return (
    <>
      <Sheet
        open={!open}
        full
        fit
        onClose={onClose}
        title={
          digits !== null && !rows.length
            ? t('editor.products.digits_title')
            : t(fridge ? 'fridge.photo.title' : 'editor.products.title')
        }
        footer={footer}
      >
        {body}
      </Sheet>
      {open && (
        <DishSheet
          original={{ ...open.item, name: open.name }}
          grams={gramsOf(open) ?? open.item.grams}
          units={units}
          product={open.product}
          amount={
            open.product &&
            (open.amount ?? { mode: 'weight', value: gramsOf(open) ?? 0 })
          }
          edible={open.edible}
          title={t('editor.ingredient')}
          amountTitle={t('editor.used')}
          edibleTitle={t('editor.products.edible_title')}
          deleteLabel={t('editor.products.remove')}
          onDone={(name, g, _, amount, pack, edible) => {
            setRow(open.key, {
              name,
              grams: String(w.as(open.item.unit).show(g)),
              edible,
              // New grams not taken from the gross weight are the user's own, as typed in the row.
              ...(!open.product &&
                g !== gramsOf(open) &&
                !(edible && !edible.unlinked) && { byHand: true }),
              ...(open.product && {
                amount,
                pack: { ...open.pack, ...pack },
                product: { ...open.product, ...pack },
              }),
            });
            setEditing(null);
          }}
          onDelete={() => {
            setShots((s) =>
              mapRows(s, (rs) => rs.filter((r) => r.key !== open.key)),
            );
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
