import { useEffect, useRef, useState, type Ref } from 'react';
import { Barcode, Camera } from 'lucide-react';
import { normalizeGtin, type IngredientsRecognition } from '@oct/shared';
import { aiLimitKey, ApiError, isDemoOff } from '../../api/client';
import type { BarcodeResult } from '../../data/products';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/translate';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { Field } from '../Field/Field';
import './BarcodeField.css';

/** The error for a typed barcode, none when empty or valid (OCT-313 §3). */
export function barcodeError(text: string): Key | undefined {
  if (!text.trim() || normalizeGtin(text)) return undefined;
  const digits = text.replace(/[\s-]/g, '');
  return /^\d{8,14}$/.test(digits)
    ? 'errors.barcode_invalid'
    : 'manual_dish.barcode.err';
}

/** Why a lookup gave no product; none when it found one. Shared with `AltBarcodeHint`. */
export function missingNote(r: BarcodeResult) {
  if (r.product) return undefined;
  return r.off === 'offline'
    ? 'offline'
    : r.off === 'down'
      ? 'off_down'
      : r.off === 'disabled'
        ? 'off_disabled'
        : r.off === 'blocked'
          ? 'off_blocked'
          : 'not_found';
}

/** Reads a photo of a package the way «Ingredients from photo» does (OCT-1025). */
export type BarcodePhoto = (
  file: File,
  signal: AbortSignal,
) => Promise<IngredientsRecognition>;

type Props = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Error from the form (on «Add»); a «Find» with a wrong code shows it too. */
  error?: string;
  /** Own products → cache → Open Food Facts; offline, this device only. */
  lookup: (code: string, signal?: AbortSignal) => Promise<BarcodeResult>;
  /** A lookup answered; `product` null: not found. */
  onResult: (result: BarcodeResult) => void;
  /** Look the code up once on mount, e.g. digits typed in the name search (OCT-587 3.4). */
  autoFind?: boolean;
  /** The caller shows the answer itself: no found banner, no miss note (supplements). */
  quiet?: boolean;
  /** Set: a camera in the empty field (OCT-1025); the photo's products, as «Ingredients from photo» reads them. */
  photo?: BarcodePhoto;
  /** The form opens a found product with no weight (recipe, OCT-1057): the banner asks to enter it. */
  blankAmount?: boolean;
  ref?: Ref<HTMLInputElement>;
};

