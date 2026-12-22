import { useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  ageYears,
  BMI_SCALE,
  bodyBasis,
  fatScale,
  round1,
  weightScale,
  type Profile,
  type Scale,
  type Units,
  type Weighing,
} from '@oct/shared';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import { BodyScale } from '../../ui/BodyScale/BodyScale';
import { Button } from '../../ui/Button/Button';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { useWeightFormat } from './format';
import './ScalesCard.css';

/** The same references as in docs/DAILY_GOAL.md. */
const SOURCES = [
  {
    title:
      'WHO Expert Consultation. Appropriate body-mass index for Asian populations and its implications for policy and intervention strategies. Lancet. 2004;363(9403):157–163',
    href: 'https://doi.org/10.1016/S0140-6736(03)15268-3',
  },
  {
    title:
      'Gallagher D. et al. Healthy percentage body fat ranges: an approach for developing guidelines based on body mass index. Am J Clin Nutr. 2000;72(3):694–701',
    href: 'https://doi.org/10.1093/ajcn/72.3.694',
  },
];

type Props = {
  /** Local today, `YYYY-MM-DD`. */
  today: string;
  units: Units;
  /** The weight diary by date ascending, at least one weighing. */
  weighings: readonly Weighing[];
  profile: Profile;
  onProfile: () => void;
};

/** «Weight, BMI and body fat»: three reference scales (ADR-0070 §5, OCT-1223 W–Y). */
export function ScalesCard({
  today,
  units,
  weighings,
  profile,
  onProfile,
}: Props) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const basis = useMemo(() => bodyBasis(weighings, today), [weighings, today]);
  const { birthDate, heightCm, sex } = profile;
  // The bounds are for adults only.
  if (birthDate !== null && ageYears(birthDate, today) < 18) return null;

  const { weightKg } = weighings.at(-1)!;
  const bmi = heightCm === null ? null : weightKg / (heightCm / 100) ** 2;
  // Zones are judged on the numbers as shown: 24.96 reads «25.0», so it is high.
  const shownScale = (s: Scale, shown: (v: number) => number): Scale => ({
    low: shown(s.low),
    high: shown(s.high),
  });
  const fatBounds =
    birthDate !== null && sex !== null ? fatScale(sex, birthDate, today) : null;

  const missing = [
    birthDate === null && ('birth' as const),
    heightCm === null && ('height' as const),
    // Sex sets only the body fat bounds.
    sex === null && basis && ('sex' as const),
  ].filter((m) => !!m);
  // One request, however many fields are missing.
  const ask = missing.length > 1 ? 'profile' : missing[0];
  const request = ask && (
    <>
      <p className="scales__note">{t(`scales.need_${ask}`)}</p>
      <div>
        <Button variant="tonal" small onClick={onProfile}>
          {t(`scales.add_${ask}`)}
        </Button>
      </div>
    </>
  );

  const date =
    basis &&
    (basis.date.slice(0, 4) === today.slice(0, 4)
      ? f.short(basis.date)
      : f.shortYear(basis.date));
  const origin = basis && [
    basis.source === 'trend' && t('scales.by_trend'),
    basis.stale && t('scales.last_reading', { date: date! }),
  ];
  const originText = origin?.filter(Boolean).join(SEP);

  return (
    <section className="scales" aria-label={t('scales.title')}>
      <h2 className="scales__title">{t('scales.title')}</h2>
      <BodyScale
        name={t('scales.weight')}
        text={f.weight(weightKg)}
        zones={
          birthDate !== null && heightCm !== null
            ? {
                value: f.shown(weightKg),
                scale: shownScale(weightScale(heightCm), f.shown),
                format: f.n01,
              }
            : undefined
        }
      />
      <BodyScale
        name={t('scales.bmi')}
        text={bmi === null ? null : f.n1(round1(bmi))}
        zones={
          birthDate !== null && bmi !== null
            ? { value: round1(bmi), scale: BMI_SCALE, format: f.n01 }
            : undefined
        }
      >
        {bmi !== null && (
          <p className="scales__note">
            {t(basis ? 'scales.bmi_use_fat' : 'scales.bmi_note')}
          </p>
        )}
        {ask === 'height' && request}
      </BodyScale>
      <BodyScale
        name={t('scales.fat')}
        text={basis && f.fat(round1(basis.fatPct))}
        zones={
          basis && fatBounds
            ? {
                value: round1(basis.fatPct),
                scale: fatBounds,
                format: f.fat01,
              }
            : undefined
        }
      >
        {originText && <p className="scales__note">{originText}</p>}
        {!basis && <p className="scales__note">{t('scales.no_fat')}</p>}
        {ask === 'sex' && request}
      </BodyScale>
      {(ask === 'birth' || ask === 'profile') && (
        <div className="scales__request">{request}</div>
      )}
      <details className="scales__sources">
        <summary>
          {t('scales.sources')}
          <ChevronDown aria-hidden="true" />
        </summary>
        <p>{t('scales.about_bmi')}</p>
        <p>{t('scales.about_bounds')}</p>
        <p>{t('scales.asian_bmi', { high: f.n01(BMI_SCALE.high) })}</p>
        <p>{t('scales.asian_fat')}</p>
        <ul>
          {SOURCES.map(({ title, href }) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noopener noreferrer">
                {title}
              </a>
            </li>
          ))}
        </ul>
      </details>
      <Disclaimer text={t('scales.disclaimer')} />
    </section>
  );
}
