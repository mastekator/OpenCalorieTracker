import { useMemo, useState } from 'react';
import {
  daysBetween,
  roundMissedKcal,
  weightTrend,
  type ReportData,
  type Units,
  type Weighing,
  type WeightVerdict,
} from '@oct/shared';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleAlert,
  FileText,
  Plus,
} from 'lucide-react';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { ListRow } from '../../ui/List/List';
import { StatGrid, StatTile } from '../../ui/StatTile/StatTile';
import { NormInvite } from '../diary/NormInvite';
import { NB, useWeightFormat } from '../weight/format';
import { shownWeightChange, signedPp } from './templateReview';
import { useWeightGap } from './useWeightGap';
import { WeightChart } from '../weight/WeightChart';
import '../week/WeekCards.css';
import './ReportNumbers.css';
import './WeightPeriodCard.css';
import { SEP } from '../../i18n/translate';

type Props = {
  data: ReportData;
  /** All local weighings: the chart and the few-weighings list come from them; undefined while loading. */
  weighings: readonly Weighing[] | undefined;
  units: Units;
  today: string;
  /** The AI's text about weight (`text.weight`), shown only here. */
  text?: string | null;
  onOpenWeight: () => void;
  onSetGoal: () => void;
};

const TONE = {
  on_plan: 'ok',
  steady: 'ok',
  slower: 'neutral',
  faster: 'warn',
  against: 'warn',
} as const satisfies Record<WeightVerdict, string>;

