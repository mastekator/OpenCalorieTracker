import { cmToFtIn, type ReportData, type Units } from '@oct/shared';
import { UserRound } from 'lucide-react';
import { NB } from '../weight/format';
import { useReviewFormat, type ReviewFormat } from './templateReview';
import './ReportHeader.css';
import { SEP } from '../../i18n/translate';

/** «31 days · 28 with entries · 3 without entries» */
export function metaLine(data: ReportData, { t }: ReviewFormat) {
  const gaps = data.days.length - data.summary.daysWithMeals;
  return [
    t('report.meta', {
      count: data.days.length,
      n: data.summary.daysWithMeals,
    }),
    gaps > 0 && t('report.meta_gaps', { n: gaps }),
  ]
    .filter(Boolean)
    .join(SEP);
}

/** «Male, 34, 180 cm, 82.4 kg»; null when the report has none of it. */
export function personalLine(data: ReportData, units: Units, f: ReviewFormat) {
  const personal = data.v === 2 ? data.personal : null;
  if (!personal) return null;
  const height = (cm: number) => {
    if (units !== 'us') return `${f.num(cm)}${NB}${f.t('unit.cm')}`;
    const { ft, in: inches } = cmToFtIn(cm);
    return `${ft}′${NB}${inches}″`;
  };
  return (
    [
      personal.sex && f.t(`report.personal.${personal.sex}`),
      personal.age !== undefined &&
        f.t('report.personal.age', { count: personal.age }),
      personal.heightCm !== undefined && height(personal.heightCm),
      personal.weightKg !== undefined && f.weight(personal.weightKg),
    ]
      .filter(Boolean)
      .join(', ') || null
  );
}

/** The days of the period and, when the settings allow, the line about the user (E-P.1). */
export function ReportMeta({
  data,
  units,
}: {
  data: ReportData;
  units: Units;
}) {
  const f = useReviewFormat(units);
  const personal = personalLine(data, units, f);
  return (
    <>
      <p className="report__meta">{metaLine(data, f)}</p>
      {personal && (
        <p className="report__personal">
          <UserRound aria-hidden="true" />
          {personal}
        </p>
      )}
    </>
  );
}

/** The head of a saved report (OCT-925 §1). */
export function ReportHeader({
  kicker,
  period,
  data,
  units,
}: {
  kicker: string;
  period: string;
  data: ReportData;
  units: Units;
}) {
  return (
    <div className="report__head report__head--saved">
      <p className="report__kicker">{kicker}</p>
      <h2 className="report__period">{period}</h2>
      <ReportMeta data={data} units={units} />
    </div>
  );
}
