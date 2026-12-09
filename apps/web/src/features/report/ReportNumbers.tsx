import { useState, type ReactNode } from 'react';
import type { MealType, ReportData, ReportMeal } from '@oct/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useT } from '../../i18n';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { ListRow } from '../../ui/List/List';
import { MacroStat } from '../../ui/MacroStat/MacroStat';
import { ProgressBar } from '../../ui/ProgressBar/ProgressBar';
import { StatGrid, StatTile } from '../../ui/StatTile/StatTile';
import { DishesCard } from './DishesCard';
import { capital, dateFormat, utc } from './format';
import type { ReportMode } from './period';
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
  onOpenDay: (date: string) => void;
  /** The weight card under calories (2.8); absent without the profile. */
  weight?: ReactNode;
  /** Local entries of the period: the dish sheet's days (OCT-750). */
  meals?: readonly ReportMeal[];
  /** Desktop splits the cards (OCT-765): `side` goes under the AI card, `main` stays right. */
  part?: 'all' | 'main' | 'side';
};

const hour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

/** The report's numbers (OCT-153 2.3–2.4, 2.6–2.7): calories, macros, days above, meals, gaps, disclaimer. */
export function ReportNumbers({
  data,
  mode,
  onOpenDay,
  weight,
  meals,
  part = 'all',
}: Props) {
  const { t, num, locale } = useT();
  const [allAbove, setAllAbove] = useState(false);
  const { summary, norm, macros, mealTimes } = data;
  const { average } = summary;
  const dayMonth = dateFormat(locale, { day: 'numeric', month: 'short' });
  const dayLabel = dateFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const gaps = data.days.filter((d) => d.state === 'none');
  const above = data.days.filter((d) => d.state === 'above');
  const count = (state: 'above' | 'below') =>
    data.days.filter((d) => d.state === state).length;
  const kcal = t('today.kcal');
  const pct = (x: number) => num(Math.round(x * 100));
  const main = part !== 'side';
  const side = part !== 'main';

  return (
    <div className="report-numbers">
      {main && (
        <>
          {average && (
            <section className="wcard" aria-label={t('report.kcal.title')}>
              <div className="wcard__head">
                <h2 className="wcard__title">{t('report.kcal.title')}</h2>
                <span className="wcard__note">
                  {data.normChanged
                    ? t('report.norm_changed')
                    : t('report.kcal.days', { count: summary.daysWithMeals })}
                </span>
              </div>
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
            </section>
          )}

          {weight}

          {average && (
            <section className="wcard" aria-label={t('report.macro.title')}>
              <h2 className="wcard__title">{t('report.macro.title')}</h2>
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
            </section>
          )}
        </>
      )}

      {side && (
        <>
          {norm && above.length > 0 && (
            <section className="wcard" aria-label={t('report.above.title')}>
              <div className="wcard__head">
                <h2 className="wcard__title">{t('report.above.title')}</h2>
                <span className="wcard__note">
                  {t('report.above.count', { n: num(above.length) })}
                </span>
              </div>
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
                    {capital(dayLabel.format(utc(d.date)))}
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
            </section>
          )}

          <DishesCard
            dishes={data.dishes}
            mode={mode}
            meals={meals}
            onOpenDay={onOpenDay}
          />

          {average && (
            <section className="wcard" aria-label={t('report.meals.title')}>
              <div className="wcard__head">
                <h2 className="wcard__title">{t('report.meals.title')}</h2>
                <span className="wcard__note">{t('report.meals.note')}</span>
              </div>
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
                                p: pct(k / average.kcal),
                              })}
                            </span>
                          }
                        >
                          {t(`meal.type.${type}`)}
                        </ListRow>,
                      ];
                })}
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
            </section>
          )}
        </>
      )}

      {main && (
        <>
          {gaps.length > 0 && (
            <section className="wcard">
              <h2 className="wcard__title">
                {t('report.gaps.title', { n: num(gaps.length) })}
              </h2>
              <p className="report-numbers__gaps">
                {t('report.gaps.body', {
                  dates: gaps
                    .map((d) => dayMonth.format(utc(d.date)))
                    .join(', '),
                })}
              </p>
            </section>
          )}

          <Disclaimer text={t('report.disclaimer')} />
        </>
      )}
    </div>
  );
}