/** «Weight» under «Details» (OCT-153 2.8, 2W): verdict, chart, tiles, the diary check, jumps. */
export function WeightPeriodCard({
  data,
  weighings,
  units,
  today,
  text,
  onOpenWeight,
  onSetGoal,
}: Props) {
  const { t, num, locale } = useT();
  const f = useWeightFormat(units);
  const [selected, setSelected] = useState<string | null>(null);
  const w = data.weight;
  const last = data.days.at(-1)?.date ?? data.to;
  const all = useMemo(
    () =>
      (weighings ?? [])
        .filter((p) => p.date <= last)
        .toSorted((a, b) => a.date.localeCompare(b.date)),
    [weighings, last],
  );
  const trend = useMemo(() => weightTrend(all), [all]);
  const first = all.findIndex((p) => p.date >= data.from);
  const points = first < 0 ? [] : all.slice(first);
  const gap = useWeightGap(data, units, today, points.length);
  const kg = (v: number) => `${f.signed(f.shown(v))}${NB}${f.unit}`;
  const body = data.v === 2 ? data.weightBlock.body : undefined;
  const fatCount = points.filter((p) => p.bodyFatPct != null).length;

  const head = (verdict: WeightVerdict | null) =>
    verdict && (
      <div>
        <Badge tone={TONE[verdict]}>
          {verdict === 'on_plan' || verdict === 'steady' ? (
            <Check aria-hidden="true" />
          ) : verdict === 'faster' ? (
            <CircleAlert aria-hidden="true" />
          ) : (w?.perWeek ?? 0) > 0 ? (
            <ArrowUp aria-hidden="true" />
          ) : (
            <ArrowDown aria-hidden="true" />
          )}
          {t(`report.weight.verdict.${verdict}`)}
        </Badge>
      </div>
    );
  const aiText = text && <p className="report-weight__text">{text}</p>;
  const add = gap.running && (
    <Button variant="tonal" small onClick={onOpenWeight}>
      <Plus aria-hidden="true" />
      {t('report.weight.add')}
    </Button>
  );

  if (!w || (w.count ?? points.length) === 0)
    return (
      <section
        className="report-details__card"
        aria-label={t('report.weight.title')}
      >
        <p>{gap.title}</p>
        <p className="wcard__note">{gap.text}</p>
        {aiText}
        {add}
      </section>
    );

  if (w.few && !w.preliminary)
    return (
      <section
        className="report-details__card"
        aria-label={t('report.weight.title')}
      >
        <p>{gap.title}</p>
        {points.length > 0 && (
          <p className="report-weight__muted">
            {new Intl.ListFormat(locale).format(
              points.map((p) => `${f.weight(p.weightKg)} ${f.short(p.date)}`),
            )}
          </p>
        )}
        <p className="wcard__note">{gap.text}</p>
        {aiText}
        {add}
      </section>
    );

  const { startKg, endKg, planKgPerWeek, goal, targetKg } = w;
  const change = shownWeightChange(w, f);
  const trendText = `${f.signed(change)}${NB}${f.unit}`;
  // The plan line runs from the trend at the span start, as the pace and the verdict do.
  const planAt = (date: string) =>
    startKg! +
    (planKgPerWeek! * daysBetween(w.startDate ?? data.from, date)) / 7;
  const plan =
    startKg != null && planKgPerWeek != null
      ? { fromKg: planAt(data.from), toKg: planAt(last) }
      : null;
  const jumps = w.preliminary ? [] : w.jumps;
  const marked = jumps.map((j) => j.to);
  const foot = [
    w.count !== undefined && t('report.weight.count', { count: w.count }),
    goal &&
      (targetKg != null
        ? t('report.weight.target', {
            weight: `${f.n01(f.shown(targetKg))}${NB}${f.unit}`,
            goal: t(`report.weight.goal.${goal}`),
          })
        : t('report.weight.aim', { goal: t(`report.weight.goal.${goal}`) })),
  ].filter(Boolean);

  return (
    <section
      className="report-details__card"
      aria-label={t('report.weight.title')}
    >
      {head(w.verdict)}
      {points.length > 0 && trend && (
        <>
          <WeightChart
            points={points}
            trend={trend.slice(first)}
            start={data.from}
            today={last}
            units={units}
            target={null}
            label={t('report.weight.chart', { count: points.length })}
            selected={selected}
            onSelect={setSelected}
            onEdit={onOpenWeight}
            plan={plan}
            marked={marked}
          />
          <div className="report-weight__legend" aria-hidden="true">
            <span>
              <i className="report-weight__dot" />
              {t('report.weight.legend.points')}
            </span>
            <span>
              <i />
              {t('report.weight.legend.trend')}
            </span>
            {plan && (
              <span>
                <i className="report-weight__plan" />
                {t('report.weight.legend.plan')}
              </span>
            )}
            {marked.length > 0 && (
              <span>
                <i className="report-weight__jump" />
                {t('report.weight.legend.jump')}
              </span>
            )}
          </div>
        </>
      )}
      {startKg != null &&
        endKg != null &&
        w.change !== null &&
        w.perWeek !== null && (
          <StatGrid>
            <StatTile
              label={t('report.weight.by_trend')}
              value={f.signed(change)}
              unit={f.unit}
              sub={`${f.n1(f.shown(startKg))} → ${f.n1(f.shown(endKg))}`}
            />
            <StatTile
              label={t('report.weight.pace')}
              value={f.signed(f.shown(w.perWeek))}
              unit={t('report.weight.per_week', { unit: f.unit })}
              sub={
                goal === 'maintain'
                  ? t('report.weight.plan_hold')
                  : planKgPerWeek != null
                    ? t('report.weight.plan', {
                        n: f.signed(f.shown(planKgPerWeek)),
                      })
                    : undefined
              }
            />
          </StatGrid>
        )}
      {w.preliminary && w.change !== null && (
        <>
          <StatGrid>
            <StatTile
              label={t('report.weight.by_trend')}
              value={f.signed(change)}
              unit={f.unit}
              sub={t('report.weight.preliminary_sub')}
            />
          </StatGrid>
          <p className="wcard__note">{gap.text}</p>
        </>
      )}
      {body && (
        <div className="report-weight__body">
          <h3>{t('report.weight.body')}</h3>
          <dl>
            <div>
              <dt>{t('report.weight.body_fat')}</dt>
              <dd>
                {t('report.weight.pp', { pp: signedPp(body.fatPp, locale) })}
              </dd>
            </div>
            <div>
              <dt>{t('report.weight.fat_mass')}</dt>
              <dd>{kg(body.fatMassKg)}</dd>
            </div>
            <div>
              <dt>{t('report.weight.lean_mass')}</dt>
              <dd>{kg(body.leanMassKg)}</dd>
            </div>
          </dl>
          {fatCount > 0 && (
            <p className="wcard__note">
              {t('report.weight.body_foot', { count: fatCount })}
            </p>
          )}
        </div>
      )}
      {(w.verdict === 'on_plan' || w.verdict === 'steady') && (
        <p className="wcard__note">{t(`report.weight.hint.${w.verdict}`)}</p>
      )}
      {goal === null && !w.preliminary && (
        <NormInvite onSet={onSetGoal} text={t('report.weight.set_goal')} />
      )}
      {w.fastWarn && (
        <p className="report-weight__note report-weight__note--warn">
          <CircleAlert aria-hidden="true" />
          {t('report.weight.fast')}
        </p>
      )}
      {w.diary && w.change !== null && (
        <p className="report-weight__note">
          <FileText aria-hidden="true" />
          {w.diary.missedKcalPerDay === null
            ? t(
                // Trend well below the calories: no verdict, the numbers only.
                w.change - w.diary.expectedKg < -0.5
                  ? 'report.weight.diary_below'
                  : 'report.weight.diary',
                { expected: kg(w.diary.expectedKg), trend: trendText },
              )
            : t('report.weight.diary_missed', {
                expected: kg(w.diary.expectedKg),
                trend: trendText,
                kcal: num(roundMissedKcal(w.diary.missedKcalPerDay)),
              })}
        </p>
      )}
      {jumps.map((j) => (
        <p key={j.to} className="report-weight__note report-weight__note--warn">
          <CircleAlert aria-hidden="true" />
          {t('report.weight.jump', { diff: kg(j.diffKg), date: f.short(j.to) })}
          {j.trendKg !== null &&
            ` ${t('report.weight.jump_trend', { n: `${f.n1(Math.abs(f.shown(j.trendKg)))}${NB}${f.unit}` })}`}
        </p>
      ))}
      {aiText}
      {w.preliminary ? (
        add
      ) : (
        <p className="wcard__note">
          {[...foot, t('report.weight.foot')].join(SEP)}
        </p>
      )}
      <ul className="list__rows report-numbers__rows">
        <ListRow onClick={onOpenWeight}>{t('report.weight.open')}</ListRow>
      </ul>
    </section>
  );
}
