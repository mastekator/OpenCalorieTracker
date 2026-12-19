import { useMemo, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronRight,
  Info,
  TriangleAlert,
  WifiOff,
} from 'lucide-react';
import { Link } from 'wouter';
import {
  actualExpenditure,
  addDays,
  EXPENDITURE_RULES,
  KCAL_PER_KG,
  KG_PER_LB,
  weekOf,
  type DayTotals,
  type Expenditure,
  type Units,
  type Weighing,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { Sheet } from '../../ui/Sheet/Sheet';
import { NB, nbRange, useWeightFormat } from './format';
import './BurnCard.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** Local today, `YYYY-MM-DD`. */
  today: string;
  /** Day totals covering at least the window (the 21 days before today). */
  days: readonly DayTotals[];
  weighings: readonly Weighing[];
  /** Daily kcal norm; null: no norm yet. */
  normKcal: number | null;
  units: Units;
  online: boolean;
  onSetNorm: () => void;
  /** The norm offer, shown under the value when there is one (ADR-0045 §3). */
  offer?: ReactNode;
  /** The weekly check-in screen (ADR-0057 §4); no link without it. */
  checkinHref?: string;
};

const {
  window: WINDOW,
  minMealDays,
  minWeighings,
  plausible,
} = EXPENDITURE_RULES;
/** The usual «3,500 kcal per lb» rule of thumb, from the same energy density as kg. */
const KCAL_PER_LB = Math.round((KCAL_PER_KG * KG_PER_LB) / 100) * 100;
/** Closer than this to the norm reads «matches» (OCT-590). */
const SAME_KCAL = 50;

/** «Nov 1–21»: a date range in the locale's short form. */
const useRange = () => {
  const { locale } = useT();
  const f = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return (from: string, to: string) =>
    nbRange(
      f.formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)),
    );
};

/** «Actual expenditure» on the weight screen (ADR-0045 §1, §4; OCT-590): local data only. */
export function BurnCard({
  today,
  days,
  weighings,
  normKcal,
  units,
  online,
  onSetNorm,
  offer,
  checkinHref,
}: Props) {
  const { t, num } = useT();
  const f = useWeightFormat(units);
  const range = useRange();
  const [how, setHow] = useState(false);
  // Recomputed on any change of the meals, drinks or weighings, backdated ones too (AC-1.6).
  const e = useMemo(
    () => actualExpenditure(days, weighings, today),
    [days, weighings, today],
  );
  let body: ReactNode;
  if (e.status === 'insufficient') {
    const conds: [ok: boolean, text: string, sub?: string][] = [];
    // Weigh-ins, then food days, then the date (OCT-590 mockup).
    if (e.weighingsNeeded)
      conds.push([
        false,
        t('adaptive.few_weight', { count: e.weighingsNeeded }),
        t('adaptive.few_weight_sub', { k: e.weighings, of: minWeighings }),
      ]);
    conds.push(
      e.mealDaysNeeded
        ? [
            false,
            t('adaptive.few_food', { count: e.mealDaysNeeded }),
            t('adaptive.few_food_sub', { k: e.mealDays, of: minMealDays }),
          ]
        : [true, t('adaptive.few_food_ok', { k: e.mealDays, of: WINDOW })],
    );
    const date = f.short(e.readyOn);
    conds.push(
      !e.mealDaysNeeded && !e.weighingsNeeded && e.tooClose
        ? [
            false,
            t('adaptive.few_spread', { date }),
            t('adaptive.few_spread_sub'),
          ]
        : [false, t('adaptive.few_date', { date }), t('adaptive.few_date_sub')],
    );
    body = (
      <>
        <p className="burn__vs">
          <b>{t('adaptive.few')}</b>
          <br />
          <span className="burn__muted">{t('adaptive.few_body')}</span>
        </p>
        <ul className="burn__conds">
          {conds.map(([ok, text, sub]) => (
            <li
              key={text}
              className={ok ? 'burn__cond burn__cond--ok' : 'burn__cond'}
            >
              <span className="burn__mark">
                {ok && <Check aria-hidden="true" />}
              </span>
              <span>
                {text}
                {sub && <span className="burn__sub">{sub}</span>}
              </span>
            </li>
          ))}
        </ul>
      </>
    );
  } else if (e.status === 'implausible') {
    const low = e.kcal < plausible.min;
    body = (
      <p className="burn__odd">
        <TriangleAlert aria-hidden="true" />
        <span>
          {t('adaptive.odd')}
          <span className="burn__sub">
            {low
              ? t('adaptive.odd_low', { n: num(plausible.min) })
              : t('adaptive.odd_high', { n: num(plausible.max) })}
          </span>
        </span>
      </p>
    );
  } else {
    const max = Math.max(e.kcal, normKcal ?? 0);
    const d = normKcal === null ? 0 : e.kcal - normKcal;
    body = (
      <>
        <p className="burn__v">
          <b>
            ≈{NB}
            {num(e.kcal)}
          </b>
          {t('adaptive.value', { days: WINDOW })}
        </p>
        {normKcal === null ? (
          <div className="burn__set">
            <span className="burn__muted">{t('adaptive.no_target')}</span>
            <Button variant="plain" small onClick={onSetNorm}>
              {t('adaptive.set')}
            </Button>
          </div>
        ) : (
          <>
            <div className="burn__cmp" aria-hidden="true">
              <span className="burn__muted">{t('adaptive.bar_burn')}</span>
              <span className="burn__bar">
                <i style={{ width: `${(e.kcal / max) * 100}%` }} />
              </span>
              <span className="burn__n">{num(e.kcal)}</span>
              <span className="burn__muted">{t('adaptive.bar_target')}</span>
              <span className="burn__bar burn__bar--target">
                <i style={{ width: `${(normKcal / max) * 100}%` }} />
              </span>
              <span className="burn__n">{num(normKcal)}</span>
            </div>
            <p className="burn__sr">
              {t('adaptive.bars_sr', {
                burn: num(e.kcal),
                target: num(normKcal),
              })}
            </p>
            <p className="burn__vs">
              {Math.abs(d) < SAME_KCAL
                ? t('adaptive.vs_same')
                : t(d > 0 ? 'adaptive.vs_above' : 'adaptive.vs_below', {
                    n: num(Math.abs(d)),
                  })}
            </p>
          </>
        )}
      </>
    );
  }

  return (
    <section className="burn" aria-label={t('adaptive.title')}>
      <div className="burn__h">
        <h2 className="burn__t">{t('adaptive.title')}</h2>
        {e.status === 'ok' && (
          <button
            type="button"
            className="burn__how"
            onClick={() => setHow(true)}
          >
            {t('adaptive.how')}
            <ChevronRight aria-hidden="true" />
          </button>
        )}
      </div>
      {body}
      {e.status === 'ok' && offer}
      {checkinHref && (
        <Link href={checkinHref} className="burn__link">
          <span>{t('checkin.title')}</span>
          <span>
            {range(
              weekOf(addDays(today, -7)).from,
              weekOf(addDays(today, -7)).to,
            )}
            <ChevronRight aria-hidden="true" />
          </span>
        </Link>
      )}
      <div className="burn__foot">
        {!online && (
          <p className="burn__off">
            <WifiOff aria-hidden="true" />
            {t('adaptive.offline')}
          </p>
        )}
        <p>
          {online && e.status === 'ok' && `${range(e.from, e.to)}${SEP}`}
          {t('adaptive.disclaimer')}
        </p>
      </div>
      {e.status === 'ok' && (
        <HowItWorksSheet
          open={how}
          onClose={() => setHow(false)}
          expenditure={e}
          units={units}
        />
      )}
    </section>
  );
}

