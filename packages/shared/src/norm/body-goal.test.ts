import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import { kgToLb, weightToKg, type Units } from '../units.js';
import { bodyChange } from '../weight/body.js';
import type { Weighing } from '../weight/schemas.js';
import {
  BMI_SCALE,
  BODY_BASIS_STALE_DAYS,
  BODY_CHANGE_MIN,
  bodyBasis,
  fastGain,
  fatProgress,
  fatScale,
  goalCheck,
  leanGainDate,
  LEAN_CHANGE_KG,
  LEAN_GAIN_PCT_PER_MONTH,
  LEAN_LOSS_SHARE,
  MIN_TARGET_FAT_PCT,
  monthsToGoal,
  scaleZone,
  weightScale,
  type BodyBasis,
} from './body-goal.js';
import { targetFatError, type Profile } from './schemas.js';

const today = '2026-03-01';
const base: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 82,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: null,
  deadline: null,
  targetFatPct: null,
};
const basisOf = (kg: number, fatPct: number): BodyBasis => ({
  kg,
  fatPct,
  fatKg: (kg * fatPct) / 100,
  leanKg: kg * (1 - fatPct / 100),
  source: 'trend',
  date: today,
  stale: false,
});
const check = (
  p: Partial<Profile>,
  basis: BodyBasis | null = basisOf(82, 22),
  months: number | null = null,
  units: Units = 'metric',
) => goalCheck({ ...base, ...p }, basis, months, units);

describe('thresholds (ADR-0070 §4)', () => {
  it('keeps the agreed values', () => {
    expect(MIN_TARGET_FAT_PCT).toEqual({ male: 8, female: 16 });
    expect(LEAN_CHANGE_KG).toBe(1);
    expect(LEAN_GAIN_PCT_PER_MONTH).toBe(1.5);
    expect(LEAN_LOSS_SHARE).toBeCloseTo(1 / 3, 9);
    expect(BODY_CHANGE_MIN).toEqual({
      days: 21,
      fatReadings: 4,
      lossKg: 2,
      gainKg: 1,
    });
    expect(BODY_BASIS_STALE_DAYS).toBe(30);
  });
});

describe('bodyBasis', () => {
  const w = (ago: number, weightKg: number, bodyFatPct?: number): Weighing => ({
    date: addDays(today, -ago),
    weightKg,
    bodyFatPct,
  });

  it('is null without a body fat reading', () => {
    expect(bodyBasis([], today)).toBeNull();
    expect(bodyBasis([w(3, 80), w(2, 80), w(1, 80)], today)).toBeNull();
  });

  it('takes the last reading as is from 1 or 2 of them', () => {
    expect(bodyBasis([w(2, 80, 25), w(1, 70)], today)).toEqual({
      kg: 80,
      fatPct: 25,
      fatKg: 20,
      leanKg: 60,
      source: 'single',
      date: addDays(today, -2),
      stale: false,
    });
    // Enough weighings for a weight trend, still 2 body fat readings.
    expect(
      bodyBasis([w(4, 90), w(3, 90, 30), w(2, 90), w(1, 80, 25)], today),
    ).toMatchObject({ kg: 80, fatPct: 25, source: 'single' });
  });

  it('takes both trends on the last body fat day from 3, where bodyChange ends', () => {
    const points = [w(20, 84, 26), w(12, 83, 24), w(5, 82, 25), w(4, 81, 22)];
    const b = bodyBasis(points, today)!;
    expect(b).toMatchObject({ source: 'trend', date: addDays(today, -4) });
    expect(b.kg).toBeGreaterThan(81);
    expect(b.fatPct).toBeGreaterThan(22);
    const c = bodyChange(points, points[0]!.date)!;
    expect(c.to).toBe(b.date);
    expect(b.fatKg - (84 * 26) / 100).toBeCloseTo(c.fatMassKg, 9);
    expect(b.leanKg - (84 * 74) / 100).toBeCloseTo(c.leanMassKg, 9);
    // Later weighings without body fat change nothing.
    expect(bodyBasis([...points, w(1, 60)], today)).toEqual(b);
  });

  it('is stale after 30 days', () => {
    expect(bodyBasis([w(30, 80, 25)], today)!.stale).toBe(false);
    expect(bodyBasis([w(31, 80, 25)], today)!.stale).toBe(true);
  });
});

