import { useMemo, type ReactNode } from 'react';
import { bodyChange, fatTrend, type Units } from '@oct/shared';
import { useT } from '../../i18n';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { NB, useWeightFormat } from './format';
import type { CardWeighing } from './WeightCard';
import { WeightChart } from './WeightChart';
import { axisStart, periodStart, type WeightPeriod } from './weightScale';

type Props = {
  today: string;
  units: Units;
  /** The whole weight diary by date ascending, at least one weighing with body fat. */
  weighings: readonly CardWeighing[];
  period: WeightPeriod;
  /** The period switch, shared with the weight tab. */
  periodPicker: ReactNode;
  selected: string | null;
  onSelect: (date: string | null) => void;
  onEdit: (date: string) => void;
};

/**
 * The «Body fat» tab of the weight card (ADR-0065 §3, OCT-1093 G/H): the latest percentage,
 * the fat chart with its trend and the fat / fat mass / lean mass change by trend.
 */
export function FatPanel({
  today,
  units,
  weighings,
  period,
  periodPicker,
  selected,
  onSelect,
  onEdit,
}: Props) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const fat = useMemo(
    () => weighings.filter((w) => w.bodyFatPct != null),
    [weighings],
  );
  // Over the whole history, like the weight trend (ADR-0016 §6); one value per `fat` item.
  const trend = useMemo(() => fatTrend(weighings), [weighings]);

  const latest = fat.at(-1)!;
  const start = periodStart(today, period);
  const from = start ?? weighings[0]!.date;
  const first = fat.findIndex((w) => w.date >= from);
  const points = first < 0 ? [] : fat.slice(first);
  const change = bodyChange(weighings, from);
  const per = t(`weight_screen.per_${period}`);
  const pp = (v: number) => t('weight_screen.fat_pp', { pp: f.signed(v) });
  const mass = (kg: number) => `${f.signed(f.shown(kg))}${NB}${f.unit}`;
  const date = (d: string) =>
    d.slice(0, 4) === today.slice(0, 4) ? f.short(d) : f.shortYear(d);

  return (
    <>
      <div className="weight-card__now">
        <p className="weight-card__big">
          <b>{f.fat(latest.bodyFatPct!)}</b>
          <span>
            {t('weight_screen.fat_when', { when: f.when(latest.date, today) })}
          </span>
        </p>
        {change && (
          <p className="weight-card__muted">
            {t('weight_card.since', {
              diff: pp(change.fatPp),
              date: date(change.from),
            })}
          </p>
        )}
      </div>
      {periodPicker}
      {points.length === 0 ? (
        <p className="weight-card__muted weight-screen__none">
          {t('weight_screen.none', { period: per })}
        </p>
      ) : (
        <WeightChart
          fat
          points={points}
          trend={trend ? trend.slice(first).map((p) => p.pct) : null}
          start={axisStart(points[0]!.date, start, today)}
          today={today}
          units={units}
          target={null}
          label={t('weight_screen.fat_chart', {
            count: points.length,
            trend: change
              ? t('weight_screen.chart_trend', { diff: pp(change.fatPp) })
              : '',
          })}
          selected={selected}
          onSelect={onSelect}
          onEdit={onEdit}
        />
      )}
      {!trend ? (
        <p className="weight-card__muted">
          {t('weight_screen.fat_trend_soon')}
        </p>
      ) : (
        change && (
          <>
            <p className="weight-card__muted">
              {t('weight_screen.fat_trend_over', { period: per })}
            </p>
            <dl className="weight-screen__fat-change">
              <div>
                <dt>{t('weight_screen.fat_row')}</dt>
                <dd>{pp(change.fatPp)}</dd>
              </div>
              <div>
                <dt>{t('weight_screen.fat_mass')}</dt>
                <dd>{mass(change.fatMassKg)}</dd>
              </div>
              <div>
                <dt>{t('weight_screen.lean_mass')}</dt>
                <dd>{mass(change.leanMassKg)}</dd>
              </div>
            </dl>
          </>
        )
      )}
      {points.length > 0 && (
        <p className="weight-screen__legend" aria-hidden="true">
          <span>
            <i className="weight-screen__key weight-screen__key--hollow" />
            {t('weight_screen.fat_legend')}
          </span>
          {trend && (
            <span>
              <i className="weight-screen__key weight-screen__key--trend" />
              {t('weight_screen.legend_trend')}
            </span>
          )}
        </p>
      )}
      <Disclaimer text={t('weight_screen.fat_note')} />
    </>
  );
}
