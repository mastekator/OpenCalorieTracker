import type { ReactNode } from 'react';
import {
  CircleAlert,
  CirclePlus,
  CookingPot,
  Droplet,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  type Amount,
  type DishSource,
  type DishUnit,
  type Edible,
  grossKind,
  type IllustrationId,
  type MayContain,
  type Nutrients,
  type Product,
  type Units,
} from '@oct/shared';
import { useAmountText } from '../AmountPicker/AmountPicker';
import { STEP, isLast, stepAmount } from '../AmountPicker/amount';
import { Badge } from '../Badge/Badge';
import { useT } from '../../i18n';
import { MayContainLine } from '../MayContainLine/MayContainLine';
import { ConfidenceBadge } from '../ConfidenceBadge/ConfidenceBadge';
import { SourceBadge } from '../SourceBadge/SourceBadge';
import {
  DishIllustration,
  illustrationLabel,
} from '../DishIllustration/DishIllustration';
import { usePressRepeat } from '../usePressRepeat';
import { useSwipeDelete } from '../useSwipeDelete';
import { WeightStepper } from '../WeightStepper/WeightStepper';
import { breakBeforeUnit } from './kcalText';
import './DishRow.css';

export type DishRowDish = Nutrients & {
  name: string;
  /** Null while the weight field is invalid; the numbers stay as last valid. */
  grams: number | null;
  /** 'ml': `grams` are millilitres (ADR-0038); none: grams. */
  unit?: DishUnit;
  source: DishSource | 'import';
  /** AI only; dropped by the screen after a weight or name edit (AC-2.9). */
  confidence?: number;
  /** `source: 'barcode'`: the numbers are the user's own product (E-8). */
  mine?: boolean;
  /** Another barcode was read on the package: «check», the sheet offers it (OCT-383 1.1). */
  check?: boolean;
  /** Shown left of the name and macros (OCT-33). */
  illustration?: IllustrationId;
  /** A serving from cooked leftovers: «from cooked» instead of «recipe» (ADR-0047 §4). */
  readyDishId?: number | null;
  /** «From cooked» is a switch under the row, so there is no badge for it. */
  readySwitch?: boolean;
};

type Props = {
  dish: DishRowDish;
  units: Units;
  onGramsChange: (grams: number | null) => void;
  /** Opens the «Dish» sheet: rename, weight, delete (OCT-16 4.4). */
  onEdit: () => void;
  /** Phone: swipe left reveals «Delete», a full swipe deletes; desktop: a trash button (OCT-16 4.5, §5). */
  onDelete?: () => void;
  /** Tap on the illustration: the «Dish picture» sheet (OCT-33 4.1); none: decorative only. */
  onIllustration?: () => void;
  /** After «Refine» / «Recognize again» / an answer (OCT-234 C, H): «new», or «changed, was …» with the old name, weight or kcal; `from`: «was in “…”», the dish it was a part of. */
  mark?:
    | { kind: 'new' }
    | {
        kind: 'changed';
        name: string;
        grams: number;
        kcal?: number;
        from?: string;
      };
  /** Under the row's weight: the AI's question (OCT-234 H). */
  children?: ReactNode;
  /** A package share instead of grams: «1 pack · 120 g», ± in its mode (OCT-380 1.1). */
  share?: { product: Product; amount: Amount; onChange: (a: Amount) => void };
  /** Gross weight → edible share (ADR-0039 §5); `chosen`: the user's share, `unlinked`: grams by hand, `whole`: all of it. */
  edible?: Edible & { chosen?: boolean; unlinked?: boolean; whole?: boolean };
  /** «Restore» after `unlinked`: the grams of the share again. */
  onRelink?: () => void;
  /** The «Drink ↔ Food» chip (OCT-147 4.5): `drink` saves it as a drink entry; none: no chip. */
  kind?: { drink: boolean; onToggle: () => void };
  /** Under the name: what of the user's restrictions the dish may contain (ADR-0049 §4). */
  mayContain?: MayContain;
};

/** «new» or «changed»: not by colour only, an icon and a word (AC-3.1). */
export function MarkBadge({ kind }: { kind: 'new' | 'changed' }) {
  const { t } = useT();
  return (
    <span className={`dish-row__mark dish-row__mark--${kind}`}>
      <Badge tone="ok">
        {kind === 'new' ? (
          <CirclePlus aria-hidden="true" />
        ) : (
          <Pencil aria-hidden="true" />
        )}
        {t(`edit.refine.mark.${kind}`)}
      </Badge>
    </span>
  );
}

