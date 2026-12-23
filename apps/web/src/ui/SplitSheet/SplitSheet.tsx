import { useId, useState, type KeyboardEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  splitItems,
  SPLIT_PARTS_MAX as MAX_PARTS,
  type MealItemInput,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { Sheet } from '../Sheet/Sheet';
import { usePressRepeat } from '../usePressRepeat';
import { useWeight } from '../weightUnits';
import '../WeightStepper/WeightStepper.css';
import './SplitSheet.css';

const MIN_PARTS = 2;

type Props = {
  /** What is split, e.g. «Dinner» or the dish's name. */
  subject: string;
  /** The dishes as they are on the screen, unsaved edits included. */
  items: MealItemInput[];
  units: Units;
  /** «Keep my share»: how many parts, and how many of them are mine. */
  onKeep: (parts: number, mine: number) => void;
  onClose: () => void;
};

/** Sheet «Split» (OCT-1221): two counters and what each side gets. The screen mounts it while open. */
export function SplitSheet({ subject, items, units, onKeep, onClose }: Props) {
  const { t, num, locale } = useT();
  const w = useWeight(units);
  const reasonId = useId();
  const [parts, setParts] = useState(MIN_PARTS);
  const [mine, setMine] = useState(1);

  // One part of every dish is the smallest share there is: the first count that fails is the limit.
  let max = MAX_PARTS;
  let small: MealItemInput | undefined;
  for (let n = MIN_PARTS; n <= MAX_PARTS && !small; n++) {
    small = items.find((i) => !splitItems([i], n, 1));
    if (small) max = n - 1;
  }
  const split = splitItems(items, parts, mine);

  const changeParts = (n: number) => {
    setParts(n);
    setMine((m) => Math.min(m, n - 1));
  };

  const kcalOf = (list: MealItemInput[]) =>
    list.reduce((s, i) => s + i.kcal, 0);
  /** «325 g · 200 ml»; a dish with only kcal has no weight. */
  const weightOf = (list: MealItemInput[]) =>
    (['g', 'ml'] as const).flatMap((unit) => {
      const dishes = list.flatMap((i) =>
        i.source !== 'quick' && (i.unit ?? 'g') === unit ? [i.grams] : [],
      );
      return dishes.length
        ? [w.as(unit).text(dishes.reduce((s, g) => s + g, 0))]
        : [];
    });
  const whole = Math.round(kcalOf(items));
  const kept = split ? Math.round(kcalOf(split.mine)) : 0;
  const sides = split && [
    { key: 'mine', n: mine, kcal: kept, items: split.mine },
    // The rest of the rounded whole, so the two numbers add up on screen.
    { key: 'rest', n: parts - mine, kcal: whole - kept, items: split.given },
  ];

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('split.title')}
      footer={
        <Button disabled={!split} onClick={() => onKeep(parts, mine)}>
          {t('split.keep')}
        </Button>
      }
    >
      <div className="split">
        <p className="split__subject">
          {subject} · {num(whole)}
          {'\u00a0'}
          {t('today.kcal')}
        </p>
        <div className="split__parts">
          <Plate parts={parts} mine={mine} />
          <div className="split__counters">
            <Counter
              label={t('split.total')}
              value={parts}
              min={MIN_PARTS}
              max={max}
              describedBy={small && reasonId}
              onChange={changeParts}
            />
            <Counter
              label={t('split.mine')}
              value={mine}
              min={1}
              max={split ? parts - 1 : 1}
              onChange={setMine}
            />
          </div>
        </div>
        {small && (
          <p id={reasonId} className="split__note">
            {t(max < MIN_PARTS ? 'split.too_small' : 'split.limit', {
              count: max,
              min:
                small.source === 'quick'
                  ? `1\u00a0${t('today.kcal')}`
                  : `${new Intl.NumberFormat(locale).format(0.1)}\u00a0${t(`unit.${small.unit ?? 'g'}`)}`,
              dish: small.name || t('quick.untitled'),
            })}
          </p>
        )}
        {sides && (
          <div className="split__sides tabular-nums" aria-live="polite">
            {sides.map((s) => (
              <div key={s.key} className="split__side">
                <p className="split__who">
                  <i className={`split__key split__key--${s.key}`} />
                  {t(s.key === 'mine' ? 'split.me' : 'split.rest')}
                </p>
                <p className="split__kcal">
                  {num(s.kcal)}
                  {'\u00a0'}
                  {t('today.kcal')}
                </p>
                <p className="split__note">
                  {[
                    ...weightOf(s.items),
                    t('split.of', { n: s.n, total: parts }),
                  ].join(' · ')}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Counter({
  label,
  value,
  min,
  max,
  describedBy,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  describedBy?: string;
  onChange: (value: number) => void;
}) {
  const { t } = useT();
  const to = (v: number) => {
    const next = Math.max(min, Math.min(max, v));
    // At the edge the button disables and may never get pointerup: end the repeat here.
    if (next === value || max < min) return repeat.stop();
    onChange(next);
  };
  const repeat = usePressRepeat((dir) => to(value + dir));
  const onKeyDown = (e: KeyboardEvent) => {
    const next = {
      ArrowUp: value + 1,
      ArrowRight: value + 1,
      ArrowDown: value - 1,
      ArrowLeft: value - 1,
      Home: min,
      End: max,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    to(next);
  };
  return (
    <div className="split__counter">
      <span aria-hidden="true">{label}</span>
      <div className="stepper__row">
        <button
          type="button"
          className="stepper__button"
          aria-label={t('split.fewer', { what: label })}
          disabled={value <= min}
          {...repeat.bind(-1)}
        >
          <Minus aria-hidden="true" />
        </button>
        <span
          className="split__value tabular-nums"
          role="spinbutton"
          tabIndex={0}
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={Math.max(min, max)}
          aria-describedby={describedBy}
          onKeyDown={onKeyDown}
        >
          {value}
        </span>
        <button
          type="button"
          className="stepper__button"
          aria-label={t('split.more', { what: label })}
          disabled={value >= max}
          {...repeat.bind(1)}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The parts as slices; my ones are filled. The counters and the numbers say the same in words. */
function Plate({ parts, mine }: { parts: number; mine: number }) {
  const at = (i: number) => {
    const a = (i / parts) * 2 * Math.PI - Math.PI / 2;
    return `${60 + 50 * Math.cos(a)} ${60 + 50 * Math.sin(a)}`;
  };
  return (
    <svg className="split__plate" viewBox="0 0 120 120" aria-hidden="true">
      {Array.from({ length: parts }, (_, i) => (
        <path
          key={i}
          className={i < mine ? 'split__slice--mine' : 'split__slice'}
          d={`M60 60 ${at(i)}A50 50 0 0 1 ${at(i + 1)}z`}
        />
      ))}
      <circle className="split__rim" cx="60" cy="60" r="57" />
    </svg>
  );
}