describe('goalCheck', () => {
  it('counts the goal masses with a target weight', () => {
    const c = check({ targetWeightKg: 76, targetFatPct: 15 });
    expect(c.target!.fatKg).toBeCloseTo(11.4, 9);
    expect(c.target!.leanKg).toBeCloseTo(64.6, 9);
    expect(c.change!.kg).toBeCloseTo(-6, 9);
    expect(c.change!.fatKg).toBeCloseTo(11.4 - 18.04, 9);
    expect(c.change!.leanKg).toBeCloseTo(64.6 - 63.96, 9);
    expect(c.mismatch).toBeNull();
  });

  it.each(['lose', 'gain'] as const)(
    'keeps the lean mass to %s without a target weight',
    (goal) => {
      const c = check({ goal, targetFatPct: 15 });
      expect(c.target!.fatKg).toBeCloseTo((63.96 * 0.15) / 0.85, 9);
      expect(c.change!.leanKg).toBeCloseTo(0, 9);
      expect(c.mismatch).toBeNull();
    },
  );

  it('keeps the weight of the basis, not of the profile, to maintain', () => {
    const c = check({ goal: 'maintain', weightKg: 85, targetFatPct: 15 });
    expect(c.target!.fatKg).toBeCloseTo(82 * 0.15, 9);
    expect(c.change!.kg).toBe(0);
  });

  it('has no change without readings and no target without a body fat goal', () => {
    expect(check({ targetWeightKg: 76, targetFatPct: 15 }, null)).toMatchObject(
      { target: { kg: 76 }, change: null, weightAtFat: null, mismatch: null },
    );
    expect(check({ targetFatPct: 15 }, null).target).toBeNull();
    expect(check({ goal: null, targetFatPct: 15 }).target).toBeNull();
    expect(check({ targetWeightKg: 76 })).toMatchObject({
      target: null,
      fatAtWeight: { pct: 16 },
    });
  });

  it('tells a lean mass change of 1 kg or more, both ways, only to lose', () => {
    const goal = { targetWeightKg: 75, targetFatPct: 20 }; // 60 kg lean
    const lean = (kg: number) => basisOf(kg / 0.75, 25);
    expect(check(goal, lean(61)).mismatch).toBe('lean_loss');
    expect(check(goal, lean(60.99)).mismatch).toBeNull();
    expect(check(goal, lean(59.01)).mismatch).toBeNull();
    expect(check(goal, lean(59)).mismatch).toBe('lean_gain');
    expect(check({ ...goal, goal: 'gain' }, lean(50)).mismatch).toBeNull();
  });

  it.each(['metric', 'us'] as const)(
    'has no mismatch after taking the offered weight or body fat (%s)',
    (units) => {
      let weights = 0;
      let fats = 0;
      for (let kg = 45; kg <= 300; kg += 8.5)
        for (let fat = 12; fat <= 58; fat += 3.7)
          for (let pct = 8; pct < fat; pct += 2.3)
            for (const share of [0.7, 0.8, 0.9, 0.97]) {
              const p = {
                weightKg: kg,
                targetWeightKg: kg * share,
                targetFatPct: Math.round(pct * 10) / 10,
              };
              const basis = basisOf(kg, fat);
              const c = check(p, basis, null, units);
              if (!c.mismatch) continue;
              if (c.weightAtFat!.offer) {
                weights++;
                const targetWeightKg = c.weightAtFat!.kg;
                const after = check(
                  { ...p, targetWeightKg },
                  basis,
                  null,
                  units,
                );
                if (after.mismatch) expect.fail(JSON.stringify([p, after]));
              }
              if (c.fatAtWeight?.offer) {
                fats++;
                const targetFatPct = c.fatAtWeight.pct;
                const after = check({ ...p, targetFatPct }, basis, null, units);
                if (after.mismatch) expect.fail(JSON.stringify([p, after]));
              }
            }
      expect(weights).toBeGreaterThan(100);
      expect(fats).toBeGreaterThan(100);
    },
  );

  it("rounds the weight to a whole unit of the user's system", () => {
    // 63.96 kg lean at 15 % = 75.25 kg = 165.9 lb.
    const p = { targetWeightKg: 70, targetFatPct: 15 };
    expect(check(p).weightAtFat).toEqual({ kg: 75, offer: true });
    const us = check(p, undefined, null, 'us').weightAtFat!;
    expect(kgToLb(us.kg)).toBeCloseTo(166, 9);
  });

  it('does not offer a weight that is not below the profile weight as shown', () => {
    const p = { targetWeightKg: 70, targetFatPct: 15 };
    const offer = (weightKg: number, units: Units = 'metric') =>
      check({ ...p, weightKg }, undefined, null, units).weightAtFat!.offer;
    expect(offer(75)).toBe(false);
    expect(offer(75.04)).toBe(false); // shown as 75.0
    expect(offer(75.1)).toBe(true);
    expect(offer(weightToKg(166, 'us'), 'us')).toBe(false);
    expect(offer(weightToKg(166, 'us') + 0.01, 'us')).toBe(false);
    expect(offer(weightToKg(166.1, 'us'), 'us')).toBe(true);
  });

  it('does not offer a body fat below the minimum or not below the current one', () => {
    const at = (targetWeightKg: number, p: Partial<Profile> = {}) =>
      check({ targetWeightKg, targetFatPct: 15, ...p }).fatAtWeight;
    expect(at(76)).toEqual({ pct: 16, offer: true });
    expect(at(76, { sex: 'female' })).toEqual({ pct: 16, offer: true });
    expect(at(75, { sex: 'female' })).toEqual({ pct: 14.5, offer: false });
    expect(at(69)).toEqual({ pct: 7.5, offer: false });
    expect(at(82)).toEqual({ pct: 22, offer: false });
    expect(at(60)).toBeNull(); // below today's lean mass
  });

  it('warns about a goal below the minimum for the sex', () => {
    const low = (sex: Profile['sex'], targetFatPct: number) =>
      check({ sex, targetFatPct }).lowFat;
    expect(low('male', 7.9)).toBe(true);
    expect(low('male', 8)).toBe(false);
    expect(low('female', 15.9)).toBe(true);
    expect(low('female', 16)).toBe(false);
    expect(low(null, 3)).toBe(false);
  });

  it('warns about a lean mass gain over 1.5 % a month', () => {
    // 64 kg lean: 0.96 kg a month.
    const b = basisOf(80, 20);
    const fast = (leanKg: number, months: number | null) =>
      check(
        { goal: 'gain', targetWeightKg: (64 + leanKg) / 0.8, targetFatPct: 20 },
        b,
        months,
      ).fastLeanGain;
    expect(fast(1.92, 2)).toBe(false);
    expect(fast(1.93, 2)).toBe(true);
    expect(fast(1.93, null)).toBe(false);
  });
});

