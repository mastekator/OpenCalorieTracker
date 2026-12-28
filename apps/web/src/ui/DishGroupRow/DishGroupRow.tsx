import { useId, useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Pencil, Sparkle, Trash2 } from 'lucide-react';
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
import {
  DishIllustration,
  illustrationLabel,
} from '../DishIllustration/DishIllustration';
import { MarkBadge } from '../DishRow/DishRow';
import { MayContainLine } from '../MayContainLine/MayContainLine';
import { useSwipeDelete } from '../useSwipeDelete';
import { WeightStepper } from '../WeightStepper/WeightStepper';
import { useWeight } from '../weightUnits';
import '../DishRow/DishRow.css';
import { breakBeforeUnit } from '../DishRow/kcalText';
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
  /** The dish has its own question without an answer: «2 more questions». */
  more?: boolean;
  /** Under the row, folded or open: the question about the whole dish, then «Same as last time». */
  question?: ReactNode;
  hint?: ReactNode;
  /** What any of the parts may contain: seen without opening the dish (AC-B.6). */
  mayContain?: MayContain;
  /** After «Refine»: a part changed, or all are new; the parts say it themselves once open. */
  mark?: 'new' | 'changed';
  /** After «Refine»: the dish itself changed, said open too; `was`: its old name. */
  change?: { was?: string };
  units: Units;
  /** The weight field of the open dish: null while invalid; `limits` — what the parts allow. */
  weight: { grams: number | null; limits: { min: number; max: number } };
  onGramsChange: (grams: number | null) => void;
  /** Opens the «Dish» sheet. */
  onEdit: () => void;
  /** Deletes the dish with its parts: a swipe on the phone, a trash button on the open dish on the desktop. */
  onDelete: () => void;
  /** Tap on the illustration of the open dish: the «Dish picture» sheet. */
  onIllustration: () => void;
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
  more,
  question,
  hint,
  mayContain,
  mark,
  change,
  units,
  weight,
  onGramsChange,
  onEdit,
  onDelete,
  onIllustration,
  open,
  onToggle,
  onQuestions,
  children,
}: Props) {
  const { t, num, locale } = useT();
  const w = useWeight(units);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const kcal = t('meal.kcal', { n: num(dish.kcal) });
  const count = t('edit.group.parts', { count: parts });
  const asks = t(more ? 'edit.group.asks_more' : 'edit.group.asks', {
    count: questions,
  });
  // «Exact» is said of a part only.
  const level =
    dish.confidence === undefined ? null : confidenceLevel(dish.confidence);
  const marked = change ? 'changed' : !open && mark;
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDelete);
  return (
    <>
      <div
        className={`dish-row-swipe dish-group-swipe${open ? ' dish-group-swipe--open' : ''}${dragging ? ' dish-row-swipe--dragging' : ''}${offset ? ' dish-row-swipe--shifted' : ''}`}
        {...bind}
      >
        <div
          className={`dish-row dish-group${open ? ' dish-group--open' : ''}${marked ? ' dish-row--marked' : ''}`}
        >
          <div
            className={`dish-group__top${mayContain ? ' dish-group__top--may' : ''}`}
          >
            {open ? (
              <button
                type="button"
                className="dish-row__illo dish-row__illo--button"
                aria-label={t('edit.illo.change', {
                  name: illustrationLabel(dish.illustration, locale),
                })}
                onClick={onIllustration}
              >
                <DishIllustration id={dish.illustration} />
                <span className="dish-row__illo-dot" aria-hidden="true">
                  <Pencil />
                </span>
              </button>
            ) : (
              <span className="dish-row__illo">
                <DishIllustration id={dish.illustration} />
              </span>
            )}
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
                {breakBeforeUnit(kcal)}
              </span>
            </div>
            {mayContain && <MayContainLine mark={mayContain} />}
            <div className="dish-group__facts">
              <div className="dish-row__meta">
                {marked && <MarkBadge kind={marked} />}
                <span className="tabular-nums" aria-hidden="true">
                  {/* Open: the weight has its own field below. */}
                  {!open && `${w.text(dish.grams)}\u00a0· `}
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
            {change?.was !== undefined && change.was !== dish.name && (
              <p className="dish-row__was dish-row__was--name">
                {t('edit.refine.mark.was', { what: change.was })}
              </p>
            )}
          </div>
          {open && (
            <div className="dish-group__weight">
              <span className="dish-group__label" aria-hidden="true">
                {t('edit.group.weight')}
              </span>
              <div className="dish-row__weight">
                <div className="dish-row__weight-main">
                  <WeightStepper
                    grams={weight.grams}
                    units={units}
                    limits={weight.limits}
                    label={t('edit.group.weight_label', { dish: dish.name })}
                    onChange={onGramsChange}
                  />
                </div>
                <button
                  type="button"
                  className="dish-row__edit"
                  aria-label={t('edit.edit', { dish: dish.name })}
                  onClick={onEdit}
                >
                  <Pencil aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
        {/* Always in the DOM on the phone: the screen reader's «Delete» reaches it without a swipe. */}
        <button
          ref={remove}
          type="button"
          className="dish-row__delete"
          aria-label={t('edit.delete_dish', { dish: dish.name })}
          onClick={confirm}
        >
          <Trash2 aria-hidden="true" />
          <span className="dish-row__delete-text">{t('edit.delete')}</span>
        </button>
      </div>
      {question && <div className="dish-row__extra">{question}</div>}
      {hint}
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
