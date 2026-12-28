import { useState, type ReactNode } from 'react';
import {
  sharesOf,
  type MealType,
  type ReportData,
  type ReportMeal,
  type Units,
} from '@oct/shared';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { useT } from '../../i18n';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { ListRow } from '../../ui/List/List';
import { MacroStat } from '../../ui/MacroStat/MacroStat';
import { ProgressBar } from '../../ui/ProgressBar/ProgressBar';
import { StatGrid, StatTile } from '../../ui/StatTile/StatTile';
import { healthKey } from '../../native/health';
import { activityView } from './activityView';
import { DishesCard } from './DishesCard';
import type { ReportTarget } from './RetroList';
import { capital, dateFormat, utc } from './format';
import type { ReportMode } from './period';
import { useReviewFormat } from './templateReview';
import { Compare } from './WeightWhyCard';
import '../week/WeekCards.css';
import './ReportNumbers.css';

const ABOVE_SHOWN = 6;
const MACROS = [
  ['protein', 'proteinG'],
  ['fat', 'fatG'],
  ['carbs', 'carbsG'],
] as const;
const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

type Props = {
  data: ReportData;
  mode: ReportMode;
  units: Units;
  onOpenDay: (date: string) => void;
  /** The weight section's content (2.8); absent without the weight. */
  weight?: ReactNode;
  /** Local entries of the period: the dish sheet's days (OCT-750). */
  meals?: readonly ReportMeal[];
  /** Who wrote the text, above the disclaimer. */
  foot?: ReactNode;
};

const hour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

type Section = Exclude<ReportTarget, 'calendar'> | 'above';

/** The sections there is something to show in. */
export function reportSections(data: ReportData, weight: boolean) {
  const { average } = data.summary;
  const has: Record<Section, boolean> = {
    calories: !!average,
    weight,
    activity: data.v === 2 && !!data.activity,
    macros: !!average,
    above: !!data.norm && data.days.some((d) => d.state === 'above'),
    dishes: data.dishes.frequent.length > 0,
    meals: !!average,
  };
  return new Set((Object.keys(has) as Section[]).filter((s) => has[s]));
}

/** A row of «Details»: a name and one number; what is behind it opens on its own. */
function Details({
  section,
  title,
  value,
  children,
}: {
  section: Section;
  title: string;
  value?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="report-details__section" data-section={section}>
      <summary>
        <span>{title}</span>
        {value && <small>{value}</small>}
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="report-details__card">{children}</div>
    </details>
  );
}