describe('monthsToGoal', () => {
  const gain: Profile = { ...base, goal: 'gain', targetWeightKg: 86 };

  it('counts to the deadline, else to the date of the pace', () => {
    expect(
      monthsToGoal({ ...gain, deadline: '2027-03-01' }, today),
    ).toBeCloseTo(12, 1);
    // 4 kg at 0.25 % of 82 kg a week: 19.5 weeks.
    expect(monthsToGoal(gain, today)).toBeCloseTo(4.5, 1);
    expect(monthsToGoal({ ...gain, deadline: '2026-02-01' }, today)).toBe(
      monthsToGoal(gain, today),
    );
  });

  it('is null without both', () => {
    expect(monthsToGoal({ ...gain, targetWeightKg: null }, today)).toBeNull();
    expect(monthsToGoal({ ...gain, activity: null }, today)).toBeNull();
  });
});

describe('leanGainDate', () => {
  it('is the nearest deadline without the warning', () => {
    const basis = basisOf(56, 24);
    const goal: Profile = {
      ...base,
      goal: 'gain',
      weightKg: 56,
      targetWeightKg: 62,
      targetFatPct: 22,
      deadline: '2026-05-01',
    };
    const at = (deadline: string) => {
      const p = { ...goal, deadline };
      return goalCheck(p, basis, monthsToGoal(p, today), 'metric');
    };
    expect(at(goal.deadline!).fastLeanGain).toBe(true);
    const later = leanGainDate(basis, at(goal.deadline!).change!.leanKg, today);
    expect(at(later).fastLeanGain).toBe(false);
    expect(at(addDays(later, -1)).fastLeanGain).toBe(true);
  });
});

describe('fastGain', () => {
  const basis = basisOf(56, 24);
  const of = (p: Partial<Profile>) => {
    const profile: Profile = {
      ...base,
      sex: 'female',
      weightKg: 56,
      goal: 'gain',
      targetWeightKg: 62,
      targetFatPct: 22,
      ...p,
    };
    const months = monthsToGoal(profile, today);
    return fastGain(
      profile,
      basis,
      goalCheck(profile, basis, months, 'metric'),
      today,
    );
  };

  it('gives the pace asked for and a deadline that is enough', () => {
    const fast = of({ deadline: '2026-05-01' })!;
    // 48.4 − 42.6 kg of lean mass in 2 months.
    expect(fast.by).toBe('2026-05-01');
    expect(fast.rateKg).toBeCloseTo(2.9, 1);
    expect(of({ deadline: fast.later })).toBeNull();
  });

  it('offers no date without a deadline or past the 2-year limit', () => {
    expect(
      of({ deadline: '2026-05-01', targetWeightKg: 90 })!.later,
    ).toBeNull();
    expect(of({ targetWeightKg: 90 })?.later ?? null).toBeNull();
  });
});