/** One dish on the edit screen: name and kcal, source badge and macros, weight stepper, delete. */
export function DishRow({
  dish,
  units,
  onGramsChange,
  onEdit,
  onDelete,
  onIllustration,
  mark,
  children,
  share,
  edible,
  onRelink,
  kind,
  mayContain,
}: Props) {
  const { t, num, locale } = useT();
  const unit = share?.product.per ?? dish.unit ?? 'g';
  const text = useAmountText(units, unit);
  const press = usePressRepeat((dir) => {
    if (!share) return;
    const next = stepAmount(share.product, share.amount, dir);
    if (next.value === share.amount.value) return press.stop();
    share.onChange(next);
  });
  const shareMode =
    share && share.amount.mode !== 'weight' ? share.amount.mode : null;
  const step = shareMode ? t(`edit.amount.step.${shareMode}`) : '';
  const from = mark?.kind === 'changed' ? mark.from : undefined;
  const renamed =
    mark?.kind === 'changed' && from === undefined && mark.name !== dish.name;
  // Another drink in another cup: both struck through (OCT-1448).
  const refilled = renamed && unit === 'ml' && mark.grams !== dish.grams;
  const was =
    mark?.kind !== 'changed'
      ? null
      : renamed
        ? refilled
          ? t('edit.refine.mark.was_drink', {
              name: mark.name,
              amount: text.weight(mark.grams),
            })
          : mark.name
        : mark.grams === dish.grams && mark.kcal !== undefined
          ? t('meal.kcal', { n: num(mark.kcal) }).replace(' ', '\u00a0') // «was 420 kcal» never splits
          : text.weight(mark.grams);
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDelete);
  // Just kcal: no weight to change; the pencil opens the quick entry form (ADR-0044 §1).
  const quick = dish.source === 'quick';
  const name = dish.name || t('quick.untitled');
  const pencil = (
    <button
      type="button"
      className={`dish-row__edit${quick ? ' dish-row__edit--inline' : ''}`}
      aria-label={t('edit.edit', { dish: name })}
      onClick={onEdit}
    >
      <Pencil aria-hidden="true" />
    </button>
  );
  return (
    <>
      <div
        className={`dish-row-swipe${dragging ? ' dish-row-swipe--dragging' : ''}${offset ? ' dish-row-swipe--shifted' : ''}`}
        {...bind}
      >
        <div
          className={`dish-row${dish.illustration ? ' dish-row--illo' : ''}${mayContain ? ' dish-row--may' : ''}${mark ? ' dish-row--marked' : ''}${quick ? ' dish-row--quick' : ''}`}
          // Quick: the whole row opens the form; its own buttons keep their action, the pencil is the keyboard path.
          onClick={
            quick
              ? (event) => {
                  if (!(event.target as Element).closest('button')) onEdit();
                }
              : undefined
          }
        >
          {dish.illustration &&
            (onIllustration ? (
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
            ))}
          <div className="dish-row__head">
            <button
              type="button"
              className="dish-row__name"
              tabIndex={-1} // the pencil is the keyboard and screen reader path
              onClick={onEdit}
            >
              {name}
            </button>
            <span className="dish-row__kcal tabular-nums">
              {breakBeforeUnit(t('meal.kcal', { n: num(dish.kcal) }))}
            </span>
          </div>
          {mayContain && <MayContainLine mark={mayContain} />}
          <div className="dish-row__meta">
            {kind && (
              <button
                type="button"
                className={`dish-row__kind${kind.drink ? ' dish-row__kind--drink' : ''}`}
                aria-label={t(kind.drink ? 'water.to_food' : 'water.to_drink')}
                onClick={kind.onToggle}
              >
                {kind.drink && <Droplet aria-hidden="true" />}
                {t(kind.drink ? 'water.kind_drink' : 'water.kind_food')}
              </button>
            )}
            {/* A recipe answer: its «recipe» badge says it instead (OCT-352 3.2). */}
            {mark &&
              !(
                mark.kind === 'changed' &&
                dish.source === 'recipe' &&
                from === undefined
              ) && <MarkBadge kind={mark.kind} />}
            {dish.readyDishId != null ? (
              !dish.readySwitch && (
                <Badge>
                  <CookingPot aria-hidden="true" />
                  {t('ready.badge')}
                </Badge>
              )
            ) : dish.source === 'barcode' || dish.source === 'label' ? (
              <SourceBadge kind={dish.mine ? 'mine' : dish.source} />
            ) : (
              <ConfidenceBadge
                source={dish.source}
                confidence={dish.confidence}
              />
            )}
            {share && isLast(share.product, share.amount) && (
              <Badge>{t('edit.amount.last')}</Badge>
            )}
            {dish.check && (
              <Badge tone="warn">
                <CircleAlert aria-hidden="true" />
                {t('edit.conf.low')}
              </Badge>
            )}
            <span className="tabular-nums">
              {t('edit.macros', {
                p: num(dish.proteinG),
                f: num(dish.fatG),
                c: num(dish.carbsG),
              })}
            </span>
            {quick && pencil}
          </div>
          {!quick && (
            <div className="dish-row__weight">
              <div className="dish-row__weight-main">
                {share && shareMode ? (
                  <div className="stepper__row">
                    <button
                      type="button"
                      className="stepper__button"
                      aria-label={t('edit.amount.less', { step })}
                      disabled={share.amount.value <= STEP[shareMode]}
                      {...press.bind(-1)}
                    >
                      <Minus aria-hidden="true" />
                    </button>
                    <span
                      className="stepper__box dish-row__share tabular-nums"
                      aria-live="polite"
                    >
                      {text.row(share.product, share.amount)}
                    </span>
                    <button
                      type="button"
                      className="stepper__button"
                      aria-label={t('edit.amount.more', { step })}
                      {...press.bind(1)}
                    >
                      <Plus aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <WeightStepper
                    grams={dish.grams}
                    units={units}
                    unit={unit}
                    label={t(
                      unit === 'ml'
                        ? 'edit.weight.label_ml'
                        : 'edit.weight.label',
                      { dish: dish.name },
                    )}
                    onChange={onGramsChange}
                  />
                )}
                {from !== undefined ? (
                  <p className="dish-row__was dish-row__was--name dish-row__was--from">
                    {t('edit.refine.mark.was_in', { dish: from })}
                  </p>
                ) : (
                  was && (
                    <p
                      className={`dish-row__was${renamed ? ' dish-row__was--name' : ''}${refilled ? ' dish-row__was--full' : ''}`}
                    >
                      {t('edit.refine.mark.was', { what: was })}
                    </p>
                  )
                )}
                {edible &&
                  (edible.unlinked ? (
                    <div className="dish-row__edible dish-row__edible--manual">
                      <span>
                        {t('edit.edible.manual', {
                          gross: text.weight(edible.grossG),
                          kind: edible.whole
                            ? t('edit.edible.whole')
                            : t(
                                `edit.edible.gross_kind.${grossKind(edible.key)}`,
                              ),
                        })}
                      </span>
                      {onRelink && (
                        <button
                          type="button"
                          className="dish-row__relink"
                          aria-label={t('edit.edible.relink_label', {
                            dish: dish.name,
                          })}
                          onClick={onRelink}
                        >
                          {t('edit.edible.relink')}
                        </button>
                      )}
                    </div>
                  ) : (
                    // No «edible 0 g» while the dish has no grams yet.
                    !!dish.grams && (
                      <p className="dish-row__edible tabular-nums">
                        {t('edit.edible.line', {
                          gross: text.weight(edible.grossG),
                          kind: edible.whole
                            ? t('edit.edible.whole')
                            : t(
                                `edit.edible.gross_kind.${grossKind(edible.key)}`,
                              ),
                          net: text.weight(dish.grams),
                          pct: num(edible.whole ? 100 : edible.pct),
                          source: t(
                            `edit.edible.source.${edible.chosen ? 'user' : edible.source}`,
                          ),
                        })}
                      </p>
                    )
                  ))}
              </div>
              {pencil}
            </div>
          )}
        </div>
        {onDelete && (
          // Always in the DOM: the screen reader's «Delete» and the keyboard reach it without a swipe.
          <button
            ref={remove}
            type="button"
            className="dish-row__delete"
            aria-label={t('edit.delete_dish', { dish: name })}
            onClick={confirm}
          >
            <Trash2 aria-hidden="true" />
            <span className="dish-row__delete-text">{t('edit.delete')}</span>
          </button>
        )}
      </div>
      {/* Outside the row: only the row takes the «changed» fill, the question stays on the surface (OCT-352 3.2). */}
      {children && <div className="dish-row__extra">{children}</div>}
    </>
  );
}
