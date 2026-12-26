import { useState, type MouseEvent } from 'react';
import { Clock, Droplet, Info, Minus, Plus, WifiOff } from 'lucide-react';
import {
  DISH_GRAMS,
  DRINK_ML,
  dishItemInputSchema,
  fromPer100,
  mealTypeAt,
  readyPortionDefault,
  recipePortion,
  servingG,
  type DishItemInput,
  type MealType,
  type Recipe,
  type Units,
} from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { useLeftText } from '../../features/kitchen/FinishSheet';
import { useWeightFormat } from '../../features/weight/format';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { MealTypeSegment } from '../MealTypeSegment/MealTypeSegment';
import { Segment } from '../Segment/Segment';
import { RecipeThumb } from '../RecipeThumb/RecipeThumb';
import { Sheet } from '../Sheet/Sheet';
import { StaleNote, useStaleText } from '../StaleNote/StaleNote';
import { usePressRepeat } from '../usePressRepeat';
import { useWeight } from '../weightUnits';
import { WeightStepper } from '../WeightStepper/WeightStepper';
import '../WeightStepper/WeightStepper.css';
import '../MacroStat/MacroStat.css';
import './PortionSheet.css';
import { SEP } from '../../i18n/translate';

const CHIPS = [
  [0.5, '½'],
  [1, '1'],
  [1.5, '1½'],
  [2, '2'],
] as const;