describe('targetFatError', () => {
  const error = (p: Partial<Profile>, fatPct: number | null = 22.04) =>
    targetFatError({ ...base, ...p }, fatPct === null ? null : { fatPct });

  it('needs a goal below the current % as shown, only to lose', () => {
    expect(error({ targetFatPct: 21.9 })).toBeNull();
    // 22.04 is shown as 22.0.
    expect(error({ targetFatPct: 22 })).toBe('target_fat_not_below_current');
    expect(error({ targetFatPct: 30 })).toBe('target_fat_not_below_current');
    expect(error({ targetFatPct: 30, goal: 'gain' })).toBeNull();
    expect(error({ targetFatPct: 30, goal: 'maintain' })).toBeNull();
    expect(error({ targetFatPct: 30 }, null)).toBeNull();
    expect(error({ targetFatPct: null })).toBeNull();
  });
});

describe('scales (ADR-0070 §5)', () => {
  it('BMI and weight: WHO bounds', () => {
    expect(BMI_SCALE).toEqual({ low: 18.5, high: 25 });
    expect(weightScale(200)).toEqual({ low: 74, high: 100 });
  });

  it('body fat: Gallagher 2000, table 4', () => {
    const at = (age: number) => {
      const birth = `${2026 - age}-03-01`;
      return (['male', 'female'] as const).map((sex) => {
        const s = fatScale(sex, birth, today);
        return s && [s.low, s.high];
      });
    };
    const young = [
      [8, 20],
      [21, 33],
    ];
    const middle = [
      [11, 22],
      [23, 34],
    ];
    const old = [
      [13, 25],
      [24, 36],
    ];
    expect(at(17)).toEqual([null, null]);
    expect([18, 39].map(at)).toEqual([young, young]);
    expect([40, 59].map(at)).toEqual([middle, middle]);
    expect([60, 85].map(at)).toEqual([old, old]);
  });

  it('the low bound is normal, the high one is already high', () => {
    expect([18.4, 18.5, 24.9, 25].map((v) => scaleZone(v, BMI_SCALE))).toEqual([
      'low',
      'normal',
      'normal',
      'high',
    ]);
  });
});

