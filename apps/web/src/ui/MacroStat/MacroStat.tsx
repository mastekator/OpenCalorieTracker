import { ChevronRight, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import './MacroStat.css';

export type Macro = 'protein' | 'fat' | 'carbs';

type Props = {
  macro: Macro;
  /** Grams eaten, unrounded. */
  value: number;
  /** Grams per day; null without a norm: grams only, no bar. */
  norm: number | null;
  /** `norm − value` from the caller; shown under the bar in the column variant. */
  remaining?: number | null;
  /** Column: Today / Diary card. Row: Week averages. */
  variant?: 'column' | 'row';
  /** Column only: the whole stat is a button that opens where the macro came from (OCT-1572). */
  onClick?: () => void;
};

/** «19 g left» or «36 g over», decided on the shown (rounded) number. */
export function MacroRest({ remaining }: { remaining: number }) {
  const { t, num } = useT();
  const left = Math.round(remaining);
  return left < 0 ? (
    <span className="macro__rest macro__rest--over">
      <CircleAlert aria-hidden="true" />
      {t('today.macro.over', { n: num(-left) })}
    </span>
  ) : (
    <span className="macro__rest">
      {t('today.macro.left', { n: num(left) })}
    </span>
  );
}

/** One macro: name, grams (of the norm), bar and what is left or over. */
export function MacroStat({
  macro,
  value,
  norm,
  remaining = null,
  variant = 'column',
  onClick,
}: Props) {
  const { t, num } = useT();
  const name = t(`macro.${macro}`);
  const label = (
    <span className="macro__name">
      <i className={`macro__dot macro__dot--${macro}`} aria-hidden="true" />
      {name}
    </span>
  );
  const bar = norm !== null && (
    <ProgressBar
      value={value}
      max={norm}
      tone={macro}
      label={name}
      valueText={t('macro.value_text', { value: num(value), norm: num(norm) })}
    />
  );
  if (variant === 'row')
    return (
      <div className="macro macro--row">
        {label}
        <span className="macro__value">
          {num(value)} {t('macro.g')}
          {norm !== null && (
            <small> {t('macro.row_of', { norm: num(norm) })}</small>
          )}
        </span>
        {bar}
      </div>
    );
  const amount = (
    <span className="macro__value">
      {num(value)}{' '}
      <small>
        {norm === null ? t('macro.g') : t('macro.of', { norm: num(norm) })}
      </small>
    </span>
  );
  const rest = norm !== null && remaining !== null && (
    <MacroRest remaining={remaining} />
  );
  if (!onClick)
    return (
      <div className="macro macro--column">
        {label}
        {amount}
        {bar}
        {rest}
      </div>
    );
  const left = Math.round(remaining ?? 0);
  // The chevron shares the bar's line, or the number's without a norm: the card does not grow.
  // Hidden: the button's name says it all.
  const go = (child: ReactNode) => (
    <span className="macro__go" aria-hidden="true">
      {child}
      <ChevronRight />
    </span>
  );
  return (
    <button
      type="button"
      className="macro macro--column"
      data-macro={macro}
      aria-haspopup="dialog"
      aria-label={
        norm === null
          ? t('sources.a11y', { macro: name, value: num(value) })
          : t(left < 0 ? 'sources.a11y_over' : 'sources.a11y_left', {
              macro: name,
              value: num(value),
              norm: num(norm),
              n: num(Math.abs(left)),
            })
      }
      onClick={onClick}
    >
      {label}
      {bar ? (
        <>
          {amount}
          {go(bar)}
          {rest}
        </>
      ) : (
        go(amount)
      )}
    </button>
  );
}
