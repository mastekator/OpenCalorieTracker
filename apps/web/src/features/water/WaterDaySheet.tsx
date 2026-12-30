import { CircleAlert, CloudOff, Trash2 } from 'lucide-react';
import {
  findOwnDrink,
  type Drink,
  type DrinkEntry,
  type Units,
} from '@oct/shared';
import { useMealStatus } from '../../data/DataContext';
import { useT } from '../../i18n';
import { NATIVE } from '../../native/flag';
import { Badge } from '../../ui/Badge/Badge';
import { DrinkThumb } from '../../ui/DrinkThumb/DrinkThumb';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import { SaveDrinkButton } from './SaveDrinkButton';
import { useVolume } from './format';
import { HealthMark, healthSource } from '../../ui/HealthMark/HealthMark';
import './WaterDaySheet.css';
import { SEP } from '../../i18n/translate';

type Props = {
  open: boolean;
  onClose: () => void;
  /** A past day, YYYY-MM-DD: its date in the title; absent for today. */
  day?: string;
  /** The day's live entries, any order. */
  entries: readonly DrinkEntry[];
  /** Water drunk that day, ml. */
  ml: number;
  goalMl: number;
  units: Units;
  online: boolean;
  /** Hides the entry with «Deleted · Undo»; offline only for one not sent yet (AC-5.3). */
  onDelete: (entry: DrinkEntry) => void;
  /** OCT-627 2a: «Save to my drinks» on an entry from a photo (OCT-660). */
  onSaveDrink?: (entry: DrinkEntry) => void;
  /** The user's live own drinks: such an entry says «In my drinks» instead (ADR-0062 §3a). */
  own?: readonly Drink[];
  /** A tap on the row: the edit sheet (OCT-793 AC-1.1). */
  onEdit?: (entry: DrinkEntry) => void;
};

/** OCT-147 2.3–2.4: «Water today» (or a past day), the day's entries to edit and delete (OCT-793). */
export function WaterDaySheet({
  day,
  open,
  onClose,
  entries,
  ml,
  goalMl,
  units,
  online,
  onDelete,
  onSaveDrink,
  own = [],
  onEdit,
}: Props) {
  const { t, locale } = useT();
  const volume = useVolume(units);
  const date =
    day &&
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`));
  const sorted = [...entries].sort(
    (a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt),
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={date ? t('water.day_on', { date }) : t('water.day')}
    >
      <div className="water-day">
        <p className="water-day__sum">
          <b>{volume(ml)}</b>{' '}
          {t('water.of', {
            goal: volume(goalMl),
            pct: Math.round((ml / goalMl) * 100),
          })}
        </p>
        {sorted.length ? (
          <ul className="water-day__list">
            {sorted.map((e) => (
              <EntryRow
                key={e.clientId}
                entry={e}
                units={units}
                online={online}
                onDelete={() => onDelete(e)}
                onEdit={onEdit && (() => onEdit(e))}
                saved={!!e.name && !!findOwnDrink(e.name, own)}
                onSave={
                  onSaveDrink && e.drinkKey === null
                    ? () => onSaveDrink(e)
                    : undefined
                }
              />
            ))}
          </ul>
        ) : (
          <p className="water-day__note">
            {t(date ? 'water.day_empty_past' : 'water.day_empty')}
          </p>
        )}
        {sorted.length > 0 && !online && (
          <p className="water-day__note">
            {t(
              NATIVE ? 'water.day_note_offline_app' : 'water.day_note_offline',
            )}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function EntryRow({
  entry,
  units,
  online,
  onDelete,
  saved,
  onSave,
  onEdit,
}: {
  entry: DrinkEntry;
  units: Units;
  online: boolean;
  onDelete: () => void;
  saved: boolean;
  onSave?: () => void;
  onEdit?: () => void;
}) {
  const { t, num, locale } = useT();
  const volume = useVolume(units);
  const status = useMealStatus(`drink:${entry.clientId}`);
  const pending = status === 'pending';
  // Not sent yet or refused there: the delete just drops it from the queue, so it works offline.
  const can = online || pending || status === 'error';
  const { dragging, bind, confirm } = useSwipeDelete(
    can ? onDelete : undefined,
  );
  const name = entry.name ?? t(`drinks.${entry.drinkKey}` as 'drinks.water');
  const source = healthSource(entry);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
    new Date(entry.takenAt),
  );
  return (
    <li
      className={`water-day__row${dragging ? ' water-day__row--dragging' : ''}`}
      {...bind}
    >
      <div className="water-day__entry">
        <DrinkThumb
          drinkKey={entry.drinkKey}
          illustration={entry.illustration}
          size="var(--meal-thumb-size)"
          entry={entry}
        />
        <span className="water-day__main">
          {onEdit ? (
            // Its tap area covers the row; delete and save sit above it.
            <button
              type="button"
              className="water-day__name water-day__open"
              aria-label={t('water.edit_row', {
                name,
                time,
                amount: volume(entry.ml),
              })}
              onClick={onEdit}
            >
              {name}
            </button>
          ) : (
            <span className="water-day__name">{name}</span>
          )}
          <span className="water-day__sub">
            {/* kcal joins the caption (OCT-1163): a column of its own squeezed the name at 320 px. */}
            <span>
              {[
                time,
                volume(entry.ml),
                entry.kcal > 0 &&
                  t('meal.kcal', { n: num(Math.round(entry.kcal)) }),
                !entry.countsWater && t('water.not_water'),
              ]
                .filter(Boolean)
                .map((part, i) => (
                  <span key={i}>
                    {i > 0 && SEP}
                    <span className="water-day__nowrap">{part}</span>
                  </span>
                ))}
            </span>
            {source && <HealthMark source={source} />}
            {pending && (
              <Badge>
                <CloudOff aria-hidden="true" />
                {t('meal.status.pending')}
              </Badge>
            )}
            {status === 'error' && (
              <Badge tone="err">
                <CircleAlert aria-hidden="true" />
                {t('meal.status.error')}
              </Badge>
            )}
          </span>
        </span>
        <button
          type="button"
          className="water-day__delete"
          aria-label={t('water.delete', {
            name,
            time,
            amount: volume(entry.ml),
          })}
          // aria-disabled, not disabled: it stays focusable and the note below says why.
          aria-disabled={!can || undefined}
          onClick={() => can && confirm()}
        >
          <Trash2 aria-hidden="true" />
        </button>
        {/* Own line under name and caption (OCT-627 2a), so it does not squeeze the name. */}
        {onSave && (
          <span className="water-day__save">
            <SaveDrinkButton saved={saved} name={name} onClick={onSave} />
          </span>
        )}
      </div>
    </li>
  );
}
