import { useMemo, useState, type ReactNode } from 'react';
import { Target, Weight } from 'lucide-react';
import {
  bodyChange,
  fatProgress,
  fatTrend,
  type FatProgress,
  type ProfileResponse,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { healthKey } from '../../native/health';
import { SEP } from '../../i18n/translate';
import { NB, useWeightFormat } from './format';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { fatGoal, goalTarget, type CardWeighing } from './WeightCard';
import { WeightChart } from './WeightChart';
import { axisStart, periodStart, type WeightPeriod } from './weightScale';

type GoalProps = {
  today: string;
  units: Units;
  profile: ProfileResponse;
  onSetGoal: () => void;
};

type Props = GoalProps & {
  /** The whole weight diary by date ascending, at least one weighing with body fat. */
  weighings: readonly CardWeighing[];
  period: WeightPeriod;
  /** The period switch, shared with the weight tab. */
  periodPicker: ReactNode;
  selected: string | null;
  onSelect: (date: string | null) => void;
  onEdit: (date: string) => void;
  online: boolean;
  /** «Remove goal» on «Goal reached». */
  onRemoveGoal?: () => Promise<unknown>;
};

/**
 * The «Body fat» tab of the weight card (ADR-0065 §3, OCT-1093 G/H): the latest percentage,
 * the fat chart with its trend and the fat / fat mass / lean mass change by trend. With a body
 * fat goal (ADR-0070 §7, OCT-1223 M–V) the headline is the progress to it, with one message.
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
  profile,
  online,
  onSetGoal,
  onRemoveGoal,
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
  const goalPct = fatGoal(profile, today);
  const progress =
    goalPct === null
      ? null
      : fatProgress(profile.profile, weighings, from, today);
  const change = progress ? progress.change : bodyChange(weighings, from);
  const per = t(`weight_screen.per_${period}`);
  const pp = (v: number) => t('weight_screen.fat_pp', { pp: f.signed(v) });
  const mass = (kg: number) => `${f.signed(f.shown(kg))}${NB}${f.unit}`;
  const date = (d: string) => f.near(d, today);
  // Counted from inside the period: say from when (ADR-0083 §2).
  const since =
    change && (start === null || change.from > start)
      ? date(change.from)
      : null;

  return (
    <>
      {progress ? (
        <FatHeadline
          {...{ today, units, profile, online, onSetGoal, onRemoveGoal }}
          goalPct={goalPct!}
          progress={progress}
          per={per}
          since={since}
        />
      ) : (
        <div className="weight-card__now">
          <p className="weight-card__big weight-screen__fat-now">
            <b>{f.fat(latest.bodyFatPct!)}</b>
            <span>
              {t('weight_screen.fat_when', {
                when: f.when(latest.date, today),
              })}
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
      )}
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
          target={goalPct}
          label={t('weight_screen.fat_chart', {
            count: points.length,
            trend: change
              ? t(
                  since
                    ? 'weight_screen.fat_chart_since'
                    : 'weight_screen.chart_trend',
                  { diff: pp(change.fatPp), date: since ?? '' },
                )
              : '',
            goal:
              goalPct === null
                ? ''
                : t('weight_screen.chart_goal', { weight: f.fat01(goalPct) }),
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
              {progress?.basis.stale
                ? t('weight_screen.fat_goal.trend_as_of', {
                    date: date(progress.basis.date),
                  })
                : since
                  ? t('weight_screen.fat_trend_since', { date: since })
                  : t('weight_screen.fat_trend_over', { period: per })}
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
              {progress && (
                <div>
                  <dt>{t('weight_screen.mode_weight')}</dt>
                  <dd>{mass(change.fatMassKg + change.leanMassKg)}</dd>
                </div>
              )}
            </dl>
            {progress && (
              <p className="weight-card__muted">
                {t('weight_screen.fat_goal.about_lean')}
              </p>
            )}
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
          {goalPct !== null && (
            <span>
              <i className="weight-screen__key weight-screen__key--goal" />
              {t('weight_screen.legend_goal')}
            </span>
          )}
        </p>
      )}
      {goalPct !== null && (
        <FatGoalRow {...{ today, units, profile, onSetGoal }} />
      )}
      <Disclaimer text={t('weight_screen.fat_note')} />
    </>
  );
}

/** The big number by the direction of the goal, a line under it and at most one message. */
function FatHeadline({
  today,
  units,
  profile,
  online,
  onSetGoal,
  onRemoveGoal,
  goalPct,
  progress: { basis, change, leftKg, message },
  per,
  since,
}: GoalProps &
  Pick<Props, 'online' | 'onRemoveGoal'> & {
    goalPct: number;
    progress: FatProgress;
    per: string;
    /** The day the change starts when it is inside the period. */
    since: string | null;
  }) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const [saving, setSaving] = useState(false);
  const { goal } = profile.profile;
  const target = f.fat01(goalPct);
  const now = f.fat01(basis.fatPct);
  const mass = (kg: number) => `${f.signed(f.shown(kg))}${NB}${f.unit}`;
  // Something is left, even if it rounds to 0.
  const leftShown = leftKg === null ? null : Math.max(f.shown(leftKg), 0.1);
  const left = leftShown === null ? null : `${f.n1(leftShown)}${NB}${f.unit}`;
  const date =
    basis.date.slice(0, 4) === today.slice(0, 4)
      ? f.short(basis.date)
      : f.shortYear(basis.date);

  const [big, side, line] = ((): [string, string, string] => {
    if (basis.source === 'single')
      return [
        now,
        t('weight_screen.fat_when', { when: f.when(basis.date, today) }),
        goal === 'lose' && left
          ? t('weight_screen.fat_goal.rough_left', { pct: target, left })
          : t('weight_screen.fat_goal.rough', { pct: target }),
      ];
    if (goal === 'maintain')
      return [
        now,
        t('weight_screen.fat_goal.of_goal', { pct: target }),
        t('weight_screen.fat_goal.masses', {
          fat: f.weight(basis.fatKg),
          lean: f.weight(basis.leanKg),
        }),
      ];
    if (goal === 'gain') {
      const pcts = { now, pct: target };
      const toGo = left
        ? t('weight_screen.fat_goal.gain_left', { left: `+${left}`, ...pcts })
        : t('weight_screen.fat_goal.gain_now', pcts);
      return change
        ? [
            mass(change.leanMassKg),
            t('weight_screen.fat_goal.gained_lean', {
              fat: mass(change.fatMassKg),
            }),
            toGo,
          ]
        : [now, t('weight_screen.fat_goal.of_goal', { pct: target }), toGo];
    }
    if (!change)
      return [
        now,
        t('weight_screen.fat_goal.of_goal', { pct: target }),
        left ? t('weight_screen.fat_goal.left', { left }) : '',
      ];
    const grew = f.shown(change.fatMassKg) > 0;
    const moved = t(`weight_screen.fat_goal.${grew ? 'grew' : 'lost'}`);
    return [
      f.weight(Math.abs(change.fatMassKg)),
      left
        ? `${moved}${SEP}${t('weight_screen.fat_goal.to_go', { left })}`
        : moved,
      message === 'reached'
        ? t('weight_screen.fat_goal.now', { now })
        : t('weight_screen.fat_goal.path', { now, pct: target }),
    ];
  })();

  return (
    <>
      <div className="weight-card__now">
        <p className="weight-card__big weight-screen__fat-big">
          <b>{big}</b>
          <span>{side}</span>
        </p>
        {line && <p className="weight-card__muted">{line}</p>}
      </div>
      {message === 'reached' && (
        <Banner
          tone="weight"
          title={
            goal === 'gain'
              ? t('weight_screen.fat_goal.reached_lean')
              : t('weight_screen.fat_goal.reached', { pct: target })
          }
          actions={
            <>
              <button type="button" onClick={onSetGoal}>
                {t('weight_screen.fat_goal.new')}
              </button>
              {onRemoveGoal && (
                <button
                  type="button"
                  // Not disabled: a failed save or a lost network keeps the focus here.
                  aria-disabled={!online || saving || undefined}
                  aria-busy={saving || undefined}
                  onClick={() => {
                    if (!online || saving) return;
                    setSaving(true);
                    void onRemoveGoal().finally(() => setSaving(false));
                  }}
                >
                  {t('weight_screen.fat_goal.remove')}
                </button>
              )}
            </>
          }
        >
          {t('weight_screen.fat_goal.by_trend')}
        </Banner>
      )}
      {change && message === 'lean_loss' && (
        <Banner title={t('weight_screen.fat_goal.lean_loss_title')}>
          {t(`weight_screen.fat_goal.lean_loss${since ? '_since' : ''}`, {
            weight: mass(change.fatMassKg + change.leanMassKg),
            lean: mass(change.leanMassKg),
            period: per,
            date: since ?? '',
          })}
        </Banner>
      )}
      {change && message === 'fat_gain' && (
        <Banner title={t('weight_screen.fat_goal.fat_gain_title')}>
          {t(`weight_screen.fat_goal.fat_gain${since ? '_since' : ''}`, {
            fat: mass(change.fatMassKg),
            lean: mass(change.leanMassKg),
            period: per,
            date: since ?? '',
          })}
        </Banner>
      )}
      {message === 'stale' && (
        <Banner title={t('weight_screen.fat_goal.stale_title', { date })}>
          {t('weight_screen.fat_goal.stale')}
        </Banner>
      )}
    </>
  );
}

