import { useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { Camera, Pencil, Trash2, WifiOff } from 'lucide-react';
import { z } from 'zod';
import {
  DRINK_ML,
  drinkFromRecognized,
  drinkNameTaken,
  matchIllustration,
  type Drink,
  type DrinkInput,
  type IllustrationId,
  type Macros,
} from '@oct/shared';
import { api, ApiError } from '../../api/client';
import { usePhotoSrc } from '../../data/thumbs';
import { useT } from '../../i18n';
import { ImageDecodeError, prepareImage } from '../meals/prepareImage';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import {
  DishIllustration,
  illustrationLabel,
} from '../../ui/DishIllustration/DishIllustration';
import { Field } from '../../ui/Field/Field';
import { parseDecimal } from '../../ui/FormList/FormList';
import { IllustrationPicker } from '../../ui/IllustrationPicker/IllustrationPicker';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import './CustomDrinkSheet.css';

/** The picture matched by the name; a name with no match gets the generic drink, not a plate. */
export const drinkIllustration = (name: string): IllustrationId => {
  const id = matchIllustration(name);
  return id === 'plate' ? 'drinks' : id;
};

const NUMBERS = [
  ['kcal', 'kcal', 1000],
  ['proteinG', 'protein', 100],
  ['fatG', 'fat', 100],
  ['carbsG', 'carbs', 100],
] as const;
type Num = (typeof NUMBERS)[number][0];
type Fields = 'name' | 'defaultMl' | Num;
const photoSchema = z.object({ photoId: z.string() });

// The decimal separator follows the interface language; the parser takes both.
const show = (n: number, locale: string) =>
  n ? (locale === 'ru' ? String(n).replace('.', ',') : String(n)) : '';

type Props = {
  /** Set: «Drink» with its values and «Delete drink»; none: a new one. */
  drink?: Drink;
  /** A new drink prefilled, as from a photo drink (OCT-595 AC-3.3). */
  draft?: Pick<DrinkInput, 'name'> & Partial<DrinkInput>;
  /**
   * Totals recognised on a photo (OCT-627 1b): titled «To my drinks». No `ml` (E-2): per 100 ml
   * waits for the amount typed here.
   */
  recognised?: Macros & { ml: number | null };
  /** URL of the review shot: shown as the photo, uploaded as the drink's own on save (ADR-0008). */
  shot?: string;
  online: boolean;
  /** The user's live own drinks: a name one of them has is refused (ADR-0062 §3a). */
  own: readonly Drink[];
  /** Resolves when saved; a rejection keeps the sheet open with an error. */
  onSave: (input: DrinkInput) => Promise<unknown>;
  onDelete?: () => void;
  onClose: () => void;
};

/** OCT-147 3.4–3.5: the user's own drink, per 100 ml. The screen mounts it while open. */
export function CustomDrinkSheet({
  drink,
  draft,
  recognised,
  shot: reviewShot,
  online,
  own,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const { t, locale, num } = useT();
  const toast = useToast();
  const from = drink ?? draft;
  const [text, setText] = useState<Record<Fields, string>>({
    name: from?.name ?? '',
    defaultMl: from?.defaultMl ? String(from.defaultMl) : '',
    kcal: show(from?.kcal ?? 0, locale),
    proteinG: show(from?.proteinG ?? 0, locale),
    fatG: show(from?.fatG ?? 0, locale),
    carbsG: show(from?.carbsG ?? 0, locale),
  });
  // null: follows the name, as a dish's picture (OCT-33).
  const [picked, setPicked] = useState<IllustrationId | null>(
    drink && drink.illustration !== drinkIllustration(drink.name)
      ? drink.illustration
      : null,
  );
  const [countsWater, setCountsWater] = useState(
    drink?.countsWater ?? draft?.countsWater ?? true,
  );
  const [touched, setTouched] = useState<Partial<Record<Fields, boolean>>>({});
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // By the local list or the server, until the name is edited.
  const [taken, setTaken] = useState(false);
  // The last try got no clear answer: the drink may be in `own` already, so the server decides.
  const unclear = useRef(false);
  // The uploaded copy of the shot, so a repeated save is the same save.
  const uploaded = useRef<{ shot: string; id: string } | null>(null);
  const [photoId, setPhotoId] = useState(from?.photoId ?? null);
  const [shot, setShot] = useState(reviewShot);
  const photoSrc = usePhotoSrc(photoId);
  const pic = shot ?? photoSrc;
  const [uploading, setUploading] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const refs = useRef<Partial<Record<Fields, HTMLInputElement | null>>>({});

  const name = text.name.trim();
  const illustration = picked ?? drinkIllustration(name);
  const values = {} as Record<Num, number>;
  const errors: Partial<Record<Fields, string>> = name
    ? {}
    : { name: t('drink_form.name_err') };
  for (const [k, , max] of NUMBERS) {
    // Empty is 0 (OCT-147 3.4).
    const n = text[k].trim() ? parseDecimal(text[k].trim()) : 0;
    if (n === null || !Number.isFinite(n) || n < 0)
      errors[k] = t('manual_dish.err.number');
    else if (n > max) errors[k] = t('drink_form.err_max', { max: num(max) });
    else values[k] = n;
  }
  // Empty: a tap logs 250 ml (ADR-0046 §4).
  const ml = text.defaultMl.trim() ? Number(text.defaultMl.trim()) : null;
  const noMl = !!recognised && !recognised.ml;
  // E-2: per 100 ml comes from the typed amount, so it stays locked until there is one.
  const locked = noMl && ml === null;
  if (
    ml !== null &&
    !(Number.isInteger(ml) && ml >= DRINK_ML.min && ml <= DRINK_ML.max)
  )
    errors.defaultMl = t('drink_form.default_amount_err', {
      min: num(DRINK_ML.min),
      max: num(DRINK_ML.max),
    });

  const field = (k: Fields) => ({
    ref: (el: HTMLInputElement | null) => {
      refs.current[k] = el;
    },
    value: text[k],
    onChange: (e: { target: { value: string } }) => {
      if (k === 'name') setTaken(false);
      setText((s) => ({
        ...s,
        [k]: e.target.value,
        ...(noMl && k === 'defaultMl' && per100Text(e.target.value)),
      }));
    },
    onBlur: () => setTouched((s) => ({ ...s, [k]: true })),
    error:
      k === 'name' && taken
        ? t('drink_form.name_taken')
        : touched[k]
          ? errors[k]
          : undefined,
    autoComplete: 'off',
    disabled: !online || (locked && k !== 'name' && k !== 'defaultMl'),
  });
  const per100Text = (amount: string) => {
    const d = drinkFromRecognized({ ...recognised!, name, ml: Number(amount) });
    return Object.fromEntries(
      NUMBERS.map(([k]) => [k, d ? show(d[k], locale) : '']),
    );
  };

  // A failed photo is a toast; the drink keeps the one it had (as RecipeEditor).
  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const blob = await prepareImage(file);
      const { photoId: id } = await api('/api/photos', photoSchema, {
        method: 'POST',
        body: blob,
      });
      setPhotoId(id);
      setShot(undefined);
    } catch (err) {
      if (err instanceof ImageDecodeError || err instanceof ApiError)
        toast({ text: t('drink_form.photo_error') });
      else throw err;
    } finally {
      setUploading(false);
    }
  };
  const removePhoto = () => {
    const was = [photoId, shot] as const;
    setPhotoId(null);
    setShot(undefined);
    toast({
      text: t('drink_form.photo_removed'),
      action: {
        label: t('water.undo'),
        onClick: () => {
          setPhotoId(was[0]);
          setShot(was[1]);
        },
      },
    });
  };

  const save = async () => {
    // OCT-627 1c: Save stays enabled, an empty amount just takes the focus back.
    if (locked) {
      refs.current.defaultMl?.focus();
      return;
    }
    const nameTaken = !unclear.current && !!drinkNameTaken(name, own, drink);
    const first = nameTaken
      ? 'name'
      : (Object.keys(text) as Fields[]).find((k) => errors[k]);
    if (first) {
      // Errors render first, so focus reads them via aria-describedby (WCAG 3.3.1).
      flushSync(() => {
        setTaken(nameTaken);
        setTouched(Object.fromEntries(Object.keys(text).map((k) => [k, true])));
      });
      refs.current[first]?.focus();
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      // Its own copy of the shot: a photo belongs to one meal or drink (ADR-0008).
      if (shot && uploaded.current?.shot !== shot) {
        const { photoId: id } = await api('/api/photos', photoSchema, {
          method: 'POST',
          body: await (await fetch(shot)).blob(),
        });
        uploaded.current = { shot, id };
      }
      await onSave({
        name,
        illustration,
        countsWater,
        ...values,
        photoId: shot ? uploaded.current!.id : photoId,
        defaultMl: ml,
      });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      unclear.current = status === 0 || status >= 500;
      if (err instanceof ApiError && err.code === 'drink_name_taken') {
        flushSync(() => {
          setTaken(true);
          setSaving(false);
        });
        refs.current.name?.focus();
        return;
      }
      // Refused: the photo may be gone or attached elsewhere, the next try uploads it anew.
      if (!unclear.current) uploaded.current = null;
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <>
      <Sheet
        open={!picking}
        onClose={onClose}
        title={t(
          drink
            ? 'drink_form.edit'
            : recognised
              ? 'drink_form.from_shot'
              : 'drink_form.new',
        )}
        footer={
          <div className="drink-form__footer">
            <Button
              disabled={!online}
              loading={saving}
              onClick={() => void save()}
            >
              {saving ? t('drink_form.saving') : t('drink_form.save')}
            </Button>
          </div>
        }
      >
        <div className="drink-form">
          {!online && (
            <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
              {t('drink_form.offline')}
            </Banner>
          )}
          {failed && <Banner tone="danger">{t('drink_form.error')}</Banner>}
          <div className="drink-form__photo">
            {photoId || shot ? (
              pic && <img className="drink-form__pic" src={pic} alt="" />
            ) : (
              <button
                type="button"
                className="drink-form__pic drink-form__illo"
                aria-label={t('edit.illo.change', {
                  name: illustrationLabel(illustration, locale),
                })}
                disabled={!online}
                onClick={() => setPicking(true)}
              >
                <DishIllustration id={illustration} size="100%" />
                <span className="drink-form__illo-dot" aria-hidden="true">
                  <Pencil />
                </span>
              </button>
            )}
            <div className="drink-form__photo-acts">
              <Button
                variant="plain"
                small
                disabled={!online}
                loading={uploading}
                onClick={() => photoInput.current?.click()}
              >
                <Camera aria-hidden="true" />
                {t(
                  photoId || shot
                    ? 'drink_form.photo_change'
                    : 'drink_form.photo_add',
                )}
              </Button>
              {photoId || shot ? (
                <Button
                  variant="danger-plain"
                  small
                  disabled={!online}
                  onClick={removePhoto}
                >
                  <Trash2 aria-hidden="true" />
                  {t('drink_form.photo_remove')}
                </Button>
              ) : null}
              {shot ? (
                <p className="drink-form__photo-note">
                  {t('drink_form.shot_note')}
                </p>
              ) : photoId ? null : (
                <p className="drink-form__photo-note">
                  {t('drink_form.photo_none')}
                </p>
              )}
            </div>
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void onPhoto(e)}
            />
          </div>
          <Field
            {...field('name')}
            label={t('drink_form.name')}
            maxLength={40}
          />
          <Field
            {...field('defaultMl')}
            label={t('drink_form.default_amount')}
            hint={t(
              noMl ? 'drink_form.no_amount' : 'drink_form.default_amount_note',
            )}
            data-autofocus={noMl || undefined}
            inputMode="numeric"
            placeholder="250"
            suffix={t('unit.ml')}
          />
          <h3 className="drink-form__label">{t('drink_form.per100')}</h3>
          <div className="drink-form__numbers">
            {NUMBERS.map(([k, label]) => (
              <Field
                key={k}
                {...field(k)}
                label={t(`drink_form.${label}`)}
                inputMode="decimal"
                suffix={t(k === 'kcal' ? 'today.kcal' : 'unit.g')}
              />
            ))}
          </div>
          {recognised?.ml ? (
            <Banner tone="accent">
              {t('drink_form.recognised', {
                kcal: num(Math.round(recognised.kcal)),
                ml: num(recognised.ml),
              })}
            </Banner>
          ) : null}
          <List footer={t('drink_form.not_water_hint')}>
            <ListRow
              value={
                <Switch
                  checked={!countsWater}
                  onChange={(on) => setCountsWater(!on)}
                  label={t('drink_form.not_water')}
                  disabled={!online}
                />
              }
            >
              {t('drink_form.not_water')}
            </ListRow>
          </List>
          {drink && onDelete && (
            <div className="drink-form__delete">
              <Button
                variant="danger-plain"
                disabled={!online}
                onClick={onDelete}
              >
                {t('drink_form.delete')}
              </Button>
              <p className="drink-form__note">{t('drink_form.delete_note')}</p>
            </div>
          )}
        </div>
      </Sheet>
      <IllustrationPicker
        open={picking}
        onClose={() => setPicking(false)}
        name={name}
        current={illustration}
        manual={picked !== null}
        onPick={(id) => {
          setPicked(id);
          setPicking(false);
        }}
        onReset={() => {
          setPicked(null);
          setPicking(false);
        }}
      />
    </>
  );
}