/** «How it works»: the formula on the user's numbers (OCT-590 §3b). */
export function HowItWorksSheet({
  open,
  onClose,
  expenditure: e,
  units,
}: {
  open: boolean;
  onClose: () => void;
  expenditure: Extract<Expenditure, { status: 'ok' }>;
  units: Units;
}) {
  const { t, num } = useT();
  const f = useWeightFormat(units);
  const range = useRange();
  const kcal = (n: number) => t('adaptive.kcal', { n: num(n) });
  const ate = Math.round(e.avgKcal);
  const d = e.kcal - ate;
  const rows: [label: string, value: string, sub: string, sum?: boolean][] = [
    [
      t('adaptive.how_ate'),
      kcal(ate),
      t('adaptive.how_ate_sub', {
        k: e.mealDays,
        of: WINDOW,
        range: range(e.from, e.to),
      }),
    ],
    [
      t('adaptive.how_trend'),
      `${f.signed(f.shown(e.trendChangeKg))}${NB}${f.unit}`,
      t('adaptive.how_trend_sub', {
        days: WINDOW,
        a: f.n1(f.shown(e.trendKg - e.trendChangeKg)),
        b: f.n1(f.shown(e.trendKg)),
        unit: f.unit,
      }),
    ],
    [
      t(d >= 0 ? 'adaptive.how_deficit' : 'adaptive.how_surplus'),
      kcal(Math.abs(d)),
      // One unit per sheet: pounds use the per-lb rule, not kg (OCT-622 review).
      t(
        units === 'us'
          ? 'adaptive.how_energy_sub_lb'
          : 'adaptive.how_energy_sub',
        {
          n: f.n1(f.shown(Math.abs(e.trendChangeKg))),
          per: num(units === 'us' ? KCAL_PER_LB : KCAL_PER_KG),
          days: WINDOW,
        },
      ),
    ],
    [
      t('adaptive.how_burn'),
      `≈${NB}${kcal(e.kcal)}`,
      t('adaptive.how_burn_sub', {
        ate: num(ate),
        sign: d >= 0 ? '+' : '−',
        d: num(Math.abs(d)),
      }),
      true,
    ],
  ];
  return (
    <Sheet open={open} onClose={onClose} title={t('adaptive.how')}>
      <div className="burn-how">
        <ol className="burn-how__calc">
          {rows.map(([label, value, sub, sum]) => (
            <li key={label} className={sum ? 'burn-how__sum' : undefined}>
              <span>{label}</span>
              <b>{value}</b>
              <small>{sub}</small>
            </li>
          ))}
        </ol>
        {[
          t('adaptive.how_note'),
          t('adaptive.how_window'),
          t('adaptive.disclaimer'),
        ].map((note) => (
          <p key={note} className="burn-how__note">
            <Info aria-hidden="true" />
            <span>{note}</span>
          </p>
        ))}
      </div>
    </Sheet>
  );
}
