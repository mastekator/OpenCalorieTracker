import { Fragment, useId, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronRight, Minus } from 'lucide-react';
import type { ReportDay } from '@oct/shared';
import { useT } from '../../i18n';
import {
  byMonth,
  capital,
  columnOf,
  dateFormat,
  datesOf,
  utc,
  type CellState,
} from './format';
import './PeriodCalendar.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** `ReportData.days`: every day of the period up to its `to`. */
  days: readonly ReportDay[];
  /** The week's or month's last day: days after `to` are drawn as future ones (1.5). */
  end: string;
  /** The current norm, kcal; null: none set, two states only (E-2.1). */
  norm: number | null;
  onOpenDay: (date: string) => void;
};

export const GLYPH = {
  in: Check,
  above: ArrowUp,
  below: ArrowDown,
  none: Minus,
} as const;

/** The weekday row; the one-letter form shows when the short one does not fit (CSS). */
export function WeekdayHeads({ locale }: { locale: string }) {
  const name = (weekday: 'short' | 'narrow') => dateFormat(locale, { weekday });
  // 2026-11-16 is a Monday.
  return datesOf('2026-11-16', '2026-11-22').map((d) => (
    <span key={d} className="pcal__weekday" aria-hidden="true">
      <span className="pcal__wd-short">
        {capital(name('short').format(utc(d)))}
      </span>
      <span className="pcal__wd-narrow">
        {capital(name('narrow').format(utc(d)))}
      </span>
    </span>
  ));
}

/** A day square with its glyph; also the legend and series markers. */
export function DayMark({ state }: { state: CellState }) {
  const Glyph = GLYPH[state as keyof typeof GLYPH];
  return (
    <i className={`pcal__mark pcal--${state}`} aria-hidden="true">
      {Glyph && <Glyph />}
    </i>
  );
}

const stateOf = (day: ReportDay | undefined): CellState =>
  !day ? 'future' : day.state === 'has' ? 'plain' : day.state;

/**
 * The period calendar (OCT-153 §2.2, AC-2.10): Monday-first grid, a block per month when the
 * period spans several. The first tap on a day shows its tip (2.5), the second opens the day.
 */
export function PeriodCalendar({ days, end, norm, onOpenDay }: Props) {
  const { t, locale } = useT();
  const tipId = useId();
  const [tip, setTip] = useState<string | null>(null);
  const first = days[0]?.date;
  if (!first) return null;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const months = byMonth(datesOf(first, end));
  const kcal = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const short = dateFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const long = dateFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
  const monthName = dateFormat(locale, { month: 'long' });
  const states: Exclude<CellState, 'future'>[] =
    norm === null ? ['plain', 'none'] : ['in', 'above', 'below', 'none'];

  /** A day with drinks only has kcal, so it is not «no data» (ADR-0086 §2). */
  const nameOf = (day: ReportDay, state: CellState) =>
    t(
      `report.calendar.${state === 'none' && day.kcal > 0 ? 'no_food' : state}`,
    );
  const label = (day: ReportDay, state: CellState) => {
    const name = `${capital(long.format(utc(day.date)))}: ${nameOf(day, state)}`;
    return day.kcal > 0 || day.meals
      ? `${name}, ${t('report.day.kcal', { n: kcal.format(day.kcal) })}`
      : name;
  };
  const diff = (day: ReportDay, state: CellState) =>
    state === 'above' || state === 'below'
      ? t(`report.day.${state}`, {
          n: kcal.format(Math.abs(day.kcal - norm!)),
        })
      : state === 'in' || state === 'none'
        ? nameOf(day, state)
        : null;

  return (
    <div className="pcal">
      <div
        className="pcal__grid"
        role="group"
        aria-label={t('report.calendar.label')}
      >
        <WeekdayHeads locale={locale} />
        {months.map((dates) => (
          <Fragment key={dates[0]}>
            {months.length > 1 && (
              <span className="pcal__month">
                {capital(monthName.format(utc(dates[0]!)))}
              </span>
            )}
            {columnOf(dates[0]!) > 0 && (
              <span style={{ gridColumn: `span ${columnOf(dates[0]!)}` }} />
            )}
            {dates.map((date) => {
              const day = byDate.get(date);
              const state = stateOf(day);
              const n = Number(date.slice(8));
              if (!day)
                return (
                  <span key={date} className="pcal__day pcal--future">
                    {n}
                  </span>
                );
              const open = tip === date;
              const column = columnOf(date);
              return (
                <span key={date} className="pcal__cell">
                  <button
                    type="button"
                    className={`pcal__day pcal--${state}`}
                    aria-label={label(day, state)}
                    aria-describedby={open ? tipId : undefined}
                    onClick={() => (open ? onOpenDay(date) : setTip(date))}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') setTip(date);
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse')
                        setTip((t) => (t === date ? null : t));
                    }}
                  >
                    {n}
                    <DayGlyph state={state} />
                  </button>
                  {open && (
                    <span
                      id={tipId}
                      role="tooltip"
                      className={`pcal__tip${column === 0 ? ' pcal__tip--start' : column === 6 ? ' pcal__tip--end' : ''}`}
                    >
                      <b>
                        {capital(short.format(utc(date)))}
                        {(day.kcal > 0 || day.meals > 0) &&
                          `${SEP}${t('report.day.kcal', { n: kcal.format(day.kcal) })}`}
                      </b>
                      {diff(day, state) && <span>{diff(day, state)}</span>}
                      <span className="pcal__tip-open">
                        {t('report.day.open')}
                        <ChevronRight aria-hidden="true" />
                      </span>
                    </span>
                  )}
                </span>
              );
            })}
          </Fragment>
        ))}
      </div>
      <div className="pcal__legend" aria-hidden="true">
        {states.map((s) => (
          <span key={s}>
            <DayMark state={s} />
            {t(`report.legend.${s}`)}
          </span>
        ))}
      </div>
    </div>
  );
}

function DayGlyph({ state }: { state: CellState }) {
  const Glyph = GLYPH[state as keyof typeof GLYPH];
  return Glyph ? <Glyph className="pcal__glyph" aria-hidden="true" /> : null;
}
