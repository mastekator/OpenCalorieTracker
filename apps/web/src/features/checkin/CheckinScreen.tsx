import { useEffect, useState, type ReactNode } from 'react';
import {
  Check,
  Clock,
  Flag,
  Info,
  SlidersHorizontal,
  TriangleAlert,
  WifiOff,
} from 'lucide-react';
import { Redirect, useLocation } from 'wouter';
import {
  addDays,
  EXPENDITURE_RULES,
  nextCheckinDay,
  weightFromKg,
  weightWindow,
  type ActivityResult,
  type NormSuggestion,
  type Profile,
  type Units,
  type WeekCheckin,
  type Weighing,
} from '@oct/shared';
import { healthKey } from '../../native/health';
import { useSession } from '../../app/SessionContext';
import {
  useDb,
  useNorm,
  useProfile,
  useSettings,
  useWeighings,
} from '../../data/DataContext';
import { patchSettings, putWeighing, deleteWeighing } from '../../data/outbox';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToday } from '../diary/useToday';
import { reportPath } from '../report/period';
import { HowItWorksSheet } from '../weight/BurnCard';
import { activityStep } from '../report/templateReview';
import { StepNote } from '../report/WeightWhyCard';
import { NB, nbRange, useWeightFormat } from '../weight/format';
import {
  canSwitchToMaintenance,
  maintenancePlan,
} from '../profile/goalReached';
import { useNormActions } from '../weight/NormOffer';
import { GOAL_PATH } from '../profile/goalPath';
import { OfferActs, OfferNote, OfferPair } from '../weight/OfferCard';
import { WeighInSheet } from '../weight/WeighInSheet';
import '../weight/BurnCard.css';
import '../weight/OfferCard.css';
import { ExplainNote, useCheckinExplain } from './CheckinExplain';
import { useWeekCheckin } from './useWeekCheckin';
import './CheckinScreen.css';
import { SEP } from '../../i18n/translate';

/** The weekly check-in (ADR-0057 §4): opened from «Weight», so it lives under it. */
export const CHECKIN_PATH = '/weight/checkin';

const MINUS = '−';
const { window: WINDOW } = EXPENDITURE_RULES;

type ViewProps = {
  c: WeekCheckin;
  today: string;
  /** The whole history, for the pace's «How it works». */
  weighings: readonly Weighing[];
  normKcal: number | null;
  /** `manual.adaptiveAt` and `normSnoozedUntil`: which answer was given (AC-3.4). */
  adaptiveAt: string | null | undefined;
  snoozedUntil: string | null | undefined;
  units: Units;
  online: boolean;
  onApply: (s: NormSuggestion) => void;
  onKeep: () => void;
  /** The target «Switch to maintenance» would set, and whether it is from expenditure (E-10). */
  maintenance: { kcal: number; burn: boolean } | null;
  /** The switch was made this week: «You’re on maintenance» (OCT-895). */
  maintained: boolean;
  /** Absent for a target typed by hand: no «Switch to maintenance» then (AC-9.12). */
  onMaintain?: () => void;
  /** «Continue as is» for this goal weight (E-11). */
  onContinue: (targetKg: number) => void;
  onLogWeight: () => void;
  /** The profile at «Goal». */
  onSetGoal: () => void;
  /** The activity level in the profile, named in «How it works». */
  activityLevel?: Profile['activity'];
  /** The profile from its top: a target, the activity level. */
  onProfile: () => void;
  onReport: () => void;
  /** The AI explanation under the conclusion (OCT-923); absent without AI. */
  explain?: ReactNode;
  /** The explanation words the step about activity itself (AC-4.12). */
  stepTold?: boolean;
};

type Calc = [label: string, value: string, sub?: string, sum?: boolean];
type How = 'week' | 'activity' | 'weight' | 'pace' | 'burn';

