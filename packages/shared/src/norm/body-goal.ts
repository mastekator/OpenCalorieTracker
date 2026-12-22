import { addDays, ageYears, daysBetween } from '../dates.js';
import {
  kgToLb,
  round1,
  WEIGHT_KG,
  weightFromKg,
  weightToKg,
  type Units,
} from '../units.js';
import { bodyChange, type BodyChange } from '../weight/body.js';
import type { Weighing } from '../weight/schemas.js';
import { fatTrend, weightTrend } from '../weight/trend.js';
import { calculateNorm } from './calculate.js';
import { deadlineError, type Profile, type Sex } from './schemas.js';

// Thresholds of the body fat goal (ADR-0070 §4); the sources are listed in docs/DAILY_GOAL.md.
// shortcut: they are heuristic, change them on user feedback; nothing stored depends on them.

/**
 * A goal below this gets a warning. NATA 2011 (doi:10.4085/1062-6050-46.3.322), table 2: the
 * lowest reference values are 5 % and 12 %; the 3–4 points on top are our margin for home scales.
 */
export const MIN_TARGET_FAT_PCT: Record<Sex, number> = { male: 8, female: 16 };
/** A lean mass change worth telling, kg: 1 point of body fat at 80 kg is already 0.8 kg. */
export const LEAN_CHANGE_KG = 1;
/**
 * Lean mass gain that is hardly real, % of the current lean mass a month. Our own estimate, about
 * 1 kg at 64 kg; for scale, Benito 2020 (doi:10.3390/ijerph17041285): +1.53 kg per programme.
 */
export const LEAN_GAIN_PCT_PER_MONTH = 1.5;
/** More of the lost weight than this went as lean mass; the usual rule is a quarter (Heymsfield 2014, doi:10.1111/obr.12143). */
export const LEAN_LOSS_SHARE = 1 / 3;
/** Data needed to judge what the weight change was made of; below it the share is noise. */
export const BODY_CHANGE_MIN = {
  days: 21,
  fatReadings: 4,
  lossKg: 2,
  gainKg: 1,
} as const;
/** The last body fat reading is old after this many days. */
export const BODY_BASIS_STALE_DAYS = 30;

const EPS = 1e-9;
const DAYS_PER_MONTH = 365.25 / 12;

export interface BodyBasis {
  kg: number;
  fatPct: number;
  fatKg: number;
  leanKg: number;
  /** `single`: below 3 body fat readings, the last one as is. */
  source: 'trend' | 'single';
  /** Day of the last body fat reading. */
  date: string;
  stale: boolean;
}

/**
 * Current body composition (ADR-0070 §2) on the day of the last body fat reading: the trends, the
 * same point `bodyChange` ends on. `points` are sorted by date. Null without a reading.
 */
export const bodyBasis = (
  points: readonly Weighing[],
  today: string,
): BodyBasis | null => {
  const i = points.findLastIndex((p) => p.bodyFatPct != null);
  const last = points[i];
  if (last?.bodyFatPct == null) return null;
  const trendPct = fatTrend(points)?.at(-1)?.pct;
  const kg = trendPct === undefined ? last.weightKg : weightTrend(points)![i]!;
  const fatPct = trendPct ?? last.bodyFatPct;
  const fatKg = (kg * fatPct) / 100;
  return {
    kg,
    fatPct,
    fatKg,
    leanKg: kg - fatKg,
    source: trendPct === undefined ? 'single' : 'trend',
    date: last.date,
    stale: daysBetween(last.date, today) > BODY_BASIS_STALE_DAYS,
  };
};

/** A future deadline, else the date the norm's pace gives; null without both. */
export const goalDate = (profile: Profile, today: string) => {
  const { deadline } = profile;
  if (deadline !== null && deadline > today) return deadline;
  const norm = calculateNorm(profile, today);
  return norm.status === 'ok' ? (norm.pace?.etaDate ?? null) : null;
};

/** Months to `goalDate`. */
export const monthsToGoal = (profile: Profile, today: string) => {
  const date = goalDate(profile, today);
  return date === null ? null : daysBetween(today, date) / DAYS_PER_MONTH;
};

/** Lean mass gain that is still real, kg a month. */
export const maxLeanGainKg = (basis: BodyBasis) =>
  (basis.leanKg * LEAN_GAIN_PCT_PER_MONTH) / 100;

/** The nearest deadline that leaves enough time to gain `leanKg` of lean mass. */
export const leanGainDate = (basis: BodyBasis, leanKg: number, today: string) =>
  addDays(today, Math.ceil((leanKg / maxLeanGainKg(basis)) * DAYS_PER_MONTH));