/** «Goal: 15% body fat · 76 kg», «Edit» opens the profile. */
function FatGoalRow({ today, units, profile, onSetGoal }: GoalProps) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const kg = goalTarget(profile, today);
  return (
    <p className="weight-card__goal weight-screen__fat-goal">
      <Target aria-hidden="true" />
      <span>
        {t('weight_screen.fat_goal.row', {
          pct: f.fat01(fatGoal(profile, today)!),
        })}
        {kg !== null && `${SEP}${f.n01(f.shown(kg))}${NB}${f.unit}`}
      </span>
      <button type="button" className="weight-card__link" onClick={onSetGoal}>
        {t('weight_screen.edit')}
      </button>
    </p>
  );
}

/** The tab with a goal but no body fat readings yet: where to get them (C8, OCT-1223 T). */
export function FatEmpty({
  onAdd,
  onHealth,
  ...goal
}: GoalProps & {
  onAdd: () => void;
  /** Only in the app: opens the Health screen. */
  onHealth?: () => void;
}) {
  const { t } = useT();
  return (
    <>
      <ScreenState
        icon={<Weight />}
        title={t('weight_screen.fat_goal.empty_title')}
        action={
          <>
            <Button variant="tonal" onClick={onAdd}>
              {t('weight_screen.fat_goal.empty_add')}
            </Button>
            {onHealth && (
              <Button variant="plain" onClick={onHealth}>
                {t(healthKey('intro_title'))}
              </Button>
            )}
          </>
        }
      >
        {t(
          onHealth
            ? 'weight_screen.fat_goal.empty_body_app'
            : 'weight_screen.fat_goal.empty_body',
        )}
      </ScreenState>
      <FatGoalRow {...goal} />
    </>
  );
}
