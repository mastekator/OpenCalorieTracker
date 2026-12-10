import { useId, type ReactNode } from 'react';
import type {
  Likelihood,
  ReportDataV2,
  ReviewTextV2,
  Units,
} from '@oct/shared';
import { ArrowRight, Check, Scale, Target, TriangleAlert } from 'lucide-react';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { capital } from './format';
import { reasonTitle, templateReview, useReviewFormat } from './templateReview';
import '../week/WeekCards.css';
import './WeightWhyCard.css';

type Props = {
  data: ReportDataV2;
  /** The AI's text; null: the templates speak. */
  text: ReviewTextV2 | null;
  units: Units;
  /** A saved report without weight says so; the draft names the setting. */
  saved?: boolean;
  onEnableWeight: () => void;
  enableDisabled?: boolean;
  onOpenWeight: () => void;
  onSetGoal: () => void;
};

const BARS: Record<Likelihood, number> = { high: 3, medium: 2, low: 1 };
/** A pace this slow reads as «stalled», the tolerance of `weightVerdict`; kg a week. */
const STALLED = 0.1;

/** Plausibility as a word and three bars, never by colour alone. */
function LikelihoodMark({ value }: { value: Likelihood }) {
  const { t } = useT();
  return (
    <span className={`weight-why__likely weight-why__likely--${BARS[value]}`}>
      <span className="weight-why__bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {t(`report.why.${value}`)}
    </span>
  );
}

/** Two bars on one scale; the sign is in the numbers. */
function Compare({
  rows,
  signed,
}: {
  rows: { label: string; kg: number }[];
  signed: (kg: number) => string;
}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.kg)));
  return (
    <dl className="weight-why__compare">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            <span className="weight-why__track" aria-hidden="true">
              <i
                style={{ width: `${max ? (Math.abs(r.kg) / max) * 100 : 0}%` }}
              />
            </span>
            {signed(r.kg)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Nothing({
  icon,
  title,
  sub,
  action,
}: {
  icon: ReactNode;
  title: string;
  sub?: string;
  action: ReactNode;
}) {
  return (
    <section className="wcard weight-why weight-why--none">
      {icon}
      <div>
        <h2 className="weight-why__reason-title">{title}</h2>
        {sub && <p className="weight-why__text">{sub}</p>}
        {action}
      </div>
    </section>
  );
}

/** Why the weight moved the way it did (OCT-925 §2). */
export function WeightWhyCard({
  data,
  text,
  units,
  saved,
  onEnableWeight,
  enableDisabled,
  onOpenWeight,
  onSetGoal,
}: Props) {
  const { t } = useT();
  const titleId = useId();
  const f = useReviewFormat(units);
  const { weightBlock: block, weight } = data;

  if (block.verdict === 'none') {
    if (block.why === 'no_profile')
      return (
        <Nothing
          icon={<Target aria-hidden="true" />}
          title={t('report.why.no_goal')}
          action={
            <Button variant="plain" small onClick={onSetGoal}>
              {t('report.why.set_goal')}
            </Button>
          }
        />
      );
    const off = block.why === 'off';
    return (
      <Nothing
        icon={<Scale aria-hidden="true" />}
        title={t('report.why.no_data')}
        sub={
          off
            ? t(saved ? 'report.why.off_saved' : 'report.why.off')
            : t('report.why.few', { count: weight?.count ?? 0 })
        }
        action={
          off ? (
            <Button
              variant="plain"
              small
              onClick={onEnableWeight}
              disabled={enableDisabled}
            >
              {t('report.why.enable')}
            </Button>
          ) : (
            <Button variant="plain" small onClick={onOpenWeight}>
              {t('report.why.log')}
            </Button>
          )
        }
      />
    );
  }

  const change = weight?.change ?? 0;
  const perWeek = weight?.perWeek ?? 0;
  if (block.verdict === 'faster') {
    const gain = weight?.goal === 'gain';
    return (
      <section
        className="wcard weight-why weight-why--warn"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="weight-why__title">
          <TriangleAlert aria-hidden="true" />
          {t(gain ? 'report.why.fast_gain' : 'report.why.fast_lose')}
        </h2>
        <p className="weight-why__text">
          {[
            t('report.why.fast_change', { change: f.signed(change) }),
            weight?.fastWarn && t('report.why.fast_percent'),
            t(gain ? 'report.why.fast_gain_text' : 'report.why.fast_lose_text'),
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      </section>
    );
  }

  const ai = text?.weight;
  const template = templateReview(data, f).weight!.items;
  const maintain = weight?.goal === 'maintain';
  const onPlan = block.verdict === 'on_plan';
  const title = onPlan
    ? t(maintain ? 'report.why.holds' : 'report.why.helped')
    : block.verdict === 'against'
      ? t('report.why.against')
      : t(
          Math.abs(perWeek) < STALLED
            ? 'report.why.stalled'
            : 'report.why.slower',
        );
  // The planned change over the same span as the trend's.
  const planned =
    weight?.planKgPerWeek && perWeek
      ? (weight.planKgPerWeek * change) / perWeek
      : null;
  const expected = onPlan
    ? planned !== null && { label: t('report.why.plan'), kg: planned }
    : weight?.diary
      ? { label: t('report.why.from_kcal'), kg: weight.diary.expectedKg }
      : planned !== null && { label: t('report.why.plan'), kg: planned };

  return (
    <section className="wcard weight-why" aria-labelledby={titleId}>
      <h2 id={titleId} className="weight-why__title">
        <i className="weight-why__dot" aria-hidden="true" />
        {title}
      </h2>
      {expected && (
        <Compare
          rows={[expected, { label: t('report.why.by_trend'), kg: change }]}
          signed={f.signed}
        />
      )}
      {block.verdict === 'on_plan' ? (
        <ul className="weight-why__list">
          {(ai?.items.length ? ai.items : template).map((it, i) => (
            <li key={i} className="weight-why__good">
              <span className="weight-why__check" aria-hidden="true">
                <Check />
              </span>
              <span>
                {it.text}
                {'days' in it.ref && (
                  <small className="weight-why__own">
                    {' · '}
                    {t('report.why.own')}
                  </small>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="weight-why__list">
          {block.reasons.map((r, i) => (
            <li key={r.id} className="weight-why__reason">
              <h3 className="weight-why__reason-title">{reasonTitle(r, f)}</h3>
              <LikelihoodMark value={r.likelihood} />
              <p className="weight-why__text">
                {ai?.items.find(
                  (it) => 'finding' in it.ref && it.ref.finding === r.id,
                )?.text ?? template[i]!.text}
              </p>
            </li>
          ))}
          {/* Reasons the AI added itself: the code has no title for them. */}
          {ai?.items
            .filter(
              ({ ref }) =>
                'days' in ref ||
                !block.reasons.some((r) => r.id === ref.finding),
            )
            .map((it, i) => (
              <li key={`own-${i}`} className="weight-why__reason">
                <h3 className="weight-why__reason-title weight-why__reason-title--own">
                  {capital(t('report.why.own'))}
                </h3>
                <LikelihoodMark value={it.likelihood} />
                <p className="weight-why__text">{it.text}</p>
              </li>
            ))}
        </ul>
      )}
      {'reasons' in block && !block.reasons.length && !ai?.items.length && (
        <p className="weight-why__text">{t('report.why.no_reasons')}</p>
      )}
      {ai?.step && (
        <p className="weight-why__step">
          <strong>
            <ArrowRight aria-hidden="true" />
            {t('report.why.step')}
          </strong>
          <span>{ai.step}</span>
        </p>
      )}
    </section>
  );
}
