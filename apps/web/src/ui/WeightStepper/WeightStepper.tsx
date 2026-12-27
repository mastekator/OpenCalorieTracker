import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CircleAlert, Minus, Plus } from 'lucide-react';
import {
  DISH_GRAMS,
  dishWeightRange,
  round1,
  type DishUnit,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { useWeight } from '../weightUnits';
import { usePressRepeat } from '../usePressRepeat';
import './WeightStepper.css';

type Props = {
  /** Current weight in grams; null while the field holds an invalid value. */
  grams: number | null;
  units: Units;
  /** The dish's unit: `grams` are millilitres for 'ml', shown as ml or fl oz (ADR-0038). */
  unit?: DishUnit;
  /** Accessible name of the field, e.g. «Weight of Buckwheat». */
  label: string;
  /** A dish with parts: the grams they can add up to, in place of 1–5000 (ADR-0084 §5). */
  limits?: { min: number; max: number };
  /** Grams on every valid change, null when the field becomes empty or out of range (AC-3.4). */
  onChange: (grams: number | null) => void;
};

/** − [weight] +: g, ml, oz or fl oz, ±10 / ±0.5, long press repeats, typing recalculates live. */
export function WeightStepper({
  grams,
  units,
  unit = 'g',
  label,
  limits,
  onChange,
}: Props) {
  const { t, locale } = useT();
  const errorId = useId();
  const w = useWeight(units, unit);
  const usual = dishWeightRange(units, unit);
  const range = limits
    ? {
        ...usual,
        min: Math.max(usual.min, w.show(limits.min)),
        max: w.show(limits.max),
      }
    : usual;
  const us = units === 'us';
  const show = (value: number) =>
    us
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
          value,
        )
      : String(value);
  // A small part of a split dish is under 1 g (ADR-0073): «0.4», not «0».
  const toText = (g: number) =>
    us
      ? show(w.show(g))
      : g < 1
        ? new Intl.NumberFormat(locale).format(g)
        : show(Math.round(g));
  const [text, setText] = useState(() => (grams === null ? '' : toText(grams)));

  /** Value in the user's units, rounded to the input step, or null if not a number. */
  const parse = (s: string) => {
    const n = Number(s.trim().replace(',', '.'));
    if (s.trim() === '' || !Number.isFinite(n)) return null;
    return us ? round1(n) : Math.round(n);
  };
  const inRange = (v: number | null): v is number =>
    v !== null && v >= range.min && v <= range.max;
  // 176.4 oz is 5000.9 g: cap so the stored weight stays within 1–5000 g (ml alike).
  const toGrams = (v: number) =>
    us
      ? Math.max(
          limits?.min ?? 0,
          Math.min(w.toG(v), limits?.max ?? DISH_GRAMS.max),
        )
      : v;

  // Opened empty (a recipe's found product, OCT-1025) or below the minimum (a part of a split
  // dish): no error before the first entry.
  const typed = useRef(grams !== null && grams >= DISH_GRAMS.min);

  // Last value sent up: a different `grams` prop is an outside change (undo, history) to show.
  const sent = useRef(grams);
  useEffect(() => {
    if (grams !== sent.current && grams !== null) {
      sent.current = grams;
      typed.current = grams >= DISH_GRAMS.min;
      setText(toText(grams));
    }
  });

  function commit(next: string) {
    typed.current = true;
    setText(next);
    const v = parse(next);
    const g = inRange(v) ? toGrams(v) : null;
    sent.current = g;
    onChange(g);
  }

  const textRef = useRef(text);
  textRef.current = text;
  function step(dir: 1 | -1) {
    const v = parse(textRef.current) ?? range.min;
    const next = Math.min(
      range.max,
      Math.max(
        range.min,
        us ? round1(v + dir * range.step) : v + dir * range.step,
      ),
    );
    // At the edge the button disables and may never get pointerup: end the repeat here.
    if (next === v) return repeat.stop();
    const nextText = show(next);
    textRef.current = nextText;
    commit(nextText);
  }

  const repeat = usePressRepeat(step);

  const v = parse(text);
  const valid = inRange(v) || !typed.current;
  const stepText = `${show(range.step)} ${w.u}`;
  const button = (dir: 1 | -1) => {
    const atEdge = inRange(v) && (dir < 0 ? v <= range.min : v >= range.max);
    return (
      <button
        type="button"
        className="stepper__button"
        aria-label={t(dir < 0 ? 'edit.weight.less' : 'edit.weight.more', {
          step: stepText,
        })}
        disabled={atEdge}
        {...repeat.bind(dir)}
      >
        {dir < 0 ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}
      </button>
    );
  };

  function onKeyDown(e: KeyboardEvent) {
    const dir = { ArrowUp: 1, ArrowDown: -1 }[e.key] as 1 | -1 | undefined;
    if (!dir) return;
    e.preventDefault();
    step(dir);
  }

  return (
    <div className={`stepper${valid ? '' : ' stepper--error'}`}>
      <div className="stepper__row">
        {button(-1)}
        <label className="stepper__box">
          <input
            className="stepper__input tabular-nums"
            inputMode={us ? 'decimal' : 'numeric'}
            aria-label={label}
            aria-invalid={!valid}
            aria-describedby={valid ? undefined : errorId}
            value={text}
            onChange={(e) => commit(e.target.value)}
            onFocus={(e) => e.target.select()}
            onKeyDown={onKeyDown}
          />
          <span className="stepper__unit" aria-hidden="true">
            {w.u}
          </span>
        </label>
        {button(1)}
      </div>
      {!valid && (
        <p id={errorId} className="stepper__error">
          <CircleAlert aria-hidden="true" />
          {limits
            ? t('edit.weight.err_range', {
                min: show(range.min),
                max: `${show(range.max)}\u00a0${w.u}`,
              })
            : t(
                w.ml
                  ? us
                    ? 'edit.weight.err_fl_oz'
                    : 'edit.weight.err_ml'
                  : us
                    ? 'edit.weight.err_oz'
                    : 'edit.weight.err_g',
              )}
        </p>
      )}
    </div>
  );
}
