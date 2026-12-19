import { useState } from 'react';
import { Check } from 'lucide-react';
import {
  nameKey,
  type ReportDish,
  type ReportDishes,
  type ReportMeal,
} from '@oct/shared';
import { useT } from '../../i18n';
import { ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { StatGrid, StatTile } from '../../ui/StatTile/StatTile';
import { capital, dateFormat, utc } from './format';
import type { ReportMode } from './period';
import '../week/WeekCards.css';
import './ReportNumbers.css';
import './DishesCard.css';
import { SEP } from '../../i18n/translate';

const FREQUENT_SHOWN = 3;

type Props = {
  dishes: ReportDishes;
  mode: ReportMode;
  /** Local entries of the period: the dish sheet's days (live, like the weight chart). */
  meals: readonly ReportMeal[] | undefined;
  onOpenDay: (date: string) => void;
};

/** «Dishes in the period» (OCT-153 2.9) and the sheet of a dish's days (2.10). */
export function DishesCard({ dishes, mode, meals, onOpenDay }: Props) {
  const { t, num } = useT();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<ReportDish | null>(null);
  const { frequent, favorite, topKcal } = dishes;
  if (!frequent.length) return null;

  const meta = (d: ReportDish) =>
    [
      t('report.dishes.times', { count: d.times }),
      t('report.dishes.serving', { n: num(d.kcalPerServing) }),
      d.density !== null && t('report.dishes.density', { n: num(d.density) }),
    ]
      .filter(Boolean)
      .join(SEP);
  const row = (d: ReportDish, bold = false) => (
    <ListRow
      key={d.name}
      description={meta(d)}
      value={
        <span className="dishes-card__kcal">
          {bold ? <b>{num(d.totalKcal)}</b> : num(d.totalKcal)}{' '}
          {t('today.kcal')}
        </span>
      }
      onClick={() => setOpen(d)}
    >
      {d.name}
    </ListRow>
  );

  return (
    <section
      className="report-details__card"
      aria-label={t('report.dishes.title')}
    >
      <p className="wcard__note">{t(`report.dishes.period.${mode}`)}</p>
      {favorite && (
        <button
          type="button"
          className="dishes-card__fav"
          onClick={() => setOpen(favorite)}
        >
          <span className="dishes-card__fav-label">
            <Check aria-hidden="true" />
            {t('report.dishes.favorite')}
          </span>
          <span className="dishes-card__fav-name">{favorite.name}</span>
          <span className="dishes-card__meta">{meta(favorite)}</span>
        </button>
      )}
      <div>
        <h3 className="dishes-card__sub">{t('report.dishes.frequent')}</h3>
        <ul className="list__rows report-numbers__rows">
          {(all ? frequent : frequent.slice(0, FREQUENT_SHOWN)).map((d) =>
            row(d),
          )}
          {!all && frequent.length > FREQUENT_SHOWN && (
            <ListRow accent expanded={false} onClick={() => setAll(true)}>
              {t('report.dishes.all', { n: num(frequent.length) })}
            </ListRow>
          )}
        </ul>
      </div>
      {topKcal.length > 0 && (
        <div>
          <h3 className="dishes-card__sub">{t('report.dishes.top')}</h3>
          <ul className="list__rows report-numbers__rows">
            {topKcal.map((d) => row(d, true))}
          </ul>
          <p className="wcard__note dishes-card__foot">
            {t('report.dishes.top_foot')}
          </p>
        </div>
      )}
      <DishDaysSheet
        dish={open}
        mode={mode}
        meals={meals}
        onClose={() => setOpen(null)}
        onOpenDay={onOpenDay}
      />
    </section>
  );
}

/** 2.10: the dish's total, serving and density, then each meal it was in; a day opens the diary. */
export function DishDaysSheet({
  dish,
  mode,
  meals,
  onClose,
  onOpenDay,
}: {
  dish: ReportDish | null;
  mode: ReportMode;
  meals: readonly ReportMeal[] | undefined;
  onClose: () => void;
  onOpenDay: (date: string) => void;
}) {
  const { t, num, locale } = useT();
  const key = dish && nameKey(dish.name);
  const dayLabel = dateFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const rows = (meals ?? []).flatMap((m) => {
    const items = m.items.filter((i) => nameKey(i.name) === key);
    return items.length
      ? [{ meal: m, kcal: items.reduce((s, i) => s + i.kcal, 0) }]
      : [];
  });
  return (
    <Sheet open={!!dish} onClose={onClose} title={dish?.name ?? ''}>
      {dish && (
        <div className="dishes-sheet">
          <StatGrid>
            <StatTile
              label={t(`report.kcal.total.${mode}`)}
              value={num(dish.totalKcal)}
              unit={t('today.kcal')}
              sub={t('report.dishes.times', { count: dish.times })}
            />
            <StatTile
              label={t('report.dishes.portion')}
              value={num(dish.kcalPerServing)}
              unit={t('today.kcal')}
              sub={
                dish.density !== null &&
                t('report.dishes.density', { n: num(dish.density) })
              }
            />
          </StatGrid>
          <ul className="list__rows report-numbers__rows">
            {rows.map(({ meal, kcal }) => (
              <ListRow
                key={`${meal.localDate}:${meal.eatenAt}`}
                value={t('report.day.kcal', { n: num(kcal) })}
                onClick={() => onOpenDay(meal.localDate)}
              >
                <span className="report-numbers__date">
                  {capital(dayLabel.format(utc(meal.localDate)))}
                </span>
                {'\u00a0'}
                <span className="dishes-sheet__meal">
                  ${SEP}
                  {t(`meal.type.${meal.mealType}`)}
                </span>
              </ListRow>
            ))}
          </ul>
          <p className="wcard__note">{t('report.dishes.hint')}</p>
        </div>
      )}
    </Sheet>
  );
}
