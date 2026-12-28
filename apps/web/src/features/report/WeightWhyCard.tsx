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
import { useReviewFormat } from './templateReview';
import { useWeightGap } from './useWeightGap';
import { weightWhy } from './weightWhy';
import '../week/WeekCards.css';
import './WeightWhyCard.css';
import { SEP } from '../../i18n/translate';

type Props = {
  data: ReportDataV2;
  /** The AI's text; null: the templates speak. */
  text: ReviewTextV2 | null;
  units: Units;
  today: string;
  /** A saved report without weight says so; the draft names the setting. */
  saved?: boolean;
  onEnableWeight: () => void;
  /** The saved report has no weight, but it is on by now: create the report again. */
  onRegenerate?: () => void;
  regenerateDisabled?: boolean;
  onOpenWeight: () => void;
  onSetGoal: () => void;
  /** «Fill in profile»: the goal is set, the pace needs the other fields. Also «Check the level». */
  onProfile: () => void;
};

const BARS: Record<Likelihood, number> = { high: 3, medium: 2, low: 1 };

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

/** The next step, in a tinted box. */
export function StepNote({ children }: { children: string }) {
  const { t } = useT();
  return (
    <p className="weight-why__step">
      <strong>
        <ArrowRight aria-hidden="true" />
        {t('report.why.step')}
      </strong>
      <span>{children}</span>
    </p>
  );
}

/** Under a step about movement: the profile's level may be wrong, not the habit (AC-3.8). */
export function LevelLink({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return (
    <div className="weight-why__level">
      <Button variant="plain" small onClick={onClick}>
        {t('checkin.act_check')}
      </Button>
    </div>
  );
}

/** Bars on one scale; the meaning is in the words and numbers. */
export function Compare({
  rows,
  activity,
}: {
  rows: { label: string; value: number; text: string }[];
  /** The last bar takes the colour of burned calories. */
  activity?: boolean;
}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="weight-why__compare-box">
      <dl
        className={`weight-why__compare${activity ? ' weight-why__compare--activity' : ''}`}
      >
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>
              <span className="weight-why__track" aria-hidden="true">
                <i
                  style={{
                    width: `${max ? (Math.abs(r.value) / max) * 100 : 0}%`,
                  }}
                />
              </span>
              {r.text}
            </dd>
          </div>
        ))}
      </dl>
    </div>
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
  today,
  saved,
  onEnableWeight,
  onRegenerate,
  regenerateDisabled,
  onOpenWeight,
  onSetGoal,
  onProfile,
}: Props) {
  const { t } = useT();
  const titleId = useId();
  const f = useReviewFormat(units);
  const gap = useWeightGap(data, units, today);
  const { weightBlock: block } = data;

  if (block.verdict === 'none') {
    // Under 18 there is no pace to compare with, and nothing to fill in.
    if (block.why === 'minor') return null;
    if (block.why === 'no_profile' || block.why === 'no_pace') {
      const noPace = block.why === 'no_pace';
      return (
        <Nothing
          icon={<Target aria-hidden="true" />}
          title={t(noPace ? 'report.why.no_pace' : 'report.why.no_goal')}
          action={
            <Button
              variant="plain"
              small
              onClick={noPace ? onProfile : onSetGoal}
            >
              {t(noPace ? 'report.why.fill_profile' : 'report.why.set_goal')}
            </Button>
          }
        />
      );
    }
    const off = block.why === 'off';
    return (
      <Nothing
        icon={<Scale aria-hidden="true" />}
        title={off ? t('report.why.off_title') : gap.title}
        sub={
          off
            ? t(
                onRegenerate
                  ? 'report.why.on_again'
                  : saved
                    ? 'report.why.off_saved'
                    : 'report.why.off',
              )
            : gap.text
        }
        action={
          off ? (
            <Button
              variant="plain"
              small
              onClick={onRegenerate ?? onEnableWeight}
              disabled={!!onRegenerate && regenerateDisabled}
            >
              {t(onRegenerate ? 'report.ai.regenerate' : 'report.why.enable')}
            </Button>
          ) : (
            gap.running && (
              <Button variant="plain" small onClick={onOpenWeight}>
                {t('report.why.log')}
              </Button>
            )
          )
        }
      />
    );
  }

  const why = weightWhy(data, text, f)!;
  if (why.warn)
    return (
      <section
        className="wcard weight-why weight-why--warn"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="weight-why__title">
          <TriangleAlert aria-hidden="true" />
          {why.title}
        </h2>
        <p className="weight-why__text">{why.text}</p>
      </section>
    );

  return (
    <section className="wcard weight-why" aria-labelledby={titleId}>
      <h2 id={titleId} className="weight-why__title">
        <i className="weight-why__dot" aria-hidden="true" />
        {why.title}
      </h2>
      {why.bars.length > 0 && (
        <Compare
          rows={why.bars.map(({ label, kg }) => ({
            label,
            value: kg,
            text: f.signed(kg),
          }))}
        />
      )}
      <ul className="weight-why__list">
        {why.items.map((it, i) =>
          it.title === null ? (
            <li key={i} className="weight-why__good">
              <span className="weight-why__check" aria-hidden="true">
                <Check />
              </span>
              <span>
                {it.text}
                {it.own && (
                  <small className="weight-why__own">
                    {SEP}
                    {t('report.why.own')}
                  </small>
                )}
              </span>
            </li>
          ) : (
            <li key={i} className="weight-why__reason">
              <h3
                className={`weight-why__reason-title${it.own ? ' weight-why__reason-title--own' : ''}`}
              >
                {it.title}
              </h3>
              {it.likelihood && <LikelihoodMark value={it.likelihood} />}
              <p className="weight-why__text">{it.text}</p>
            </li>
          ),
        )}
      </ul>
      {why.text && <p className="weight-why__text">{why.text}</p>}
      {why.step && <StepNote>{why.step}</StepNote>}
      {why.checkLevel && <LevelLink onClick={onProfile} />}
    </section>
  );
}