/** «Details» (OCT-925 §1): calories, weight, activity, macros, days above, dishes, meals, all folded; the disclaimer. */
export function ReportNumbers({
  data,
  mode,
  units,
  onOpenDay,
  weight,
  meals,
  foot,
}: Props) {
  const { t, num, locale } = useT();
  const f = useReviewFormat(units);
  const [allAbove, setAllAbove] = useState(false);
  const { summary, norm, macros, mealTimes } = data;
  const { average } = summary;
  const dayLabel = dateFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const above = data.days.filter((d) => d.state === 'above');
  const count = (state: 'above' | 'below') =>
    data.days.filter((d) => d.state === state).length;
  const kcal = t('today.kcal');
  const pct = (x: number) => num(Math.round(x * 100));
  const shares = sharesOf(mealTimes);
  const sections = reportSections(data, !!weight);
  const activity =
    data.v === 2 && data.activity ? activityView(data.activity, f) : null;

  return (
    <div className="report-numbers">
      {sections.size > 0 && (
        <section className="report-details" aria-labelledby="report-details">
          <h2 id="report-details" className="wcard__title">
            {t('report.details.title')}
          </h2>
          <div className="report-details__list">
            {average && (
              <Details
                section="calories"
                title={t('report.kcal.title')}
                value={t('report.details.per_day', { n: num(average.kcal) })}
              >
                <p className="wcard__note">
                  {data.normChanged
                    ? t('report.norm_changed')
                    : t('report.kcal.days', { count: summary.daysWithMeals })}
                </p>
                <StatGrid>
                  <StatTile
                    label={t('report.kcal.avg')}
                    value={num(average.kcal)}
                    unit={kcal}
                    sub={norm && t('report.kcal.norm', { n: num(norm.kcal) })}
                  />
                  <StatTile
                    label={t(`report.kcal.total.${mode}`)}
                    value={num(summary.eaten.kcal)}
                    unit={kcal}
                    sub={
                      summary.budget &&
                      t('report.kcal.of', { n: num(summary.budget.kcal) })
                    }
                  />
                  {norm &&
                    (['above', 'below'] as const).map((state) => (
                      <StatTile
                        key={state}
                        label={t(`report.kcal.${state}`)}
                        value={num(count(state))}
                        unit={t('report.kcal.days_unit')}
                        sub={t('report.kcal.by10')}
                      />
                    ))}
                </StatGrid>
                {norm && summary.budget && (
                  <>
                    <ProgressBar
                      value={summary.eaten.kcal}
                      max={summary.budget.kcal}
                      label={t('report.kcal.title')}
                      valueText={t('report.kcal.bar', {
                        x: num(summary.eaten.kcal),
                        y: num(summary.budget.kcal),
                      })}
                    />
                    <span className="wcard__note">
                      {t('report.kcal.foot', {
                        norm: num(norm.kcal),
                        count: data.days.length,
                      })}
                    </span>
                  </>
                )}
              </Details>
            )}
            {weight && (
              <Details
                section="weight"
                title={t('report.weight.title')}
                value={
                  data.weight?.change != null
                    ? data.weight.preliminary
                      ? t('report.weight.preliminary', {
                          change: f.signed(data.weight.change),
                        })
                      : f.signed(data.weight.change)
                    : null
                }
              >
                {weight}
              </Details>
            )}
            {activity && (
              <Details
                section="activity"
                title={t('checkin.act')}
                value={activity.value}
              >
                <p className="report-numbers__sum">{activity.sum}</p>
                {activity.bars.length > 0 && (
                  <div className="report-numbers__bars">
                    <Compare rows={activity.bars} activity />
                  </div>
                )}
                <p className="wcard__note">
                  {[activity.days, t(healthKey('activity_how'))]
                    .filter(Boolean)
                    .join(' ')}
                </p>
              </Details>
            )}
            {average && (
              <Details
                section="macros"
                title={t('report.details.macros')}
                value={t('report.details.pfc', {
                  p: num(average.proteinG),
                  f: num(average.fatG),
                  c: num(average.carbsG),
                })}
              >
                {MACROS.map(([macro, key]) => {
                  const share = macros.shares?.[key];
                  const target = macros.normShares?.[key];
                  // v2: grams off the norm by more than 10 % (ADR-0059 §1); v1: the stored share skew.
                  const off =
                    data.v === 2
                      ? data.findings.find(
                          (f) =>
                            f.id === `macro.${macro}` && f.kind === 'improve',
                        )
                      : undefined;
                  const skew = off
                    ? Number(off.values.diff) > 0
                      ? 'more'
                      : 'less'
                    : data.v === 1 &&
                        data.macros.skewed.includes(key) &&
                        share !== undefined &&
                        target
                      ? share > target
                        ? 'more'
                        : 'less'
                      : null;
                  return (
                    <div key={macro} className="report-numbers__macro">
                      <MacroStat
                        macro={macro}
                        value={average[key]}
                        norm={norm ? norm[key] : null}
                        variant="row"
                      />
                      {share !== undefined && (
                        <span className="report-numbers__share">
                          {target
                            ? t('report.macro.share', {
                                p: pct(share),
                                n: pct(target),
                              })
                            : t('report.macro.share_plain', { p: pct(share) })}
                          {skew && (
                            <span className="report-numbers__skew">
                              {skew === 'more' ? (
                                <ArrowUp aria-hidden="true" />
                              ) : (
                                <ArrowDown aria-hidden="true" />
                              )}
                              {t(`report.macro.${skew}`)}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </Details>
            )}
            {norm && sections.has('above') && (
              <Details
                section="above"
                title={t('report.above.title')}
                value={num(above.length)}
              >
                <ul className="list__rows report-numbers__rows">
                  {(allAbove ? above : above.slice(0, ABOVE_SHOWN)).map((d) => (
                    <ListRow
                      key={d.date}
                      onClick={() => onOpenDay(d.date)}
                      value={
                        <span className="report-numbers__over">
                          {t('report.day.kcal', { n: num(d.kcal) })}{' '}
                          <b>+{num(d.kcal - norm.kcal)}</b>
                        </span>
                      }
                    >
                      <span className="report-numbers__date">
                        {capital(dayLabel.format(utc(d.date)))}
                      </span>
                    </ListRow>
                  ))}
                  {!allAbove && above.length > ABOVE_SHOWN && (
                    <ListRow
                      accent
                      expanded={false}
                      onClick={() => setAllAbove(true)}
                    >
                      {t('report.above.more', {
                        count: above.length - ABOVE_SHOWN,
                      })}
                    </ListRow>
                  )}
                </ul>
              </Details>
            )}
            {sections.has('dishes') && (
              <Details
                section="dishes"
                title={t('report.details.dishes')}
                value={num(data.dishes.count ?? data.dishes.frequent.length)}
              >
                <DishesCard
                  dishes={data.dishes}
                  mode={mode}
                  meals={meals}
                  onOpenDay={onOpenDay}
                />
              </Details>
            )}
            {average && (
              <Details
                section="meals"
                title={t('report.details.meals')}
                value={
                  mealTimes.peakHour !== null &&
                  t('report.details.peak', { at: hour(mealTimes.peakHour) })
                }
              >
                <p className="wcard__note">{t('report.meals.note')}</p>
                <ul className="list__rows report-numbers__rows">
                  {MEAL_TYPES.flatMap((type) => {
                    const k = mealTimes.byType[type];
                    return k === null
                      ? []
                      : [
                          <ListRow
                            key={type}
                            value={
                              <span className="report-numbers__meal">
                                <b>{num(k)}</b>{' '}
                                {t('report.meals.share', {
                                  p: num(shares?.[type] ?? 0),
                                })}
                              </span>
                            }
                          >
                            {t(`meal.type.${type}`)}
                          </ListRow>,
                        ];
                  })}
                  {!!mealTimes.drinks && (
                    <ListRow
                      value={
                        <span className="report-numbers__meal">
                          <b>{num(mealTimes.drinks)}</b>{' '}
                          {t('report.meals.share', {
                            p: num(shares?.drinks ?? 0),
                          })}
                        </span>
                      }
                    >
                      {t('drink_list.title')}
                    </ListRow>
                  )}
                </ul>
                {(mealTimes.peakHour !== null || mealTimes.late.meals > 0) && (
                  <p className="wcard__note report-numbers__foot">
                    {mealTimes.peakHour !== null &&
                      t('report.meals.peak', {
                        from: hour(mealTimes.peakHour),
                        to: hour(mealTimes.peakHour + 1),
                      })}
                    {mealTimes.late.meals > 0 &&
                      ` ${t('report.meals.late', {
                        count: mealTimes.late.meals,
                        k: num(mealTimes.late.kcal / mealTimes.late.meals),
                      })}`}
                  </p>
                )}
              </Details>
            )}
          </div>
        </section>
      )}
      {foot}
      <Disclaimer text={t('report.disclaimer')} />
    </div>
  );
}
