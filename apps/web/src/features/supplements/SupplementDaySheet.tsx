import { useLayoutEffect, useRef } from 'react';
import { CircleAlert, CloudOff, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Dose, Supplement } from '@oct/shared';
import { useMealStatus } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDoseText } from './format';
import './SupplementDaySheet.css';
import { SEP } from '../../i18n/translate';

type Props = {
  open: boolean;
  onClose: () => void;
  supplement: Supplement;
  /** Today's doses of this supplement, any order; deleted ones are skipped. */
  doses: readonly Dose[];
  online: boolean;
  /** Offline only for a dose not sent yet (AC-5.3). */
  onDelete: (dose: Dose) => void;
  /** «+ Log another dose»: the same as a tap on the card row. */
  onMark: () => void;
  /** «Edit supplement» → the form (2.4); hidden without it. */
  onEdit?: () => void;
};

/** OCT-144 1.4, 1.6: one supplement's doses today, with delete and «Log another dose» (AC-4.5). */
export function SupplementDaySheet({
  open,
  onClose,
  supplement: s,
  doses,
  online,
  onDelete,
  onMark,
  onEdit,
}: Props) {
  const { t } = useT();
  const doseText = useDoseText();
  const live = doses
    .filter((d) => !d.deleted)
    .sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt));
  const planned = s.timesPerDay;
  const sub = [
    doseText(s),
    planned === null
      ? t('supplements.as_needed')
      : t('supplements.times_day', { count: planned }),
  ]
    .filter(Boolean)
    .join(SEP);

  // §7: after a delete, focus goes to the row now in its place, else to «Log another dose».
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const focusAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = focusAt.current;
    if (at === null) return;
    focusAt.current = null;
    // A row without a trash (sent, offline) takes the focus itself.
    const row = list.current?.children[at];
    (
      row?.querySelector<HTMLElement>('.supp-doses__delete') ??
      (row as HTMLElement | undefined) ??
      more.current
    )?.focus();
  }, [live.length]);

  return (
    <Sheet open={open} onClose={onClose} title={s.name}>
      <div className="supp-doses">
        {sub && <p className="supp-doses__sub">{sub}</p>}
        <p className="supp-doses__sum">
          <b>
            {planned === null
              ? t('supplements.taken_n', { n: live.length })
              : t('supplements.of', { done: live.length, planned })}
          </b>{' '}
          {t('supplements.today')}
        </p>
        <div className="supp-doses__group">
          {live.length > 0 && (
            <ul ref={list} className="supp-doses__list">
              {live.map((d, i) => (
                <DoseRow
                  key={d.clientId}
                  dose={d}
                  online={online}
                  onDelete={() => {
                    focusAt.current = i;
                    onDelete(d);
                  }}
                />
              ))}
            </ul>
          )}
          <button
            ref={more}
            type="button"
            className="supp-doses__more"
            onClick={onMark}
          >
            <Plus aria-hidden="true" />
            {t('supplements.mark_more')}
          </button>
        </div>
        {live.length > 0 && (
          <p className="supp-doses__note">
            {t(online ? 'supplements.day_note' : 'supplements.day_offline')}
          </p>
        )}
        {onEdit && (
          <Button variant="plain" onClick={onEdit}>
            <Pencil aria-hidden="true" />
            {t('supplements.edit')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function DoseRow({
  dose,
  online,
  onDelete,
}: {
  dose: Dose;
  online: boolean;
  onDelete: () => void;
}) {
  const { t, locale } = useT();
  const doseText = useDoseText()(dose);
  const status = useMealStatus(`dose:${dose.clientId}`);
  const pending = status === 'pending';
  // Not sent yet or refused there: the delete just drops it from the queue, so it works offline.
  const can = online || pending || status === 'error';
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
    new Date(dose.takenAt),
  );
  return (
    <li className="supp-doses__row" tabIndex={-1}>
      <span className="supp-doses__time">{time}</span>
      <span className="supp-doses__main">
        <span className="supp-doses__dose">{doseText}</span>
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
      {/* Offline a sent dose has no trash at all (1.6); the note below says why. */}
      {can && (
        <button
          type="button"
          className="supp-doses__delete"
          aria-label={t('supplements.delete_dose', { time })}
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