/** OCT-313 §3: «Barcode» with «Find» inside (Enter = «Find»); reused by supplements. */
export function BarcodeField({
  value,
  onChange,
  onBlur,
  error,
  lookup,
  onResult,
  autoFind,
  quiet,
  photo,
  blankAmount,
  ref,
}: Props) {
  const { t } = useT();
  const [searching, setSearching] = useState(false);
  const [wrong, setWrong] = useState(false);
  // Shown while the field still holds the code it answers.
  const [answer, setAnswer] = useState<{ code: string; r: BarcodeResult }>();
  const [reading, setReading] = useState(false);
  // What the last photo gave when it filled nothing; cleared by typing.
  const [shot, setShot] = useState<{ text: string; found?: boolean }>();
  const fileInput = useRef<HTMLInputElement>(null);
  const asked = useRef('');
  const pending = useRef<AbortController>(undefined);
  const code = normalizeGtin(value);
  const result =
    !quiet && answer && answer.code === code ? answer.r : undefined;
  const own = barcodeError(value);

  const find = async () => {
    if (!code) return setWrong(true);
    setShot(undefined);
    asked.current = code;
    setSearching(true);
    pending.current?.abort();
    pending.current = new AbortController();
    let r: BarcodeResult;
    try {
      r = await lookup(code, pending.current.signal);
    } catch (err) {
      // The demo's «not in the demo» sheet answers instead: no «down» under it.
      if (isDemoOff(err)) {
        asked.current = '';
        return setSearching(false);
      }
      r = { product: null, from: null, off: 'down' };
    }
    // Typed on meanwhile: this answer is for another code.
    if (asked.current !== code) return;
    setSearching(false);
    setAnswer({ code, r });
    onResult(r);
  };

  useEffect(() => {
    if (autoFind) void find();
    // Left the screen: a late answer must not open anything.
    return () => {
      asked.current = '';
      pending.current?.abort();
    };
    // Once: a later code is looked up by «Find».
  }, []);

  const shoot = async (file: File) => {
    pending.current?.abort();
    const { signal } = (pending.current = new AbortController());
    asked.current = '';
    setSearching(false);
    setShot(undefined);
    setReading(true);
    let r: IngredientsRecognition;
    try {
      r = await photo!(file, signal);
    } catch (err) {
      if (signal.aborted) return;
      setReading(false);
      return setShot({
        text: t(
          err instanceof ApiError && err.code === 'network'
            ? 'editor.products.offline_body'
            : (aiLimitKey(err) ?? 'manual_dish.barcode.photo_fail'),
        ),
      });
    }
    // Closed or typed on meanwhile: the form is not filled.
    if (signal.aborted) return;
    setReading(false);
    const [item, ...more] = r.items;
    const miss = r.missed?.[0];
    if (more.length)
      return setShot({ text: t('manual_dish.barcode.photo_many') });
    if (item?.product) {
      onChange(item.barcode ?? item.product.code);
      onResult({ product: item.product, from: null, off: 'found' });
      return setShot({
        text: t(
          blankAmount
            ? 'manual_dish.barcode.photo_found_blank'
            : 'manual_dish.barcode.photo_found',
        ),
        found: true,
      });
    }
    if (!miss) return setShot({ text: t('manual_dish.barcode.photo_fail') });
    // Read but not found: the code stays in the field, «Find» asks again.
    onChange(miss.code);
    onResult({ product: null, from: null, off: miss.status });
    setShot({
      text: t(
        miss.status === 'down'
          ? 'editor.products.down_body'
          : 'editor.products.not_in_base_body',
        { code: miss.code },
      ),
    });
  };

  const note = result && missingNote(result);
  const missing: Key | undefined = note && `manual_dish.barcode.${note}`;

  return (
    <div className="barcode-field">
      <Field
        ref={ref}
        label={t('manual_dish.barcode.label')}
        placeholder={t(
          reading ? 'manual_dish.barcode.reading' : 'manual_dish.barcode.ph',
        )}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          setWrong(false);
          asked.current = '';
          setSearching(false);
          setShot(undefined);
          // Typing over a photo still being read: its answer must not fill the form.
          if (reading) {
            pending.current?.abort();
            setReading(false);
          }
          onChange(e.target.value);
        }}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (!searching) void find();
        }}
        error={error ?? (wrong && own ? t(own) : undefined)}
        hint={
          result || shot
            ? undefined
            : t(
                photo
                  ? 'manual_dish.barcode.photo_hint'
                  : 'manual_dish.barcode.hint',
              )
        }
        action={
          // The camera in the empty field; digits typed: «Find» instead (mockup OCT-1001 §6).
          photo && (reading || !value.trim()) ? (
            <Button
              variant="tonal"
              small
              loading={reading}
              aria-label={t('manual_dish.barcode.photo')}
              onClick={() => fileInput.current?.click()}
            >
              {!reading && <Camera aria-hidden="true" />}
            </Button>
          ) : (
            <Button
              variant="tonal"
              small
              loading={searching}
              onClick={() => void find()}
            >
              {t(
                searching
                  ? 'manual_dish.barcode.searching'
                  : 'manual_dish.barcode.find',
              )}
            </Button>
          )
        }
      />
      {photo && (
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void shoot(file);
          }}
        />
      )}
      {shot?.found && (
        <Banner tone="accent" icon={<Barcode aria-hidden="true" />}>
          {shot.text}
        </Banner>
      )}
      {shot && !shot.found && (
        <p
          className="barcode-field__note barcode-field__note--warning"
          role="status"
        >
          {shot.text}
        </p>
      )}
      {result?.product && result.from && (
        <Banner tone="accent" icon={<Barcode aria-hidden="true" />}>
          {t(
            // With kcal the sheet asks «How much you ate», not the weight (OCT-418).
            `manual_dish.barcode.${blankAmount ? 'found_blank' : result.product.kcal100 != null ? 'found_amount' : result.product.per === 'ml' ? 'found_ml' : 'found'}.${result.from}`,
          )}
        </Banner>
      )}
      {missing && (
        <p
          className={`barcode-field__note${result?.off === 'down' ? ' barcode-field__note--warning' : ''}`}
          role="status"
        >
          {t(missing)}
        </p>
      )}
    </div>
  );
}