describe('fatProgress (ADR-0070 §4)', () => {
  /**
   * `n` weighings over `days` days up to `end`; the trends go from the first pair to exactly the
   * second: the first weighing starts them, the rest repeat a value far enough to reach it.
   */
  const series = (
    [kg0, fat0]: [number, number],
    [kg1, fat1]: [number, number],
    { days = 21, n = 4, end = today } = {},
  ): Weighing[] => {
    const reach = 1 - 0.9 ** days;
    return Array.from({ length: n }, (_, i) => ({
      date: addDays(end, Math.round((days * i) / (n - 1)) - days),
      weightKg: i ? kg0 + (kg1 - kg0) / reach : kg0,
      bodyFatPct: i ? fat0 + (fat1 - fat0) / reach : fat0,
    }));
  };
  const run = (
    p: Partial<Profile>,
    points: Weighing[],
    from = addDays(today, -91),
  ) =>
    fatProgress(
      { ...base, targetWeightKg: 76, targetFatPct: 15, ...p },
      points,
      from,
      today,
    );
  /** Body fat % at `kg` after losing (gaining) `lean` kg of lean mass from 82 kg, 25 %. */
  const pctAt = (kg: number, lean: number) => (1 - (61.5 + lean) / kg) * 100;
  const lose = (kg: number, share: number, o = {}) =>
    run({}, series([82, 25], [82 - kg, pctAt(82 - kg, -kg * share)], o))!
      .message;
  const gain = (kg: number, lean: number, o = {}) =>
    run(
      { goal: 'gain', targetWeightKg: 95 },
      series([82, 25], [82 + kg, pctAt(82 + kg, lean)], o),
    )!.message;

  it('null without the goal, a direction or a reading', () => {
    const points = series([82, 25], [80, 24]);
    expect(run({ targetFatPct: null }, points)).toBeNull();
    expect(run({ goal: null }, points)).toBeNull();
    expect(run({}, [{ date: today, weightKg: 82 }])).toBeNull();
  });

  it('counts the change over the period and what is left', () => {
    const p = run({}, series([82, 25], [80, 23]))!;
    expect(p.change!.fatMassKg).toBeCloseTo(18.4 - 20.5, 9);
    expect(p.leftKg).toBeCloseTo(18.4 - 11.4, 9);
    // Without a target weight: today's lean mass stays.
    expect(
      run({ targetWeightKg: null }, series([82, 25], [80, 23]))!.leftKg,
    ).toBeCloseTo(18.4 - (61.6 * 15) / 85, 9);
  });

  it('lean loss: only above a third of at least 2 kg', () => {
    expect(lose(3, 0.35)).toBe('lean_loss');
    expect(lose(3, 0.32)).toBeNull();
    expect(lose(2, 0.5)).toBe('lean_loss');
    expect(lose(1.95, 0.5)).toBeNull();
  });

  it('fat grows faster: only from 1 kg gained', () => {
    expect(gain(1, 0.45)).toBe('fat_gain');
    expect(gain(1, 0.55)).toBeNull();
    expect(gain(0.95, 0.1)).toBeNull();
  });

  it('both need 21 days and 4 readings', () => {
    expect(lose(3, 0.5, { days: 20 })).toBeNull();
    expect(lose(3, 0.5, { n: 3 })).toBeNull();
    expect(gain(2, 0.5, { days: 20 })).toBeNull();
    expect(gain(2, 0.5, { n: 3 })).toBeNull();
  });

  it('counts readings from the start of the change, even before the period', () => {
    // 3 of the 4 readings are inside the period, the change starts at the one before it.
    const points = series([82, 25], [79, pctAt(79, -1.5)], { days: 30 });
    const p = run({}, points, addDays(today, -25))!;
    expect(p.change!.from).toBe(addDays(today, -30));
    expect(p.message).toBe('lean_loss');
    // From the second reading: 20 days, too short.
    expect(run({}, points, addDays(today, -20))!.message).toBeNull();
  });

  it('reached by the trend rounded to 0.1, not by one reading', () => {
    const at = (fat: number, goal: Profile['goal'] = 'lose') =>
      run({ goal }, series([80, 17], [77, fat]))!;
    expect(at(15.04).message).toBe('reached');
    expect(at(15.04).leftKg).toBeNull();
    expect(at(15.06).message).toBeNull();
    expect(at(15.04, 'maintain').message).toBe('reached');
    expect(at(15.06, 'maintain').message).toBeNull();
    const low = [...series([80, 17], [80, 17])];
    low[3] = { ...low[3]!, bodyFatPct: 14 };
    expect(run({}, low)!.message).not.toBe('reached');
  });

  it('1–2 readings: never reached; left only when positive', () => {
    const one = (bodyFatPct: number, p: Partial<Profile> = {}) =>
      run(p, [{ date: today, weightKg: 82, bodyFatPct }])!;
    expect(one(14)).toMatchObject({
      change: null,
      message: null,
    });
    expect(one(10).leftKg).toBeNull();
    expect(one(20).leftKg).toBeCloseTo(16.4 - 11.4, 9);
  });

  it('to gain: by lean mass and only with a target weight', () => {
    const at = (leanKg: number, targetWeightKg: number | null = 80) =>
      run(
        { goal: 'gain', targetWeightKg, targetFatPct: 20 },
        series([78, 20], [82, (1 - leanKg / 82) * 100]),
      )!;
    expect(at(64).message).toBe('reached');
    expect(at(63.98).message).not.toBe('reached');
    expect(at(63.98).leftKg).toBeCloseTo(0.02, 9);
    expect(at(70, null).message).not.toBe('reached');
    expect(at(70, null).leftKg).toBeNull();
  });

  it('weight below the goal but the percentage above it: nothing to count', () => {
    const p = run({}, series([71, 17.5], [70, 16]))!;
    expect(p.leftKg).toBeNull();
    expect(p.message).toBeNull();
  });

  it('one message: reached, then the change, then an old reading', () => {
    const old = { end: addDays(today, -31) };
    expect(lose(1, 0, old)).toBe('stale');
    expect(lose(3, 0.5, old)).toBe('lean_loss');
    expect(run({}, series([80, 17], [77, 14], old))!.message).toBe('reached');
  });
});
