import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Heart, ImageOff } from 'lucide-react';
import { flushSync } from 'react-dom';
import {
  DRINK_ML,
  editEntry,
  entryFrom,
  mlToFlOz,
  type DrinkEntry,
  type DrinkEntryPatch,
  type Units,
} from '@oct/shared';
import { useEntryPhotoSrc } from '../../data/DataContext';
import type { StoredDrinkEntry } from '../../data/db';
import type { DrinkEditResult } from '../../data/outbox';
import { thumbUrl } from '../../data/thumbs';
import { mergePack, packAt, type Pack100 } from '../micros/pack';
import type { PackResult } from '../micros/usePackRead';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { DishMicros } from '../../ui/DishMicros/DishMicros';
import { DrinkThumb } from '../../ui/DrinkThumb/DrinkThumb';
import { Field } from '../../ui/Field/Field';
import { healthSource } from '../../ui/HealthMark/HealthMark';
import { PackageMicrosForm } from '../../ui/PackageMicrosForm/PackageMicrosForm';
import { PhotoViewer, ViewerMark } from '../../ui/PhotoViewer/PhotoViewer';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { restore } from '../../ui/useModalDialog';
import { amountMl } from './AmountSheet';
import { DrinkArt } from './DrinkMenu';
import { useVolume } from './format';
import type { DrinkTileInfo } from './WaterCard';
import './WaterCard.css';
import '../weight/WeighInSheet.css';
import './DrinkEntrySheet.css';
import { SEP } from '../../i18n/translate';

/** Glass, can, bottle (OCT-797): ml, or fl oz in US units. */
const CHIPS = { metric: [250, 330, 500], us: [8, 12, 16] } as const;

