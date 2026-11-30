import { useId, useRef, useState } from 'react';
import { Ban, Info } from 'lucide-react';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { Sheet } from '../Sheet/Sheet';
import { DayGrid } from './DayGrid';
import './CopyMealSheet.css';

type Props = {
  open: boolean;
  /** The day being copied; it is not offered as a target. */
  from: string;
  /** How many meals the day has and their kcal. */
  count: number;
  kcal: number;
  today: string;
  /** The chosen day; no day after today (OCT-611). */
  date: string;
  onDate: (date: string) => void;
  /** Kcal already on the chosen day; undefined while loading. */
  dayKcal: number | undefined;
  /** Copies every meal to `date`; the button stays locked until it settles. */
  onCopy: () => Promise<void>;
  onClose: () => void;
};

/** «Copy day» (OCT-592 5.2): one confirmation — what is copied, what's there and the result. */
export function CopyDaySheet({ open, onClose, ...rest }: Props) {
  const { t } = useT();
  return (
    <Sheet open={open} title={t('diary.copy_day')} onClose={onClose}>
      <Body {...rest} />
    </Sheet>
  );
}

// Inside the sheet: a closed sheet unmounts it, so the lock starts over on each open.
function Body({
  from,
  count,
  kcal,
  today,
  date,
  onDate,
  dayKcal,
  onCopy,
}: Omit<Props, 'open' | 'onClose'>) {
  const { t, num, locale } = useT();
  const [busy, setBusy] = useState(false);
  // A ref, not the state: a double tap lands before the re-render (one copy).
  const lock = useRef(false);
  const dayLabel = useId();
  const format = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      new Date(`${day}T00:00:00Z`),
    );
  const kcalText = (n: number) => t('meal.kcal', { n: num(n) });

  const copy = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await onCopy();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="copy-meal">
      <div className="copy-meal__what">
        <span className="copy-meal__meal">
          <span className="copy-meal__day-name">
            {format(from, { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
          <small>{t('diary.count', { count })}</small>
        </span>
        <b className="tabular-nums">{kcalText(kcal)}</b>
      </div>

      <p className="copy-meal__label" id={dayLabel}>
        {t('copy.which_day')}
      </p>
      <DayGrid
        today={today}
        date={date}
        onDate={onDate}
        skip={from}
        labelledBy={dayLabel}
      />

      {dayKcal !== undefined && (
        <p className="copy-meal__note copy-meal__note--merge">
          <Info aria-hidden="true" />
          <span>
            {dayKcal > 0
              ? t('copy.day_add', {
                  kcal: kcalText(dayKcal),
                  total: kcalText(dayKcal + kcal),
                })
              : t('copy.day_empty')}
          </span>
        </p>
      )}
      <p className="copy-meal__note">
        <Ban aria-hidden="true" />
        <span>{t('copy.day_skip')}</span>
      </p>

      {/* The «Other day» picker can land on the day itself: nothing to copy there. */}
      <Button
        loading={busy}
        disabled={date === from}
        onClick={() => void copy()}
      >
        {t('copy.day_btn', {
          count,
          date: format(date, { day: 'numeric', month: 'long' }),
        })}
      </Button>
    </div>
  );
}
