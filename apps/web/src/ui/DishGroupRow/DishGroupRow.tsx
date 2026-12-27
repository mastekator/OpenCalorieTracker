import { useId, useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Sparkle } from 'lucide-react';
import {
  confidenceLevel,
  type IllustrationId,
  type MayContain,
  type Nutrients,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { ConfidenceBadge } from '../ConfidenceBadge/ConfidenceBadge';
import { DishIllustration } from '../DishIllustration/DishIllustration';
import { MarkBadge } from '../DishRow/DishRow';
import { MayContainLine } from '../MayContainLine/MayContainLine';
import { useWeight } from '../weightUnits';
import '../DishRow/DishRow.css';
import './DishGroupRow.css';

type Props = {
  /** `grams` and the numbers are the sum of the parts; `confidence` — that of the least sure one. */
  dish: Nutrients & {
    name: string;
    grams: number;
    illustration: IllustrationId;
    confidence?: number;
  };
  /** How many parts, and how many of their questions wait for an answer. */
  parts: number;
  questions: number;
  /** What any of the parts may contain: seen without opening the dish (AC-B.6). */
  mayContain?: MayContain;
  /** After «Refine»: a part changed, or all are new; the parts say it themselves once open. */
  mark?: 'new' | 'changed';
  units: Units;
  open: boolean;
  onToggle: () => void;
  /** «2 questions»: opens the dish at the first of them. */
  onQuestions: () => void;
  /** The parts, one `<li>` each. */
  children: ReactNode;
};

/** A dish with its parts on the edit screen (OCT-1414): one row, the parts under it once open. */
export function DishGroupRow({
  dish,
  parts,
  questions,
  mayContain,
  mark,
  units,
  open,
  onToggle,
  onQuestions,
  children,
}: Props) {
  const { t, num } = useT();
  const w = useWeight(units);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const kcal = t('meal.kcal', { n: num(dish.kcal) });
  const count = t('edit.group.parts', { count: parts });
  const asks = t('edit.group.asks', { count: questions });
  // «Exact» is said of a part only.
  const level =
    dish.confidence === undefined ? null : confidenceLevel(dish.confidence);
  const marked = !open && mark;
  return (
    <>
      <div
        className={`dish-group${open ? ' dish-group--open' : ''}${marked ? ' dish-row--marked' : ''}`}
      >
        <div
          className={`dish-group__top${mayContain ? ' dish-group__top--may' : ''}`}
        >
          <span className="dish-row__illo">
            <DishIllustration id={dish.illustration} />
          </span>
          <div className="dish-row__head">
            <button
              ref={toggle}
              type="button"
              className="dish-group__toggle"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              // The whole row in one phrase; what it repeats on screen is hidden below.
              aria-label={[
                dish.name,
                w.text(dish.grams),
                kcal,
                count,
                ...(questions ? [asks] : []),
              ].join(', ')}
              onClick={onToggle}
            >
              <span className="dish-group__name">{dish.name}</span>
            </button>
            <span className="dish-row__kcal tabular-nums" aria-hidden="true">
              {kcal}
            </span>
          </div>
          {mayContain && <MayContainLine mark={mayContain} />}
          <div className="dish-group__facts">
            <div className="dish-row__meta">
              {marked && <MarkBadge kind={marked} />}
              <span className="tabular-nums" aria-hidden="true">
                {w.text(dish.grams)}
                {'\u00a0· '}
                {count}
              </span>
              {questions > 0 && (
                <button
                  type="button"
                  className="dish-group__asks"
                  aria-label={t('edit.group.asks_label', { n: questions })}
                  onClick={onQuestions}
                >
                  <Sparkle aria-hidden="true" />
                  {asks}
                </button>
              )}
              {(level === 'low' || level === 'medium') && (
                <ConfidenceBadge source="ai" confidence={dish.confidence} />
              )}
              {open && (
                <span className="tabular-nums">
                  {t('edit.macros', {
                    p: num(dish.proteinG),
                    f: num(dish.fatG),
                    c: num(dish.carbsG),
                  })}
                </span>
              )}
            </div>
            <ChevronDown aria-hidden="true" className="dish-group__chevron" />
          </div>
        </div>
      </div>
      {open && (
        <>
          <ul className="dish-group__parts" id={id} aria-label={count}>
            {children}
          </ul>
          <div className="dish-group__fold">
            <Button
              variant="plain"
              small
              onClick={() => {
                // This button goes away: focus and scroll return to the dish.
                toggle.current?.focus();
                onToggle();
              }}
            >
              <ChevronUp aria-hidden="true" />
              {t('edit.group.collapse')}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