/** `HH:mm` of `at` on the device clock, as `<input type="time">` takes it. */
const hhmm = (at: Date) =>
  `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

/** Today at `time` on the device clock; a future time is pulled back to `now` (AC-2.9). */
export function todayAt(time: string, now: Date) {
  const [h, m] = time.split(':').map(Number);
  const at = new Date(now);
  at.setHours(h!, m!, 0, 0);
  return at > now ? now : at;
}

/** ±½ serving from `grams`: to the next half on the way, at most `maxG` but never under half a serving. */
export function stepServings(
  grams: number,
  serving: number,
  dir: 1 | -1,
  maxG: number = DISH_GRAMS.max,
) {
  // Grams are whole, so a typed weight is rarely an exact half: round off the noise first.
  const halves = Math.round((grams / serving) * 200) / 100;
  const next = (dir > 0 ? Math.floor(halves) + 1 : Math.ceil(halves) - 1) / 2;
  const max = Math.floor((maxG / serving) * 2) / 2;
  // Half a serving is the floor even past the max: a serving over 5000 g must not step to 0 g.
  return Math.round(Math.max(0.5, Math.min(max, next)) * serving);
}

type Props = {
  open: boolean;
  onClose: () => void;
  /**
   * The dish as a recipe portion. With `log` the sheet also picks the meal and time
   * («Log to dinner», from the recipe card); without it, it is «Add» to a meal being edited.
   */
  onAdd: (item: DishItemInput, when?: { mealType: MealType; at: Date }) => void;
  log?: boolean;
  /** Weights in grams or ounces (AC-2.6); the portion is grams either way. */
  units?: Units;
  /** Opened at; stories and tests pin it. */
  now?: Date;
  /**
   * A drink recipe (ADR-0046 §2): amounts in ml. 'water' logs to Drinks (10–2000 ml,
   * no meal to pick), 'meal' is a meal as usual with water tracking off (AC-2.3).
   */
  drink?: 'water' | 'meal';
  /** Amount to start from without servings; 100 by default. */
  startG?: number;
  /**
   * A serving from cooked leftovers (ADR-0047 §4, OCT-629 3): kcal and macros of the
   * snapshot, grams only, «Left … → will be …» and a warning past what is left.
   */
  ready?: ReadyLeft;
  /** Offline a serving from shared leftovers says that they are counted later (AC-C.35). */
  online?: boolean;
  /**
   * `ready` is no longer there: eaten up, thrown out or the fridge was closed. Without `ready`:
   * another person's recipe is, and the serving can still be logged (AC-B.10).
   */
  gone?: boolean;
  /** Required without `ready`; from Today the leftovers' recipe may be gone (ADR-0047 §5). */
  recipe?: (Recipe & { personId?: number }) | null;
};

/** A serving of a recipe (OCT-160 §5, 3.1–3.3): servings or grams, live kcal and macros. */
export function PortionSheet({
  open,
  recipe,
  onClose,
  onAdd,
  log = false,
  units = 'metric',
  now = new Date(),
  drink,
  startG = 100,
  ready,
  online = true,
  gone = false,
}: Props) {
  const { t, num, locale } = useT();
  // English plural rules give "½ servings"; a half reads as one serving.
  const chipLabel = (n: number, label: string) =>
    n === 0.5 ? t('portion.half') : t('portion.count', { n: label, count: n });
  const name = recipe?.name ?? ready!.dish.name;
  const w = useWeight(units, drink ? 'ml' : 'g');
  const leftText = useLeftText(units, drink ? 'ml' : 'g');
  const { when } = useWeightFormat('metric');
  const water = drink === 'water';
  const serving = ready ? ready.dish.servingG : servingG(recipe!);
  const [mode, setMode] = useState<'servings' | 'grams'>(
    serving && !ready ? 'servings' : 'grams',
  );
  const [grams, setGrams] = useState<number | null>(() =>
    ready
      ? Math.round(readyPortionDefault(ready.dish, ready.lastG ?? null))
      : serving
        ? Math.round(serving)
        : startG,
  );
  const [mealType, setMealType] = useState<MealType>(
    mealTypeAt(now.getHours()),
  );
  const [time, setTime] = useState(() => hhmm(now));
  const press = usePressRepeat((dir) =>
    setGrams((g) =>
      serving
        ? stepServings(
            g ?? Math.round(serving),
            serving,
            dir,
            water ? DRINK_ML.max : undefined,
          )
        : g,
    ),
  );

  const item =
    grams === null
      ? null
      : {
          ...(ready
            ? {
                // The snapshot: kcal as cooked, even if the recipe changed or is gone.
                name: ready.dish.name,
                grams,
                ...fromPer100(ready.dish.per100, grams),
                source: 'recipe' as const,
                recipeId: ready.dish.recipeId ?? undefined,
                readyDishId: ready.dish.id,
              }
            : recipePortion(recipe!, grams)),
          ...(drink && { unit: 'ml' as const }),
        };
  const chips: [number, string][] = !ready
    ? []
    : serving
      ? (
          [
            [0.5, '½'],
            [1, '1'],
            [2, '2'],
          ] as const
        ).map(([n, label]) => [Math.round(n * serving), chipLabel(n, label)])
      : [200, 300, 400].map((g) => [g, `${w.fmt(g)}\u00a0${w.u}`]);
  if (ready)
    chips.push([
      ready.leftG,
      t('ready.all', { g: `${w.fmt(ready.leftG)}\u00a0${w.u}` }),
    ]);
  const after = ready && grams !== null ? ready.leftG - grams : null;
  const stale = useStaleText(ready?.dish.cookedAt, now);
  // The exact dish the outbox gets: past the meal limits it would be refused with 400.
  const valid =
    !!item &&
    dishItemInputSchema.safeParse(item).success &&
    (!water || (item.grams >= DRINK_ML.min && item.grams <= DRINK_ML.max));
  // Rounded as shown, so the plural form matches the number: «1 serving», not «1 servings».
  const servings =
    serving && grams !== null ? Math.round((grams / serving) * 10) / 10 : null;
  const openPicker = (event: MouseEvent<HTMLInputElement>) => {
    try {
      event.currentTarget.showPicker(); // desktop Chrome: a click alone only focuses
    } catch {
      // No showPicker, or no user activation: the native behaviour stays.
    }
  };

  return (
    <Sheet
      open={open}
      title={name}
      onClose={onClose}
      footer={
        <Button
          disabled={!valid}
          onClick={() =>
            valid &&
            item &&
            onAdd(
              item,
              log ? { mealType, at: todayAt(time, new Date()) } : undefined,
            )
          }
        >
          {water
            ? t('portion.log_drinks')
            : log
              ? t(`portion.log_to.${mealType}`)
              : t('portion.add')}
        </Button>
      }
    >
      <div className="portion">
        {gone && !ready && (
          <Banner title={t('recipe.gone_banner')}>
            {t('recipe.gone_log')}
          </Banner>
        )}
        {ready && (
          <p className="portion__from">
            {t('ready.from', {
              when: when(
                new Date(ready.dish.cookedAt).toLocaleDateString('sv'),
                now.toLocaleDateString('sv'),
              ),
            })}
          </p>
        )}
        <StaleNote text={stale} />
        {serving && !ready && (
          <Segment
            label={t('portion.mode')}
            options={[
              { value: 'servings', label: t('portion.servings') },
              {
                value: 'grams',
                label: t(
                  w.us
                    ? 'portion.ounces'
                    : drink
                      ? 'portion.millilitres'
                      : 'portion.grams',
                ),
              },
            ]}
            value={mode}
            onChange={setMode}
          />
        )}
        {mode === 'servings' && serving ? (
          <div className="stepper__row portion__servings">
            <button
              type="button"
              className="stepper__button"
              aria-label={t('portion.less')}
              disabled={grams !== null && grams <= Math.round(serving / 2)}
              {...press.bind(-1)}
            >
              <Minus aria-hidden="true" />
            </button>
            <span className="portion__count tabular-nums" aria-live="polite">
              {servings === null
                ? '—'
                : t('portion.count', {
                    n: new Intl.NumberFormat(locale).format(servings),
                    count: servings,
                  })}
            </span>
            <button
              type="button"
              className="stepper__button"
              aria-label={t('portion.more')}
              {...press.bind(1)}
            >
              <Plus aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="portion__grams">
            <WeightStepper
              grams={grams}
              units={units}
              unit={drink ? 'ml' : 'g'}
              label={t('edit.weight.label', { dish: name })}
              onChange={setGrams}
            />
          </div>
        )}
        {ready && (
          <div className="portion__chips">
            {chips.map(([g, label]) => (
              <button
                key={label}
                type="button"
                className="portion__chip tabular-nums"
                aria-pressed={grams === g}
                onClick={() => setGrams(g)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {serving && !ready && (
          <div className="portion__chips">
            {CHIPS.map(([n, label]) => (
              <button
                key={n}
                type="button"
                className="portion__chip tabular-nums"
                aria-pressed={grams === Math.round(n * serving)}
                aria-label={chipLabel(n, label)}
                onClick={() => setGrams(Math.round(n * serving))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="portion__total">
          <RecipeThumb recipe={recipe ?? { name, photoId: null }} />
          {item ? (
            <div className="tabular-nums">
              <p>
                <b>{t('meal.kcal', { n: num(item.kcal) })}</b>
                {mode === 'servings' &&
                  `${SEP}${w.fmt(item.grams)}\u00a0${w.u}`}
              </p>
              <p className="portion__macros">
                {(
                  [
                    ['p', 'protein', item.proteinG],
                    ['f', 'fat', item.fatG],
                    ['c', 'carbs', item.carbsG],
                  ] as const
                ).map(([k, m, v]) => (
                  <span key={k}>
                    <i
                      className={`macro__dot macro__dot--${m}`}
                      aria-hidden="true"
                    />
                    {t(`recipe.nut.${k}`, {
                      g: `${num(v)}\u00a0${t('macro.g')}`,
                    })}
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <p>—</p>
          )}
        </div>
        {ready && after !== null && (
          // one persistent live region, so the switch to the over-banner is announced
          <div aria-live="polite">
            {gone ? (
              <Banner tone="warning">{t('ready.gone')}</Banner>
            ) : after < 0 ? (
              <Banner tone="warning">
                {t('ready.over', {
                  left: leftText(ready.leftG, serving),
                  g: `${w.fmt(grams!)}\u00a0${w.u}`,
                })}
              </Banner>
            ) : (
              <p className="portion__left tabular-nums">
                <span className="portion__nowrap">
                  {t('ready.left_line', {
                    left: leftText(ready.leftG, serving),
                  })}
                </span>{' '}
                <span className="portion__nowrap">
                  <span aria-hidden="true">→</span>{' '}
                  {after > 0
                    ? t('ready.will_be', { left: leftText(after, serving) })
                    : t('ready.nothing_left')}
                </span>
              </p>
            )}
          </div>
        )}
        {ready?.shared && !online && !gone && (
          <Banner icon={<WifiOff aria-hidden="true" />}>
            {t('ready.offline_note')}
          </Banner>
        )}
        {drink && item && (
          <p className={`portion__note${water ? ' portion__note--water' : ''}`}>
            {water ? (
              <Droplet aria-hidden="true" />
            ) : (
              <Info aria-hidden="true" />
            )}
            {water
              ? t('portion.to_water', {
                  ml: w.text(item.grams),
                  kcal: num(item.kcal),
                })
              : t('portion.water_off')}
          </p>
        )}
        {log && (
          <>
            {!water && (
              <MealTypeSegment value={mealType} onChange={setMealType} />
            )}
            {/* The time in the app's language; the native picker covers it transparently. */}
            <label className="portion__when picker-cover">
              <Clock aria-hidden="true" />
              <span aria-hidden="true">
                {t('portion.today', {
                  time: new Intl.DateTimeFormat(locale, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                    .format(todayAt(time, now))
                    .replace(/ /g, ' '),
                })}
              </span>
              <input
                type="time"
                aria-label={t('edit.time')}
                required
                value={time}
                onClick={openPicker}
                // A cleared field keeps the value.
                onChange={(e) => e.target.value && setTime(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
    </Sheet>
  );
}