/** `HH:mm` of `at` on the device clock, as `<input type="time">` takes it. */
const hhmm = (at: Date) =>
  `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

export type DrinkPatch = Omit<DrinkEntryPatch, 'snapshot'>;

type Props = {
  /** The entry to edit; null keeps the sheet closed. */
  entry: StoredDrinkEntry | null;
  /** The Water card's row, in its order (AC-1.6). */
  tiles: readonly DrinkTileInfo[];
  units: Units;
  /** Local today: a today's entry can't move past now (AC-1.4). */
  today: string;
  /** A sent entry without a network: nothing can change (AC-1.9). */
  locked: boolean;
  /** Locked, but still waiting to sync (the app): it can be deleted. */
  deletable?: boolean;
  onSave: (patch: DrinkPatch) => Promise<DrinkEditResult>;
  onDelete: () => void;
  onClose: () => void;
  /** The micros module on: a scanned or photo drink shows its micros and «From the package» (ADR-0064 §6); `read`: AI with photos is ready. */
  packMicros?: { read?: (file: File) => Promise<PackResult> };
  /** Stories: the clock. */
  now?: () => Date;
};

/** OCT-797: edit a drink entry's drink, amount, time and «Count as water» (ADR-0051 §5). */
export function DrinkEntrySheet({ entry, onClose, ...rest }: Props) {
  const { t } = useT();
  return (
    <Sheet
      open={entry !== null}
      onClose={onClose}
      title={t('water.edit_title')}
    >
      {entry && (
        <Form key={entry.clientId} entry={entry} onClose={onClose} {...rest} />
      )}
    </Sheet>
  );
}

function Form({
  entry,
  tiles,
  units,
  today,
  locked,
  deletable = false,
  onSave,
  onDelete,
  onClose,
  packMicros,
  now = () => new Date(),
}: Props & { entry: StoredDrinkEntry }) {
  const { t, num, locale } = useT();
  const source = healthSource(entry);
  const toast = useToast();
  const volume = useVolume(units);
  const id = useId();
  const startTime = hhmm(new Date(entry.takenAt));
  // null: untouched, so a US amount shown rounded is not a change.
  const [text, setText] = useState<string | null>(null);
  const [time, setTime] = useState(startTime);
  const [key, setKey] = useState<string | null>(null);
  const [counts, setCounts] = useState(entry.countsWater);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<'save' | 'drink_gone' | null>(null);
  const [pack100, setPack100] = useState<Pack100>({});
  const [packing, setPacking] = useState(false);

  const ml = text === null ? entry.ml : amountMl(text, units);
  const pick = key === null ? undefined : tiles.find((d) => d.key === key);
  const [h, m] = time.split(':').map(Number);
  const at = new Date(entry.takenAt);
  at.setHours(h!, m!, 0, 0);
  const clock = now();
  // An untouched time stays as it is, even ahead of this device's clock.
  const late = time !== startTime && entry.date === today && at > clock;
  const timeOf = (d: Date) =>
    new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(d);

  // Only what changed goes (ADR-0051 §4): an untouched time keeps its seconds.
  const patch: DrinkPatch = {};
  if (ml && ml !== entry.ml) patch.ml = ml;
  if (time !== startTime) patch.takenAt = at.toISOString();
  if (pick) patch.drinkKey = pick.key as DrinkPatch['drinkKey'];
  if (pick || counts !== entry.countsWater) patch.countsWater = counts;
  const scaled = editEntry(
    entry,
    patch,
    pick && entryFrom(pick, ml || entry.ml),
  );
  // Own drinks and recipes have no micros of their own; another drink drops this one's.
  const microsShown =
    !!packMicros && !pick && (!!entry.barcode || entry.drinkKey === null);
  // Only the package form brings new micros: a new ml alone is scaled by the server (ADR-0051 §2).
  if (microsShown && Object.keys(pack100).length)
    patch.micros = mergePack(scaled.micros, packAt(pack100, scaled.ml));
  const preview = patch.micros ? { ...scaled, micros: patch.micros } : scaled;
  const changed = Object.keys(patch).length > 0;
  const bad = !ml || late;

  const save = async () => {
    if (!changed || bad || locked || saving) return;
    setSaving(true);
    setFailed(null);
    let result: DrinkEditResult;
    try {
      result = await onSave(patch);
    } catch {
      result = 'offline';
    }
    setSaving(false);
    if (result === 'offline') return setFailed('save');
    if (result === 'drink_gone') return setFailed('drink_gone');
    // The toast must not land in the closing sheet.
    flushSync(onClose);
    toast({ text: t(result === 'done' ? 'water.edited' : 'water.edit_gone') });
  };

  const name = (d: DrinkEntry) =>
    d.name ?? t(`drinks.${d.drinkKey}` as 'drinks.water');
  const row = [null, ...tiles.filter((d) => d.key !== entry.drinkKey)] as const;
  const onArrow = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const radios = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role=radio]',
      ),
    ];
    const at = radios.indexOf(event.target as HTMLButtonElement);
    const next = radios[(at + step + radios.length) % radios.length]!;
    next.focus();
    next.click();
  };
  const choose = (d: DrinkTileInfo | null) => {
    setKey(d?.key ?? null);
    setCounts(d ? d.countsWater : entry.countsWater);
    setFailed(null);
  };
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${entry.date}T00:00:00Z`));
  const chips = CHIPS[units === 'us' ? 'us' : 'metric'];
  const shownAmount =
    text ??
    String(
      units === 'us' ? Math.round(mlToFlOz(entry.ml) * 10) / 10 : entry.ml,
    );
  const unit = t(units === 'us' ? 'unit.fl_oz' : 'unit.ml');
  const macros = (e: DrinkEntry) =>
    t('water.macros', {
      p: num(Math.round(e.proteinG)),
      f: num(Math.round(e.fatG)),
      c: num(Math.round(e.carbsG)),
    });
  const kcal = (e: DrinkEntry) =>
    t('meal.kcal', { n: num(Math.round(e.kcal)) });

  if (packing)
    return (
      <PackageMicrosForm
        product={`${name(entry)}${SEP}${volume(preview.ml)}`}
        unit="ml"
        grams={preview.ml}
        micros={preview.micros}
        barcode={!!entry.barcode}
        read={packMicros?.read}
        onBack={() => setPacking(false)}
        onSave={(p) => {
          // Back in «Drink» first, or the toast lands in the closing step.
          flushSync(() => setPacking(false));
          setPack100((was) => ({ ...was, ...p }));
          toast({
            text: t(
              entry.barcode ? 'micros.pack.saved_barcode' : 'micros.pack.saved',
            ),
          });
        }}
      />
    );

  return (
    <form
      className="drink-entry"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {locked && (
        <Banner tone="warning">
          {t(deletable ? 'water.edit_unsent' : 'water.edit_offline')}
        </Banner>
      )}
      {failed === 'save' && (
        <Banner tone="danger">{t('water.edit_save_err')}</Banner>
      )}
      <div className="drink-entry__hero">
        {entry.photo || entry.photoKey ? (
          <EntryPhoto
            entry={entry}
            name={name(entry)}
            time={timeOf(new Date(entry.takenAt))}
          />
        ) : pick ? (
          <DrinkArt drink={pick} />
        ) : (
          <DrinkThumb
            drinkKey={entry.drinkKey}
            illustration={entry.illustration}
            size="var(--drink-tile-size)"
          />
        )}
        <div className="drink-entry__what">
          <p className="drink-entry__name">{pick?.name ?? name(entry)}</p>
          <p className="drink-entry__kcal" aria-live="polite">
            {Math.round(preview.kcal) !== Math.round(entry.kcal) && (
              <>
                <s>{num(Math.round(entry.kcal))}</s>{' '}
              </>
            )}
            <b>{kcal(preview)}</b>
            {SEP}
            {macros(preview)}
          </p>
        </div>
      </div>
      {/* Health won't touch it once edited (W2, OCT-1129); gone after the first edit. */}
      {source && (
        <p className="weigh-in__note weigh-in__note--health">
          <Heart aria-hidden="true" />
          {t(`water.from_${source}`)}
        </p>
      )}
      <fieldset className="drink-entry__fields" disabled={locked}>
        <Field
          label={t('water.edit_amount')}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          suffix={unit}
          value={shownAmount}
          onChange={(event) => setText(event.target.value)}
          error={
            ml
              ? undefined
              : t('water.range', {
                  min: volume(DRINK_ML.min),
                  max: volume(DRINK_ML.max),
                })
          }
        />
        <Field
          label={t('water.edit_time')}
          type="time"
          required
          value={time}
          onClick={(event: MouseEvent<HTMLInputElement>) => {
            try {
              event.currentTarget.showPicker(); // desktop Chrome: a click alone only focuses
            } catch {
              // No showPicker, or no user activation: the native behaviour stays.
            }
          }}
          // A cleared field keeps the value.
          onChange={(event) =>
            event.target.value && setTime(event.target.value)
          }
          error={
            late ? t('water.edit_time_err', { time: timeOf(clock) }) : undefined
          }
        />
      </fieldset>
      <fieldset className="drink-entry__chips" disabled={locked}>
        {chips.map((v) => (
          <button
            key={v}
            type="button"
            className="drink-entry__chip"
            aria-pressed={shownAmount === String(v)}
            onClick={() => setText(String(v))}
          >
            {`${num(v)}\u00a0${unit}`}
          </button>
        ))}
      </fieldset>
      <fieldset className="drink-entry__drinks-set" disabled={locked}>
        <span className="drink-entry__label" id={`${id}-drink`}>
          {t('water.edit_drink_label')}
        </span>
        <div
          className="drink-entry__drinks"
          role="radiogroup"
          aria-labelledby={`${id}-drink`}
          aria-describedby={failed === 'drink_gone' ? `${id}-gone` : undefined}
          onKeyDown={onArrow}
        >
          {row.map((d) => {
            const on = d === null ? key === null : key === d.key;
            return (
              <button
                key={d?.key ?? ''}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                className="drink-tile drink-entry__tile"
                onClick={() => choose(d)}
              >
                {d ? (
                  <DrinkArt drink={d} />
                ) : (
                  <DrinkThumb
                    drinkKey={entry.drinkKey}
                    illustration={entry.illustration}
                    size="var(--drink-tile-size)"
                  />
                )}
                <span className="drink-entry__tile-name">
                  {d ? d.name : name(entry)}
                </span>
              </button>
            );
          })}
        </div>
        {failed === 'drink_gone' && (
          <p className="drink-entry__err" id={`${id}-gone`} role="alert">
            {t('water.drink_gone')}
          </p>
        )}
      </fieldset>
      <div className="drink-entry__counts">
        <span className="drink-entry__counts-text">
          <span id={`${id}-counts`}>{t('water.edit_counts')}</span>
          <span className="drink-entry__label" id={`${id}-counts-note`}>
            {counts
              ? t(
                  entry.date === today
                    ? 'water.edit_counts_on'
                    : 'water.edit_counts_on_past',
                  { amount: volume(ml || entry.ml), date },
                )
              : t('water.edit_counts_off')}
          </span>
        </span>
        <Switch
          checked={counts}
          onChange={setCounts}
          label={t('water.edit_counts')}
          aria-describedby={`${id}-counts-note`}
          disabled={locked}
        />
      </div>
      {microsShown && (
        <DishMicros
          micros={preview.micros}
          source={entry.barcode ? 'barcode' : 'manual'}
          amount={volume(preview.ml)}
          units={units}
          onPack={locked ? undefined : () => setPacking(true)}
        />
      )}
      <div className="drink-entry__actions">
        <Button
          type="submit"
          disabled={!changed || bad || locked}
          loading={saving}
        >
          {t('water.edit_save')}
        </Button>
        <Button
          type="button"
          variant="danger-plain"
          disabled={locked && !deletable}
          onClick={onDelete}
        >
          {t('water.edit_delete')}
        </Button>
      </div>
    </form>
  );
}

