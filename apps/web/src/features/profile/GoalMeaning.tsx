import { useId, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import {
  MIN_TARGET_FAT_PCT,
  deadlineError,
  goalCheck,
  goalDate,
  leanGainDate,
  maxLeanGainKg,
  monthsToGoal,
  round1,
  type BodyBasis,
  type Profile,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Disclaimer } from '../../ui/Disclaimer/Disclaimer';
import { NB, useWeightFormat } from '../weight/format';
import './GoalMeaning.css';

type Props = {
  /** The draft, valid: no error on the target weight or the body fat goal. */
  profile: Profile;
  /** Null without a body fat reading. */
  basis: BodyBasis | null;
  units: Units;
  /** Local today, `YYYY-MM-DD`. */
  today: string;
  /** «Use 76 kg», «Move the date»: puts the value in the form; absent offline. */
  onUse?: <K extends 'targetWeightKg' | 'targetFatPct' | 'deadline'>(
    field: K,
    value: Profile[K],
  ) => void;
};

/** What the weight and body fat goals mean for the body (ADR-0070 §3, OCT-1223 A–K). It only advises. */
export function GoalMeaning({ profile, basis, units, today, onUse }: Props) {
  const { t } = useT();
  const f = useWeightFormat(units);
  const titleId = useId();
  const { sex, targetWeightKg } = profile;
  const fatPct = profile.targetFatPct ?? null;

  const months = monthsToGoal(profile, today);
  const check = goalCheck(profile, basis, months, units);
  const { change, weightAtFat, fatAtWeight, mismatch } = check;

  const mass = (kg: number) => `${f.n01(f.shown(kg))}${NB}${f.unit}`;
  const signed = (kg: number) => {
    const v = f.shown(kg);
    return `${v > 0 ? '+' : v < 0 ? '−' : ''}${mass(Math.abs(kg))}`;
  };
  const date = (d: string) =>
    d.slice(0, 4) === today.slice(0, 4) ? f.short(d) : f.shortYear(d);

  let title: string | null = null;
  let rows: { fatKg: number; leanKg: number } | null = null;
  // With the body fat alone the weight is the calculated one, to maintain it is today's.
  if (change && (targetWeightKg !== null || profile.goal === 'maintain')) {
    const kg = f.shown(change.kg);
    rows = change;
    title =
      kg === 0
        ? t('goal_meaning.same_weight', { pct: f.fat01(fatPct!) })
        : t(`goal_meaning.${kg < 0 ? 'losing' : 'gaining'}`, {
            kg: mass(Math.abs(change.kg)),
          });
  } else if (weightAtFat)
    title = t('goal_meaning.fat_is', {
      pct: f.fat01(fatPct!),
      kg: mass(weightAtFat.kg),
    });
  else if (fatAtWeight)
    title = t('goal_meaning.weight_is', {
      kg: mass(targetWeightKg!),
      pct: f.fat01(fatAtWeight.pct),
    });
  if (basis && !title) return null;

  let hint: ReactNode = null;
  if (mismatch && weightAtFat) {
    const useWeight = onUse && weightAtFat.offer && (
      <button
        key="weight"
        type="button"
        onClick={() => onUse('targetWeightKg', weightAtFat.kg)}
      >
        {t('goal_meaning.use', { x: mass(weightAtFat.kg) })}
      </button>
    );
    const useFat = onUse && fatAtWeight?.offer && (
      <button
        key="fat"
        type="button"
        onClick={() => onUse('targetFatPct', fatAtWeight.pct)}
      >
        {t('goal_meaning.use', { x: f.fat01(fatAtWeight.pct) })}
      </button>
    );
    const params = {
      pct: f.fat01(fatPct!),
      kg: mass(targetWeightKg!),
      atFat: mass(weightAtFat.kg),
      atWeight: fatAtWeight ? f.fat01(fatAtWeight.pct) : '',
    };
    const lossKind = weightAtFat.offer
      ? fatAtWeight?.offer
        ? 'both'
        : 'weight'
      : fatAtWeight?.offer
        ? 'fat'
        : 'none';
    hint = (
      <Banner
        tone="accent"
        icon={<Info aria-hidden="true" />}
        title={t(`goal_meaning.${mismatch}.title`)}
        actions={
          (useWeight || useFat) &&
          (mismatch === 'lean_loss' ? [useWeight, useFat] : [useFat, useWeight])
        }
      >
        {mismatch === 'lean_loss'
          ? t(`goal_meaning.lean_loss.${lossKind}`, params)
          : t(
              `goal_meaning.lean_gain.${fatAtWeight ? 'both' : 'weight'}`,
              params,
            )}
      </Banner>
    );
  }

  let fast: ReactNode = null;
  const by = goalDate(profile, today);
  if (check.fastLeanGain && basis && change && months && by) {
    const later = leanGainDate(basis, change.leanKg, today);
    fast = (
      <Banner
        tone="warning"
        title={t('goal_meaning.fast.title')}
        actions={
          onUse &&
          profile.deadline &&
          // Past the 2-year limit it would only turn into a field error.
          !deadlineError(later, today) && (
            <button type="button" onClick={() => onUse('deadline', later)}>
              {t('pace.postpone')}
            </button>
          )
        }
      >
        {t('goal_meaning.fast.body', {
          lean: signed(change.leanKg),
          date: date(by),
          rate: mass(change.leanKg / months),
          max: mass(maxLeanGainKg(basis)),
        })}
      </Banner>
    );
  }

  return (
    <section
      className="goal-meaning"
      aria-live="polite"
      aria-labelledby={title ? titleId : undefined}
    >
      {title && (
        <h3 id={titleId} className="goal-meaning__title">
          {title}
        </h3>
      )}
      {rows ? (
        <dl className="goal-meaning__rows">
          {(['fat', 'lean'] as const).map((k) => {
            const kg = k === 'fat' ? rows.fatKg : rows.leanKg;
            return (
              <div key={k}>
                <dt>{t(`goal_meaning.${k}`)}</dt>
                <dd>
                  {f.shown(kg) === 0 ? t('goal_meaning.no_change') : signed(kg)}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        title && (
          <p className="goal-meaning__muted">
            {t('goal_meaning.if_lean_stays')}
          </p>
        )
      )}
      {hint}
      {fast}
      {check.lowFat && sex && (
        <Banner tone="warning" title={t('goal_meaning.low.title')}>
          {t(`goal_meaning.low.${sex}`, {
            pct: f.fat01(MIN_TARGET_FAT_PCT[sex]),
          })}
        </Banner>
      )}
      <p className="goal-meaning__muted">
        {basis
          ? [
              t('goal_meaning.about_lean'),
              basis.source === 'single' &&
                t('goal_meaning.single', { pct: f.fat01(basis.fatPct) }),
              basis.source === 'trend' &&
                t('goal_meaning.trend', {
                  kg: mass(basis.kg),
                  pct: f.fat01(round1(basis.fatPct)),
                }),
              basis.stale &&
                t('goal_meaning.stale', { date: date(basis.date) }),
            ]
              .filter(Boolean)
              .join(' ')
          : t('goal_meaning.no_data')}
      </p>
      {fatPct !== null && <Disclaimer text={t('weight_screen.fat_note')} />}
    </section>
  );
}
