import { cmToFtIn, type ReportData, type Units } from '@oct/shared';
import { UserRound } from 'lucide-react';
import { useT } from '../../i18n';
import { NB, useWeightFormat } from '../weight/format';
import './ReportHeader.css';

/** The days of the period and, when the settings allow, the line about the user (E-P.1). */
export function ReportMeta({
  data,
  units,
}: {
  data: ReportData;
  units: Units;
}) {
  const { t, num } = useT();
  const f = useWeightFormat(units);
  const personal = data.v === 2 ? data.personal : null;
  const gaps = data.days.length - data.summary.daysWithMeals;
  const height = (cm: number) => {
    if (units !== 'us') return `${num(cm)}${NB}${t('unit.cm')}`;
    const { ft, in: inches } = cmToFtIn(cm);
    return `${ft}′${NB}${inches}″`;
  };
  return (
    <>
      <p className="report__meta">
        {[
          t('report.meta', {
            count: data.days.length,
            n: data.summary.daysWithMeals,
          }),
          gaps > 0 && t('report.meta_gaps', { n: gaps }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {personal && (
        <p className="report__personal">
          <UserRound aria-hidden="true" />
          {[
            personal.sex && t(`report.personal.${personal.sex}`),
            personal.age !== undefined &&
              t('report.personal.age', { count: personal.age }),
            personal.heightCm !== undefined && height(personal.heightCm),
            personal.weightKg !== undefined && f.weight(personal.weightKg),
          ]
            .filter(Boolean)
            .join(', ')}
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
