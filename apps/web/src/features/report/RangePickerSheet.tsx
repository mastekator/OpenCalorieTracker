import { useEffect, useRef, useState } from 'react';
import {
  addDays,
  daysBetween,
  monthOf,
  REPORT_MAX_DAYS,
  REPORT_MIN_DAYS,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { Sheet } from '../../ui/Sheet/Sheet';
import { byMonth, capital, columnOf, dateFormat, datesOf, utc } from './format';
import './PeriodCalendar.css';
import './RangePickerSheet.css';

type Props = {
  open: boolean;
  /** The period shown now: the picker starts from it. */
  from: string;
  to: string;
  today: string;
  onClose: () => void;
  onDone: (from: string, to: string) => void;
};

/** How far back the month list goes before the shown period: half a year. */
const BACK_DAYS = 183;

/** «Custom period» (OCT-153 1.3): first tap is the start, second the end; 3–92 days, none after today. */
export function RangePickerSheet({ open, onClose, ...props }: Props) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('report.custom.title')}>
      {/* The sheet mounts its content on open: the picker starts from the shown period each time. */}
      <Picker {...props} />
    </Sheet>
  );
}

function Picker({ from, to, today, onDone }: Omit<Props, 'open' | 'onClose'>) {
  const { t, locale } = useT();
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState<string | null>(to);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    grid.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'center' });
  }, []);

  const first = monthOf(
    from < addDays(today, -BACK_DAYS) ? from : addDays(today, -BACK_DAYS),
  ).from;
  const months = byMonth(datesOf(first, monthOf(today).to));
  const length = end && daysBetween(start, end) + 1;
  const valid =
    !!length && length >= REPORT_MIN_DAYS && length <= REPORT_MAX_DAYS;
  const full = dateFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const long = dateFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const monthName = dateFormat(locale, { month: 'long', year: 'numeric' });
  const heads = datesOf('2026-11-16', '2026-11-22').map((d) =>
    capital(dateFormat(locale, { weekday: 'short' }).format(utc(d))),
  );

  const pick = (d: string) => {
    if (end !== null || d < start) {
      setStart(d);
      setEnd(null);
    } else setEnd(d);
  };

  return (
    <div className="range">
      <dl className="range__fields">
        <div className={end === null ? '' : 'range__field--on'}>
          <dt>{t('report.custom.from')}</dt>
          <dd>{full.format(utc(start))}</dd>
        </div>
        <div className={end === null ? 'range__field--on' : ''}>
          <dt>{t('report.custom.to')}</dt>
          <dd>{end ? full.format(utc(end)) : '—'}</dd>
        </div>
      </dl>
      <div
        ref={grid}
        className="pcal__grid range__grid"
        role="group"
        aria-label={t('report.custom.pick')}
      >
        {heads.map((h) => (
          <span key={h} className="pcal__weekday" aria-hidden="true">
            {h}
          </span>
        ))}
        {months.map((dates) => [
          <span key={dates[0]} className="pcal__month">
            {capital(monthName.format(utc(dates[0]!)))}
          </span>,
          columnOf(dates[0]!) > 0 && (
            <span
              key={`${dates[0]}-lead`}
              style={{ gridColumn: `span ${columnOf(dates[0]!)}` }}
            />
          ),
          ...dates.map((d) => {
            const band = !!end && end > start;
            const edge =
              d === start
                ? ` range--edge${band ? ' range--start' : ''}`
                : d === end
                  ? ' range--edge range--end'
                  : '';
            const inside = end && d > start && d < end ? ' range--in' : '';
            return (
              <button
                key={d}
                type="button"
                className={`pcal__day range__day${edge}${inside}`}
                aria-label={long.format(utc(d))}
                aria-pressed={!!edge}
                disabled={d > today}
                onClick={() => pick(d)}
              >
                {Number(d.slice(8))}
              </button>
            );
          }),
        ])}
      </div>
      <p className="range__hint">
        {length ? `${t('report.days', { count: length })} · ` : ''}
        {t('report.custom.hint')}
      </p>
      <Button
        variant="primary"
        disabled={!valid}
        onClick={() => end && onDone(start, end)}
      >
        {t('report.done')}
      </Button>
    </div>
  );
}
