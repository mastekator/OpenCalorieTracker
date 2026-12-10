import { useId, type ReactNode } from 'react';
import type { ReportDataV2, ReviewTextV2, Units } from '@oct/shared';
import { Sparkles } from 'lucide-react';
import { useT } from '../../i18n';
import { ProgressBar } from '../../ui/ProgressBar/ProgressBar';
import { Skeleton } from '../../ui/Skeleton/Skeleton';
import { NB } from '../weight/format';
import { NormInvite } from '../diary/NormInvite';
import { templateReview, useReviewFormat } from './templateReview';
import './TakeawayCard.css';

type Props = {
  data: ReportDataV2;
  /** The AI's text; null: the templates speak. */
  text: ReviewTextV2 | null;
  units: Units;
  /** The AI is writing: the conclusion shimmers, the numbers are here. */
  writing?: boolean;
  onSetNorm: () => void;
};

function Tile({
  value,
  label,
  children,
}: {
  value: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="takeaway__tile">
      <strong>{value}</strong>
      <span>{label}</span>
      {children}
    </div>
  );
}

/** The main conclusion with three numbers (OCT-925 §1). */
export function TakeawayCard({ data, text, units, writing, onSetNorm }: Props) {
  const { t, num } = useT();
  const titleId = useId();
  const f = useReviewFormat(units);
  const { norm } = data;
  const { average, daysWithMeals } = data.summary;
  const inNorm = data.days.filter((d) => d.state === 'in').length;
  const of = (k: number, n: number) =>
    t('report.three.of', { k: num(k), n: num(n) });
  return (
    <section className="takeaway" aria-labelledby={titleId} aria-busy={writing}>
      <h2 id={titleId} className="takeaway__title">
        {(text || writing) && <Sparkles aria-hidden="true" />}
        {t('report.hero')}
      </h2>
      {writing ? (
        <>
          <div className="takeaway__skeleton" aria-hidden="true">
            {['100%', '85%', '55%'].map((w) => (
              <Skeleton key={w} width={w} height="var(--text-body-size)" />
            ))}
          </div>
          <p role="status" className="takeaway__note">
            {t('report.hero_writing')}
          </p>
        </>
      ) : (
        <p className="takeaway__text">
          {text?.takeaway ?? templateReview(data, f).takeaway}
        </p>
      )}
      {data.lowIntake && (
        <p className="takeaway__note">{t('report.low_intake')}</p>
      )}
      {!norm ? (
        <NormInvite onSet={onSetNorm} text={t('report.set_norm')} />
      ) : (
        average && (
          <div className="takeaway__tiles">
            <Tile
              value={num(average.kcal)}
              label={t('report.three.kcal', { n: num(norm.kcal) })}
            >
              <ProgressBar
                value={average.kcal}
                max={norm.kcal}
                label={t('report.three.kcal_bar')}
                valueText={of(average.kcal, norm.kcal)}
              />
            </Tile>
            <Tile
              value={of(inNorm, daysWithMeals)}
              label={t('report.three.days')}
            >
              <ProgressBar
                value={inNorm}
                max={daysWithMeals}
                label={t('report.three.days')}
                valueText={of(inNorm, daysWithMeals)}
              />
            </Tile>
            <Tile
              value={`${num(average.proteinG)}${NB}${t('unit.g')}`}
              label={t('report.three.protein', { n: num(norm.proteinG) })}
            >
              <ProgressBar
                value={average.proteinG}
                max={norm.proteinG}
                tone="protein"
                label={t('report.three.protein_bar')}
                valueText={of(average.proteinG, norm.proteinG)}
              />
            </Tile>
          </div>
        )
      )}
    </section>
  );
}
