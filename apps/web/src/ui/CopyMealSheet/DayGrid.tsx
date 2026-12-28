import { addDays } from '@oct/shared';
import { Calendar } from 'lucide-react';
import { useT } from '../../i18n';
import './CopyMealSheet.css';

type Props = {
  today: string;
  /** The chosen day; no day after today (OCT-611). */
  date: string;
  onDate: (date: string) => void;
  /** A day not offered as a tile, e.g. the day being copied; the next one takes its place. */
  skip?: string;
  /** Labels the group, e.g. the «Which day» caption's id. */
  labelledBy: string;
};

const TILES = 5; // today, yesterday and three days before; then «Other day»

/** The day tiles of «Copy to…» (OCT-592 4.2, 5.2): five recent days and «Other day». */
export function DayGrid({ today, date, onDate, skip, labelledBy }: Props) {
  const { t, locale } = useT();
  const format = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
      new Date(`${day}T00:00:00Z`),
    );
  const yesterday = addDays(today, -1);
  const days = Array.from({ length: TILES + 1 }, (_, i) => addDays(today, -i))
    .filter((day) => day !== skip)
    .slice(0, TILES);
  const other = !days.includes(date);
  // The picker can't grey out one day inside its range; only a skipped today fits max.
  const max = skip === today ? yesterday : today;

  return (
    <div className="copy-meal__days" role="group" aria-labelledby={labelledBy}>
      {days.map((day) => {
        const weekday = format(day, { weekday: 'long' });
        const number = format(day, { day: 'numeric' });
        const word =
          day === today
            ? t('day.today')
            : day === yesterday
              ? t('day.yesterday')
              : null;
        return (
          <button
            key={day}
            type="button"
            className="copy-meal__day"
            aria-label={`${word ? `${word} ` : ''}${weekday} ${number}`}
            aria-pressed={day === date}
            onClick={() => onDate(day)}
          >
            {word ? (
              <span className="copy-meal__day-name">{word}</span>
            ) : (
              // CSS shows one of the two: the full word where it fits.
              <span className="copy-meal__weekday">
                <span className="copy-meal__day-name">
                  {format(day, { weekday: 'short' })}
                </span>
                <span className="copy-meal__day-name">{weekday}</span>
              </span>
            )}
            <small>
              {word
                ? format(day, { weekday: 'short', day: 'numeric' })
                : number}
            </small>
          </button>
        );
      })}
      <label className="copy-meal__day picker-cover" data-pressed={other}>
        <Calendar aria-hidden="true" />
        <small>
          {other
            ? format(date, { day: 'numeric', month: 'short' })
            : t('copy.other_day')}
        </small>
        <input
          type="date"
          className="copy-meal__input"
          aria-label={t('copy.other_day')}
          value={date}
          max={max}
          onClick={(event) => {
            // Desktop browsers open the picker only from its icon.
            try {
              event.currentTarget.showPicker();
            } catch {
              // Not supported or not allowed: the field still takes typing.
            }
          }}
          onChange={(event) => {
            const value = event.target.value;
            if (!value) return;
            const day = value > max ? max : value;
            // The skipped day is never picked: the controlled field falls back to the choice.
            if (day !== skip) onDate(day);
          }}
        />
      </label>
    </div>
  );
}