export interface GoalCheck {
  /** Weight, fat and lean mass at the goal; null without enough data. */
  target: { kg: number; fatKg: number; leanKg: number } | null;
  /** From the basis to the target. */
  change: { kg: number; fatKg: number; leanKg: number } | null;
  /**
   * The weight for the body fat goal with today's lean mass: whole kg or lb, stored as kg.
   * `offer`: to lose, "Use 76 kg" gives a goal the form accepts.
   */
  weightAtFat: { kg: number; offer: boolean } | null;
  /** The body fat for the target weight with today's lean mass, to 0.5 %; `offer` as above. */
  fatAtWeight: { pct: number; offer: boolean } | null;
  /** To lose: the weight and the body fat goals disagree, lean mass would have to go or to grow. */
  mismatch: 'lean_loss' | 'lean_gain' | null;
  lowFat: boolean;
  /** To gain: lean mass would have to grow faster than it really does. */
  fastLeanGain: boolean;
}

/** What the goal means for the body (ADR-0070 §3). Everything here advises, nothing blocks saving. */
export const goalCheck = (
  profile: Profile,
  basis: BodyBasis | null,
  months: number | null,
  units: Units,
): GoalCheck => {
  const { goal, sex, weightKg, targetWeightKg: targetKg } = profile;
  const pct = profile.targetFatPct ?? null;
  const minPct = sex ? MIN_TARGET_FAT_PCT[sex] : 3;

  const exactKg = basis && pct !== null ? basis.leanKg / (1 - pct / 100) : null;
  // To maintain, the weight stays; otherwise the lean mass does.
  const kg =
    targetKg ?? (goal === 'maintain' ? (basis?.kg ?? null) : goal && exactKg);
  let target: GoalCheck['target'] = null;
  if (kg !== null && pct !== null) {
    const fatKg = (kg * pct) / 100;
    target = { kg, fatKg, leanKg: kg - fatKg };
  }
  const change = target &&
    basis && {
      kg: target.kg - basis.kg,
      fatKg: target.fatKg - basis.fatKg,
      leanKg: target.leanKg - basis.leanKg,
    };

  let weightAtFat: GoalCheck['weightAtFat'] = null;
  if (exactKg !== null) {
    const shown = Math.round(units === 'us' ? kgToLb(exactKg) : exactKg);
    const roundKg = weightToKg(shown, units);
    weightAtFat = {
      kg: roundKg,
      offer:
        goal === 'lose' &&
        roundKg >= WEIGHT_KG.min &&
        roundKg <= WEIGHT_KG.max &&
        (weightKg === null || shown < weightFromKg(weightKg, units)),
    };
  }

  let fatAtWeight: GoalCheck['fatAtWeight'] = null;
  if (basis && targetKg !== null) {
    const at = Math.round((1 - basis.leanKg / targetKg) * 200) / 2;
    // Outside the range of a body fat goal the number means nothing.
    if (at >= 3 && at <= 60)
      fatAtWeight = {
        pct: at,
        offer: goal === 'lose' && at >= minPct && at < round1(basis.fatPct),
      };
  }

  const leanKg = change?.leanKg ?? 0;
  return {
    target,
    change,
    weightAtFat,
    fatAtWeight,
    mismatch:
      goal !== 'lose' || Math.abs(leanKg) < LEAN_CHANGE_KG - EPS
        ? null
        : leanKg < 0
          ? 'lean_loss'
          : 'lean_gain',
    lowFat: pct !== null && sex !== null && pct < minPct,
    fastLeanGain:
      goal === 'gain' &&
      basis !== null &&
      months !== null &&
      leanKg > maxLeanGainKg(basis) * months + EPS,
  };
};

/** When the lean mass gain asked for is too fast. */
export interface FastGain {
  /** The deadline, or the date the norm's pace gives. */
  by: string;
  /** Lean mass a month it would take, kg. */
  rateKg: number;
  /** A deadline that leaves enough time; null without a deadline to move or past the limit. */
  later: string | null;
}

/** The dates behind `fastLeanGain`; null when the pace is real. */
export const fastGain = (
  profile: Profile,
  basis: BodyBasis | null,
  { fastLeanGain, change }: GoalCheck,
  today: string,
): FastGain | null => {
  const by = goalDate(profile, today);
  const months = monthsToGoal(profile, today);
  if (!fastLeanGain || !basis || !change || !by || !months) return null;
  const later = leanGainDate(basis, change.leanKg, today);
  return {
    by,
    rateKg: change.leanKg / months,
    later: profile.deadline && !deadlineError(later, today) ? later : null,
  };
};

