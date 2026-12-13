import { Check } from 'lucide-react';
import type { BurnedChartStyle, DayTotals, EnergyDay } from '@oct/shared';
import { useT } from '../../i18n';
import '../../ui/List/List.css';
import '../../ui/ActivitySheet/ActivitySheet.css';
import { Sheet } from '../../ui/Sheet/Sheet';
import { trend } from './chartScale';
import './BurnedStyleSheet.css';

/** Views the picker offers (design OCT-164). */
export const BURNED_STYLES = ['inBar', 'mirror', 'bands', 'lines'] as const;
type Style = (typeof BURNED_STYLES)[number];

/** The stored view, or the default for none and for one this build cannot draw. */
export const burnedStyleOf = (s: BurnedChartStyle | null | undefined): Style =>
  BURNED_STYLES.find((x) => x === s) ?? 'inBar';

type PreviewProps = {
  days: readonly DayTotals[];
  burned: readonly EnergyDay[];
  today: string;
  norm: number | null;
};

const pct = (x: number) => `${Math.min(1, x) * 100}%`;

/** A thumbnail of the period in one view: plain bars, no labels. */
function Preview({
  days,
  burned,
  today,
  norm,
  style,
}: PreviewProps & { style: Style }) {
  const past = days.filter((d) => d.date <= today);
  const burnedOf = new Map(burned.map((d) => [d.date, d.activeKcal]));
  const eaten = Math.max(1, norm ?? 0, ...past.map((d) => d.kcal));
  const spent = Math.max(1, ...burned.map((d) => d.activeKcal));
  if (style === 'lines') {
    const at = (d: DayTotals, v: number | undefined, max: number) =>
      d.date > today || v === undefined ? null : Math.min(1, v / max);
    return (
      <span className="bstyle__th bstyle__th--lines" aria-hidden="true">
        <svg viewBox={`0 0 ${days.length} 100`} preserveAspectRatio="none">
          <path
            d={trend(
              days.map((d) => at(d, d.meals ? d.kcal : undefined, eaten)),
              55,
              50,
            )}
          />
          <path
            className="bstyle__burned"
            d={trend(
              days.map((d) => at(d, burnedOf.get(d.date), spent)),
              100,
              35,
            )}
          />
        </svg>
      </span>
    );
  }
  return (
    <span className={`bstyle__th bstyle__th--${style}`} aria-hidden="true">
      {days.map((d) => {
        const b = d.date > today ? undefined : burnedOf.get(d.date);
        if (d.date > today) return <i key={d.date} />;
        if (style === 'mirror' || style === 'bands')
          return (
            <i key={d.date}>
              <b style={{ height: pct(d.kcal / eaten) }} />
              <s style={{ height: pct((b ?? 0) / spent) }} />
            </i>
          );
        const top = Math.max(eaten, spent);
        return (
          <i key={d.date}>
            <b style={{ height: pct(d.kcal / top) }}>
              <s style={{ height: pct(d.kcal ? (b ?? 0) / d.kcal : 0) }} />
            </b>
          </i>
        );
      })}
    </span>
  );
}

type Props = PreviewProps & {
  open: boolean;
  value: Style;
  /** A pick applies at once: the screen saves it and closes the sheet. */
  onSelect: (value: Style) => void;
  onClose: () => void;
};

/** «Chart style» (design OCT-164 #style): one view of the burned share per account. */
export function BurnedStyleSheet({
  open,
  value,
  onSelect,
  onClose,
  ...data
}: Props) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('chart.style.title')}>
      <ul
        className="list__rows"
        role="radiogroup"
        aria-label={t('chart.style.title')}
      >
        {BURNED_STYLES.map((style) => (
          <li key={style} className="list__item" role="none">
            <button
              type="button"
              role="radio"
              aria-checked={style === value}
              className="list-row list-row--interactive"
              onClick={() => onSelect(style)}
            >
              <Preview {...data} style={style} />
              <span className="list-row__label">
                <b>{t(`chart.style.${style}.name`)}</b>
                <span className="list-row__description">
                  {t(`chart.style.${style}.desc`)}
                </span>
              </span>
              <span className="activity-sheet__check" aria-hidden="true">
                {style === value && <Check />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
