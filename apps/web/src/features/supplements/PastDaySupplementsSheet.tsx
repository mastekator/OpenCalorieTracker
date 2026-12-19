import { Minus, Plus } from 'lucide-react';
import type { DayProgress, Dose, Supplement } from '@oct/shared';
import { useT } from '../../i18n';
import { DoseMark } from '../../ui/DoseMark/DoseMark';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDoseText } from './format';
import './PastDaySupplementsSheet.css';
import { SEP } from '../../i18n/translate';

type Props = {
  open: boolean;
  onClose: () => void;
  /** YYYY-MM-DD. */
  day: string;
  /** Supplements active that day, in list order (ADR-0025 §1). */
  supplements: readonly Supplement[];
  /** The day's doses. */
  doses: readonly Dose[];
  progress: DayProgress;
  online: boolean;
  /** «+»: a dose on that day with the current time (ADR-0025 §3). */
  onAdd: (supplement: Supplement) => void;
  /** «−»: the supplement's latest dose that day. */
  onRemove: (dose: Dose) => void;
};

/** OCT-144 5.5: the supplements of a diary day, «−» and «+» online only. */
export function PastDaySupplementsSheet({
  open,
  onClose,
  day,
  supplements,
  doses,
  progress,
  online,
  onAdd,
  onRemove,
}: Props) {
  const { t, locale } = useT();
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('supplements.day_on', { date })}
    >
      <div className="supp-day">
        <p className="supp-day__sum">
          {t('supplements.doses', {
            done: progress.done,
            count: progress.planned,
          })}
        </p>
        <ul className="supp-day__list">
          {supplements.map((s) => (
            <Row
              key={s.id}
              supplement={s}
              doses={doses
                .filter((d) => d.supplementId === s.id && !d.deleted)
                .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt))}
              online={online}
              onAdd={() => onAdd(s)}
              onRemove={onRemove}
            />
          ))}
        </ul>
        <p className="supp-day__note">
          {t(online ? 'supplements.past_note' : 'supplements.past_offline')}
        </p>
      </div>
    </Sheet>
  );
}

function Row({
  supplement: s,
  doses,
  online,
  onAdd,
  onRemove,
}: {
  supplement: Supplement;
  /** Its live doses that day, oldest first. */
  doses: Dose[];
  online: boolean;
  onAdd: () => void;
  onRemove: (dose: Dose) => void;
}) {
  const { t, locale } = useT();
  const doseText = useDoseText();
  const last = doses.at(-1);
  const done = doses.length;
  const planned = s.timesPerDay;
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  const sub = [
    // The dose as taken that day; the current one only while there is no mark.
    doseText(last ?? s),
    planned === null
      ? !done && t('supplements.as_needed')
      : planned > 1 && t('supplements.of', { done, planned }),
    doses.map((d) => time.format(new Date(d.takenAt))).join(', '),
  ]
    .filter(Boolean)
    .join(SEP);
  const canRemove = online && last !== undefined;
  return (
    <li className="supp-day__row">
      <DoseMark done={done} planned={planned} />
      <span className="supp-day__main">
        <span className="supp-day__name">{s.name}</span>
        {sub && <span className="supp-day__sub">{sub}</span>}
      </span>
      {/* aria-disabled, not disabled: they stay focusable and the note below says why. */}
      <button
        type="button"
        className="supp-day__step"
        aria-label={t('supplements.remove', { name: s.name })}
        aria-disabled={!canRemove || undefined}
        onClick={() => canRemove && onRemove(last)}
      >
        <Minus aria-hidden="true" />
      </button>
      <button
        type="button"
        className="supp-day__step"
        aria-label={t('supplements.add', { name: s.name })}
        aria-disabled={!online || undefined}
        onClick={() => online && onAdd()}
      >
        <Plus aria-hidden="true" />
      </button>
    </li>
  );
}