export interface FatProgress {
  basis: BodyBasis;
  /** Over the picked period by trend; null without a trend or a change in the period. */
  change: BodyChange | null;
  /**
   * Still to go, kg: fat to lose, or lean mass to gain up to the target weight. Null when there
   * is nothing to count: reached, to maintain, or only the percentage is off.
   */
  leftKg: number | null;
  /** The one message to show, by priority. */
  message: 'reached' | 'lean_loss' | 'fat_gain' | 'stale' | null;
}

/**
 * Progress to the body fat goal (ADR-0070 §3, §4) over the period since `from`. `weighings` are
 * sorted by date. Null without the goal or a body fat reading.
 */
export const fatProgress = (
  profile: Profile,
  weighings: readonly Weighing[],
  from: string,
  today: string,
): FatProgress | null => {
  const { goal, targetWeightKg } = profile;
  const pct = profile.targetFatPct ?? null;
  const basis = bodyBasis(weighings, today);
  if (!goal || pct === null || !basis) return null;
  const { target } = goalCheck(profile, basis, null, 'metric');
  // To gain, the percentage is a limit, not the finish: lean mass is, and only with a weight.
  const leanTarget =
    goal === 'gain' && targetWeightKg !== null ? target!.leanKg : null;

  const reached =
    basis.source === 'trend' &&
    (goal === 'gain'
      ? leanTarget !== null && basis.leanKg >= leanTarget - EPS
      : round1(basis.fatPct) <= pct);
  const left =
    goal === 'lose'
      ? basis.fatKg - target!.fatKg
      : leanTarget === null
        ? 0
        : leanTarget - basis.leanKg;

  const change = bodyChange(weighings, from);
  let message: FatProgress['message'] = basis.stale ? 'stale' : null;
  if (reached) message = 'reached';
  else if (
    change &&
    daysBetween(change.from, change.to) >= BODY_CHANGE_MIN.days &&
    // The change may start before `from`, so count between its own ends.
    weighings.filter(
      (w) =>
        w.bodyFatPct != null && w.date >= change.from && w.date <= change.to,
    ).length >= BODY_CHANGE_MIN.fatReadings
  ) {
    const { fatMassKg: fat, leanMassKg: lean } = change;
    const kg = fat + lean;
    if (
      goal === 'lose' &&
      kg <= -BODY_CHANGE_MIN.lossKg + EPS &&
      lean / kg > LEAN_LOSS_SHARE + EPS
    )
      message = 'lean_loss';
    if (
      goal === 'gain' &&
      kg >= BODY_CHANGE_MIN.gainKg - EPS &&
      fat > lean + EPS
    )
      message = 'fat_gain';
  }
  return {
    basis,
    change,
    leftKg: !reached && left > EPS ? left : null,
    message,
  };
};

/** Bounds of "low / normal / high" (ADR-0070 §5): `low` belongs to normal, `high` is already high. */
export interface Scale {
  low: number;
  high: number;
}

/** WHO classification for adults (Lancet 2004, doi:10.1016/S0140-6736(03)15268-3). */
export const BMI_SCALE: Scale = { low: 18.5, high: 25 };

/** The BMI bounds as kg for a height. */
export const weightScale = (heightCm: number): Scale => {
  const m2 = (heightCm / 100) ** 2;
  return { low: BMI_SCALE.low * m2, high: BMI_SCALE.high * m2 };
};

/**
 * Body fat % by age (Gallagher 2000, doi:10.1093/ajcn/72.3.694, table 4). The source covers 20–79;
 * we extend the outer rows to 18–19 and 80+.
 */
const FAT_SCALES: { from: number; male: Scale; female: Scale }[] = [
  { from: 60, male: { low: 13, high: 25 }, female: { low: 24, high: 36 } },
  { from: 40, male: { low: 11, high: 22 }, female: { low: 23, high: 34 } },
  { from: 18, male: { low: 8, high: 20 }, female: { low: 21, high: 33 } },
];

/** Null under 18: there are no bounds for minors. */
export const fatScale = (
  sex: Sex,
  birthDate: string,
  today: string,
): Scale | null => {
  const age = ageYears(birthDate, today);
  return FAT_SCALES.find((s) => age >= s.from)?.[sex] ?? null;
};

export const scaleZone = (value: number, { low, high }: Scale) =>
  value < low ? 'low' : value < high ? 'normal' : 'high';