/** The entry's shot in place of the picture: a tap opens it full screen over the sheet (OCT-1409). */
function EntryPhoto({
  entry,
  name,
  time,
}: {
  entry: StoredDrinkEntry;
  name: string;
  time: string;
}) {
  const { t } = useT();
  const src = useEntryPhotoSrc(entry);
  const [viewer, setViewer] = useState(false);
  const [broken, setBroken] = useState<string>();
  if (!src) return <span className="drink-entry__photo" />;
  if (broken === src)
    return (
      <div
        className="drink-entry__photo drink-entry__photo--broken"
        role="img"
        aria-label={t('edit.photo.unavailable')}
      >
        <ImageOff aria-hidden="true" />
      </div>
    );
  const { photo } = entry;
  return (
    <>
      <button
        type="button"
        className="drink-entry__photo viewer-open"
        aria-label={t('photoViewer.open_drink', { name })}
        aria-haspopup="dialog"
        onClick={(event) => {
          // Safari leaves the focus on the sheet's title: the viewer must return it here.
          restore(event.currentTarget, true);
          setViewer(true);
        }}
      >
        <img src={src} alt="" onError={() => setBroken(src)} />
        <ViewerMark />
      </button>
      <PhotoViewer
        open={viewer}
        onClose={() => setViewer(false)}
        preview={src}
        // A waiting photo is the original itself; nothing on the server yet.
        full={!photo ? src : photo.full ? thumbUrl(photo.id, 'full') : null}
        title={`${name}, ${time}`}
        alt={t('photoViewer.alt_drink', { name })}
      />
    </>
  );
}