/** The check-in screen from `weekCheckin` (OCT-895): the fact rows, the conclusion, the report. */
export function CheckinView({
  c,
  today,
  weighings,
  normKcal,
  adaptiveAt,
  snoozedUntil,
  units,
  online,
  onApply,
  onKeep,
  maintenance,
  maintained,
  onMaintain,
  onContinue,
  onLogWeight,
  onSetGoal,
  onProfile,
  onReport,
  explain,
  stepTold,
  activityLevel,
}: ViewProps) {
  const { t, num, locale } = useT();
  const f = useWeightFormat(units);
  const [how, setHow] = useState<How | null>(null);
  const dates = (options: Intl.DateTimeFormatOptions) => {
    const d = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    const at = (s: string) => new Date(`${s}T00:00:00Z`);
    return {
      one: (s: string) => d.format(at(s)).replaceAll(' ', NB),
      range: (a: string, b: string) => nbRange(d.formatRange(at(a), at(b))),
    };
  };
  const long = dates({ day: 'numeric', month: 'long' });
  const short = dates({ day: 'numeric', month: 'short' });
  const kcal = (n: number) => t('adaptive.kcal', { n: num(Math.round(n)) });
  // Pace and plan read «−0.25»: two decimals, unlike a weighing.
  const n2f = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
  const n2 = (kg: number) => {
    const v = Math.round(weightFromKg(kg, units) * 100) / 100;
    return `${v > 0 ? '+' : v < 0 ? MINUS : ''}${n2f.format(Math.abs(v))}`;
  };
  const kg2 = (kg: number) => `${n2(kg)}${NB}${f.unit}`;
  const kg1 = (kg: number) => `${f.signed(f.shown(kg))}${NB}${f.unit}`;
  const vsNorm = (d: number) => {
    const n = Math.abs(Math.round(d));
    return n === 0
      ? t('checkin.same')
      : t(d > 0 ? 'checkin.above' : 'checkin.below', { n: num(n) });
  };
  const need = (x: {
    weighingsNeeded: number;
    mealDaysNeeded?: number;
    tooClose: boolean;
    readyOn: string;
  }) =>
    x.weighingsNeeded
      ? t('adaptive.few_weight', { count: x.weighingsNeeded })
      : x.mealDaysNeeded
        ? t('adaptive.few_food', { count: x.mealDaysNeeded })
        : x.tooClose
          ? t('adaptive.few_spread', { date: f.short(x.readyOn) })
          : t('adaptive.few_date', { date: f.short(x.readyOn) });

  const row = (
    key: How,
    label: string,
    value: string,
    sub: string,
    o: {
      plain?: boolean;
      text?: boolean;
      badge?: string;
      action?: ReactNode;
      after?: ReactNode;
    } = {},
  ) => (
    <ListRow
      key={key}
      onClick={o.plain ? undefined : () => setHow(key)}
      description={sub || undefined}
      value={o.plain ? undefined : <Info className="checkin__i" />}
      chevron={false}
      action={o.action}
      after={o.after}
    >
      <span className="checkin__l">{label}</span>
      <span
        className={`checkin__v${o.plain || o.text ? ' checkin__v--txt' : ''}`}
      >
        {value}
        {o.badge && <Badge>{o.badge}</Badge>}
      </span>
    </ListRow>
  );
  const act = (label: string, onClick: () => void) => (
    <Button variant="plain" small onClick={onClick}>
      {label}
    </Button>
  );

  const { week, activity, weight, pace, expenditure: e, conclusion: con } = c;
  const avg = week.average?.kcal ?? 0;
  const days = week.daysWithMeals;
  // Above usual or below it, kcal; null while either is unknown.
  const vsUsual =
    activity && activity.averageKcal !== null && activity.usualKcal !== null
      ? activity.averageKcal - activity.usualKcal
      : null;
  const activityRow = ({
    level,
    days: counted,
    averageKcal,
    step,
  }: ActivityResult) => {
    const than = num(Math.abs(vsUsual ?? 0));
    const compared = {
      few: t('checkin.act_few_days', { count: counted }),
      gap: t('checkin.act_gap'),
      dropped: t('checkin.act_below', { n: than }),
      above: t('checkin.act_above', { n: than }),
      profile_low: t('checkin.act_under_profile'),
      usual: t('checkin.act_usual'),
      no_baseline: '',
    }[level];
    return row(
      'activity',
      t('checkin.act'),
      averageKcal === null
        ? t('checkin.act_few')
        : t('checkin.week_avg', { kcal: num(averageKcal) }),
      [
        compared,
        level !== 'few' &&
          level !== 'gap' &&
          t('checkin.week_partial', { count: counted }),
      ]
        .filter(Boolean)
        .join(SEP),
      {
        text: averageKcal === null,
        after: step && (!stepTold || level === 'profile_low') && (
          <div className="checkin__step">
            {!stepTold && (
              <StepNote>{activityStep(step, { t, num, locale })!}</StepNote>
            )}
            {level === 'profile_low' && act(t('checkin.act_check'), onProfile)}
          </div>
        ),
      },
    );
  };
  const reached = con?.kind === 'goal_reached';
  const rows = [
    days
      ? row(
          'week',
          t('checkin.week'),
          t('checkin.week_avg', { kcal: num(Math.round(avg)) }),
          [
            t(days < 4 ? 'checkin.week_partial' : 'checkin.week_days', {
              count: days,
            }),
            normKcal !== null && vsNorm(avg - normKcal),
          ]
            .filter(Boolean)
            .join(SEP),
        )
      : row('week', t('checkin.week'), t('checkin.week_none'), '', {
          plain: true,
        }),
    activity && activityRow(activity),
    weight.status === 'ok'
      ? row(
          'weight',
          t('checkin.weight'),
          t('checkin.weight_delta', { delta: kg1(weight.changeKg) }),
          t('checkin.weight_trend', {
            from: f.n1(f.shown(weight.startKg)),
            to: f.n1(f.shown(weight.endKg)),
            unit: f.unit,
            count: weight.count,
          }),
        )
      : weight.count
        ? row('weight', t('checkin.weight'), t('adaptive.few'), '', {
            plain: true,
          })
        : row('weight', t('checkin.weight'), t('checkin.weight_none'), '', {
            plain: true,
            action: act(t('checkin.weight_log'), onLogWeight),
          }),
    pace.status === 'ok'
      ? row(
          'pace',
          t('checkin.pace'),
          t('checkin.per_week', { v: kg2(pace.kgPerWeek) }),
          pace.planKgPerWeek === null
            ? t('checkin.pace_no_goal')
            : pace.planKgPerWeek === 0
              ? t('checkin.pace_maintain')
              : reached
                ? t('checkin.pace_reached', { v: f.weight(con.targetKg) })
                : [
                    t('checkin.pace_plan', { v: kg2(pace.planKgPerWeek) }),
                    pace.toGoalKg !== null &&
                      t('checkin.pace_left', {
                        v: f.weight(Math.abs(pace.toGoalKg)),
                      }),
                  ]
                    .filter(Boolean)
                    .join(SEP),
          {
            badge: pace.verdict
              ? capital(t(`report.weight.verdict.${pace.verdict}`))
              : undefined,
            action:
              pace.planKgPerWeek === null
                ? act(t('checkin.pace_set_goal'), onSetGoal)
                : undefined,
          },
        )
      : row('pace', t('checkin.pace'), t('adaptive.few'), need(pace), {
          plain: true,
        }),
    e.status === 'ok'
      ? row(
          'burn',
          t('adaptive.title'),
          t('checkin.burn_value', { kcal: num(e.kcal) }),
          [
            t('checkin.burn_window', { days: WINDOW }),
            normKcal !== null && vsNorm(e.kcal - normKcal),
          ]
            .filter(Boolean)
            .join(SEP),
        )
      : e.status === 'implausible'
        ? row(
            'burn',
            t('adaptive.title'),
            t('checkin.odd'),
            t('checkin.odd_sub'),
            {
              plain: true,
            },
          )
        : row('burn', t('adaptive.title'), t('adaptive.few'), need(e), {
            plain: true,
          }),
  ];

  // The conclusion; an answer stays on the screen until the next check-in (OCT-895).
  const thisMonday = addDays(c.to, 1);
  const kept =
    con?.kind === 'suggestion' &&
    con.answered &&
    !!snoozedUntil &&
    today < snoozedUntil;
  const applied =
    !reached &&
    normKcal !== null &&
    !kept &&
    ((!!adaptiveAt && adaptiveAt >= thisMonday) ||
      (con?.kind === 'suggestion' && con.answered));
  let verdict: [icon: ReactNode, title: string, body: ReactNode];
  if (maintained && normKcal !== null)
    verdict = [
      <Check key="i" />,
      t('checkin.maint'),
      <p className="offer__p">
        {t('checkin.maint_body', { n: num(normKcal) })}
      </p>,
    ];
  else if (reached) {
    const trendKg =
      pace.status === 'ok' && pace.toGoalKg !== null
        ? con.targetKg - pace.toGoalKg
        : con.targetKg;
    verdict = [
      <Flag key="i" />,
      t('checkin.goal'),
      <>
        <p className="offer__p">
          {t('checkin.goal_body', {
            weight: f.weight(trendKg),
            goal: f.weight(con.targetKg),
          })}
        </p>
        {maintenance && onMaintain && (
          <p className="offer__note">
            <Info aria-hidden="true" />
            <span>
              {t(
                maintenance.burn
                  ? 'checkin.goal_note_burn'
                  : 'checkin.goal_note_formula',
                { n: num(maintenance.kcal) },
              )}
            </span>
          </p>
        )}
        <div className="offer__acts checkin__acts">
          {onMaintain && (
            <Button
              small
              disabled={!online || !maintenance}
              onClick={onMaintain}
            >
              {t('checkin.goal_maintain')}
            </Button>
          )}
          <Button
            variant="plain"
            small
            onClick={() => onContinue(con.targetKg)}
          >
            {t('checkin.goal_keep')}
          </Button>
          {!online && onMaintain && (
            <span className="offer__off">
              <WifiOff aria-hidden="true" />
              {t('adaptive.need_net')}
            </span>
          )}
        </div>
      </>,
    ];
  } else if (applied)
    verdict = [
      <Check key="i" />,
      t('adaptive.applied', { n: num(normKcal) }),
      <p className="offer__p">
        {t('checkin.applied_body', {
          date: long.one(adaptiveAt ?? today),
          next: long.one(nextCheckinDay(today)),
        })}
      </p>,
    ];
  else if (kept)
    verdict = [
      <Check key="i" />,
      t('checkin.kept', { n: num(normKcal!) }),
      <p className="offer__p">
        {t('checkin.kept_body', { next: long.one(snoozedUntil!) })}
      </p>,
    ];
  else if (!con || normKcal === null)
    verdict = [
      <SlidersHorizontal key="i" />,
      t('checkin.no_target'),
      <>
        <p className="offer__p">{t('checkin.no_target_body')}</p>
        <div className="offer__acts">
          <Button small onClick={onProfile}>
            {t('checkin.set_target')}
          </Button>
        </div>
      </>,
    ];
  else if (con.kind === 'suggestion' && e.status === 'ok')
    verdict = [
      <SlidersHorizontal key="i" />,
      t('checkin.offer'),
      <>
        <OfferPair suggestion={con.suggestion} currentKcal={normKcal} />
        <p className="offer__p">
          {t(
            con.suggestion.kcal > normKcal
              ? 'checkin.why_up'
              : 'checkin.why_down',
            { kcal: num(e.kcal) },
          )}
        </p>
        <OfferNote suggestion={con.suggestion} />
        <OfferActs
          online={online}
          onApply={() => onApply(con.suggestion)}
          onLater={onKeep}
        />
      </>,
    ];
  else if (con.kind === 'norm_fits' && e.status === 'ok') {
    const d = e.kcal - normKcal;
    verdict = [
      <Check key="i" />,
      t('checkin.fits'),
      <p className="offer__p">
        {t(
          Math.abs(d) < 50
            ? 'checkin.fits_same'
            : d > 0
              ? 'checkin.fits_deficit'
              : 'checkin.fits_surplus',
          { kcal: num(e.kcal), target: num(normKcal) },
        )}
      </p>,
    ];
  } else if (e.status === 'implausible')
    verdict = [
      <TriangleAlert key="i" />,
      t('checkin.no_verdict'),
      <p className="offer__p">{t('checkin.no_verdict_body')}</p>,
    ];
  else {
    const conds =
      e.status === 'insufficient'
        ? [
            e.weighingsNeeded &&
              t('adaptive.few_weight', { count: e.weighingsNeeded }),
            e.mealDaysNeeded &&
              t('adaptive.few_food', { count: e.mealDaysNeeded }),
            !e.weighingsNeeded &&
              !e.mealDaysNeeded &&
              need({ ...e, mealDaysNeeded: 0 }),
          ].filter((x): x is string => !!x)
        : [];
    verdict = [
      <Clock key="i" />,
      t('checkin.few'),
      <>
        <p className="offer__p">{t('checkin.few_body')}</p>
        <ul className="burn__conds">
          {conds.map((text) => (
            <li key={text} className="burn__cond">
              <span className="burn__mark" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </>,
    ];
  }

  let calc: { rows: Calc[]; note: string } | null = null;
  if (how === 'week')
    calc = {
      rows: [
        [
          t('checkin.how_days'),
          t('checkin.how_days_v', { k: days }),
          short.range(c.from, c.to),
        ],
        [t('checkin.how_eaten'), kcal(week.eaten.kcal)],
        [
          t('checkin.how_avg'),
          kcal(avg),
          `${num(Math.round(week.eaten.kcal))} ÷ ${days}`,
          true,
        ],
        ...(normKcal === null
          ? []
          : [
              [
                t('checkin.how_target'),
                kcal(normKcal),
                Math.round(avg - normKcal) === 0
                  ? t('checkin.same')
                  : t(
                      avg > normKcal
                        ? 'checkin.how_target_above'
                        : 'checkin.how_target_below',
                      { n: num(Math.abs(Math.round(avg - normKcal))) },
                    ),
              ] as Calc,
            ]),
      ],
      note: t('checkin.how_week_note'),
    };
  else if (how === 'activity' && activity) {
    const { days: counted, averageKcal, usualKcal, profileKcal } = activity;
    calc = {
      rows: [
        [
          t('checkin.act_how_avg'),
          averageKcal === null ? '—' : kcal(averageKcal),
          t('checkin.act_how_avg_sub', { count: counted }),
        ],
        usualKcal === null
          ? [
              t('checkin.act_how_usual'),
              t('checkin.act_how_none'),
              t('checkin.act_how_none_sub'),
            ]
          : [
              t('checkin.act_how_usual'),
              kcal(usualKcal),
              t('checkin.act_how_usual_sub', { count: activity.usualDays }),
            ],
        ...(profileKcal === null
          ? []
          : [
              [
                t('checkin.act_how_profile'),
                `≈${NB}${kcal(profileKcal)}`,
                activityLevel &&
                  t('checkin.act_how_profile_sub', {
                    level: t(`activity.${activityLevel}.name`),
                  }),
              ] as Calc,
            ]),
        ...(vsUsual === null
          ? []
          : [
              [
                t('checkin.act_how_diff'),
                `${vsUsual > 0 ? '+' : vsUsual < 0 ? MINUS : ''}${kcal(Math.abs(vsUsual))}`,
                '',
                true,
              ] as Calc,
            ]),
      ],
      note: `${t(healthKey('activity_how'))} ${t('checkin.act_how_norm')}`,
    };
  } else if (how === 'weight' && weight.status === 'ok')
    calc = {
      rows: [
        [
          t('checkin.how_trend_on', {
            date: f.short(weight.startedOn ?? c.from),
          }),
          f.weight(weight.startKg),
        ],
        [
          t('checkin.how_trend_on', { date: f.short(c.to) }),
          f.weight(weight.endKg),
        ],
        [
          t('checkin.how_change'),
          kg1(weight.changeKg),
          t('checkin.how_weighings', { count: weight.count }),
          true,
        ],
      ],
      note: t('checkin.how_weight_note'),
    };
  else if (how === 'pace' && pace.status === 'ok') {
    const w = weightWindow(weighings, today);
    const trendKg = w.status === 'ok' ? w.trendKg : 0;
    const change = pace.kgPerWeek * 3;
    const plan = pace.planKgPerWeek;
    calc = {
      rows: [
        [
          t('checkin.how_trend21'),
          kg1(change),
          `${short.range(addDays(today, -WINDOW), addDays(today, -1))}: ${f.n1(f.shown(trendKg - change))} → ${f.n1(f.shown(trendKg))}${NB}${f.unit}`,
        ],
        [
          t('checkin.how_pace'),
          t('checkin.per_week', { v: kg2(pace.kgPerWeek) }),
          t('checkin.how_pace_sub', {
            v: `${f.n1(f.shown(Math.abs(change)))}${NB}${f.unit}`,
          }),
          true,
        ],
        ...(plan === null
          ? []
          : [
              [
                t('checkin.how_plan'),
                plan === 0
                  ? t('checkin.pace_maintain')
                  : t('checkin.per_week', { v: kg2(plan) }),
                plan === 0
                  ? ''
                  : t('checkin.how_plan_sub', {
                      a: n2(plan * 0.75),
                      b: n2(plan * 1.25),
                    }),
              ] as Calc,
            ]),
        ...(pace.toGoalKg === null || plan === 0
          ? []
          : [
              [
                t('checkin.how_to_goal'),
                f.weight(Math.abs(pace.toGoalKg)),
                t('checkin.how_to_goal_sub', {
                  w: f.n1(f.shown(trendKg)),
                  g: f.n1(f.shown(trendKg + pace.toGoalKg)),
                }),
              ] as Calc,
            ]),
      ],
      note: t('checkin.how_pace_note'),
    };
  }

  return (
    <div className="checkin">
      <div>
        <p className="checkin__dates">{long.range(c.from, c.to)}</p>
        {!online && (
          <p className="checkin__off">
            <WifiOff aria-hidden="true" />
            <span>{t('checkin.offline')}</span>
          </p>
        )}
      </div>
      <List>{rows}</List>
      <section className="offer" aria-label={t('checkin.verdict')}>
        <p className="offer__cap">{t('checkin.verdict')}</p>
        <h2 className="checkin__t">
          {verdict[0]}
          <span>{verdict[1]}</span>
        </h2>
        {verdict[2]}
      </section>
      {explain}
      <List>
        <ListRow onClick={onReport}>{t('checkin.report')}</ListRow>
      </List>
      <Disclaimer text={t('adaptive.disclaimer')} />
      <Sheet
        open={calc !== null}
        onClose={() => setHow(null)}
        title={t('adaptive.how')}
      >
        {calc && (
          <div className="burn-how">
            <ol className="burn-how__calc">
              {calc.rows.map(([label, value, sub, sum]) => (
                <li key={label} className={sum ? 'burn-how__sum' : undefined}>
                  <span>{label}</span>
                  <b>{value}</b>
                  {sub && <small>{sub}</small>}
                </li>
              ))}
            </ol>
            <p className="burn-how__note">
              <Info aria-hidden="true" />
              <span>{calc.note}</span>
            </p>
          </div>
        )}
      </Sheet>
      {e.status === 'ok' && (
        <HowItWorksSheet
          open={how === 'burn'}
          onClose={() => setHow(null)}
          expenditure={e}
          units={units}
        />
      )}
    </div>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The check-in with its AI explanation: a step told there is not repeated in the row. */
function ExplainedCheckin({
  sex,
  ...props
}: Omit<ViewProps, 'explain' | 'stepTold'> & { sex: Profile['sex'] }) {
  const state = useCheckinExplain({ ...props, sex });
  return (
    <CheckinView
      {...props}
      explain={state && <ExplainNote state={state} />}
      stepTold={state?.kind === 'text' && !!state.text.move}
    />
  );
}

/** `/weight/checkin`: the local copy only, so it works offline (ADR-0057 §4). */
export function CheckinScreen() {
  const today = useToday();
  const db = useDb();
  const online = useOnline();
  const [, navigate] = useLocation();
  const { user } = useSession();
  const settings = useSettings();
  const profile = useProfile();
  const weighings = useWeighings();
  const norm = useNorm(today);
  const { apply, keep, maintain, keepGoal } = useNormActions(today);
  const [logging, setLogging] = useState(false);
  // Without expenditure the switch leaves no date behind, so this session remembers it.
  const [switched, setSwitched] = useState(false);
  const c = useWeekCheckin(today);
  const from = c?.from;
  // Once per week: the Today card is gone after the screen was opened (ADR-0057 §3).
  useEffect(() => {
    if (from && settings?.checkinSeenWeek !== from)
      void patchSettings(db, { checkinSeenWeek: from });
  }, [from]);

  if (c === null) return <Redirect to="/weight" replace />; // under 18 (E-7)
  if (!c || !profile || !weighings || !settings) return null;
  const units = settings.units ?? user?.units ?? 'metric';
  const plan = maintenancePlan(profile.profile, c.expenditure, today);
  const adaptiveAt = profile.manual?.adaptiveAt;
  const maintained =
    profile.profile.goal === 'maintain' &&
    (switched || (!!adaptiveAt && adaptiveAt > c.to));
  return (
    <>
      <ExplainedCheckin
        sex={profile.profile.sex}
        c={c}
        today={today}
        weighings={weighings}
        normKcal={norm?.kcal ?? null}
        adaptiveAt={adaptiveAt}
        snoozedUntil={settings.normSnoozedUntil}
        units={units}
        online={online}
        onApply={apply}
        onKeep={keep}
        maintenance={
          plan && {
            kcal: plan.kcal,
            burn: plan.suggestion !== null,
          }
        }
        maintained={maintained}
        onMaintain={
          canSwitchToMaintenance(profile.manual)
            ? () => {
                setSwitched(true);
                if (plan) void maintain(plan);
              }
            : undefined
        }
        onContinue={keepGoal}
        onLogWeight={() => setLogging(true)}
        onSetGoal={() => navigate(GOAL_PATH)}
        activityLevel={profile.profile.activity}
        onProfile={() => navigate('/profile')}
        onReport={() => navigate(reportPath(c.from, c.to))}
      />
      <WeighInSheet
        open={logging}
        onClose={() => setLogging(false)}
        today={today}
        units={units}
        weighings={weighings}
        profile={profile}
        onPut={(date, kg, fat) => putWeighing(db, date, kg, fat)}
        onDelete={(date) => deleteWeighing(db, date)}
      />
    </>
  );
}
