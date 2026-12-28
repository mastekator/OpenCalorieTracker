import { describe, expect, it } from 'vitest';
import { addDays } from '../dates.js';
import type { DayTotals } from '../diary/summarize.js';
import { actualExpenditure, adviceVisible, normAdvice } from './adaptive.js';
import { calculateNorm, KCAL_PER_KG } from './calculate.js';
import type { Profile } from './schemas.js';

// The stories of OCT-1441 §5 on made-up people: the weight follows the food, `bump` is the water.
const today = '2026-03-02';
const LOSE: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 85,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 75,
  deadline: null,
};
const deltaOf = (p: Profile) => {
  const n = calculateNorm(p, today);
  if (n.status !== 'ok') throw new Error(n.status);
  return n.steps.deltaKcal;
};
/** The person burns `NORM − delta`, so eating `NORM` loses at the planned pace. */
const NORM = 2000;
const PLANNED = NORM - deltaOf(LOSE);

interface Story {
  /** Kcal a day, `ago` days before today. */
  eats?: number | ((ago: number) => number);
  burns?: number | ((ago: number) => number);
  /** Water on top of the weight, kg. */
  bump?: (ago: number) => number;
  /** Days without a weighing. */
  skip?: (ago: number) => boolean;
  /** Length of the history, days. */
  length?: number;
  profile?: Profile;
  norm?: number;
  /** Days after `today` the advice is asked; the history goes on. */
  later?: number;
}
const history = ({
  eats = NORM,
  burns = PLANNED,
  bump = () => 0,
  skip = () => false,
  length = 90,
  later = 0,
}: Story) => {
  const day = addDays(today, later);
  const days: DayTotals[] = [];
  const weighings = [];
  let kg = 85;
  for (let ago = length; ago >= 1 - later; ago--) {
    const date = addDays(today, -ago);
    const kcal = typeof eats === 'number' ? eats : eats(ago);
    if (!skip(ago))
      weighings.push({
        date,
        weightKg: Math.round((kg + bump(ago)) * 100) / 100,
      });
    kg +=
      (kcal - (typeof burns === 'number' ? burns : burns(ago))) / KCAL_PER_KG;
    days.push({ date, meals: 3, kcal, proteinG: 0, fatG: 0, carbsG: 0 });
  }
  return { days, weighings, day };
};
const advise = (s: Story) => {
  const { days, weighings, day } = history(s);
  return normAdvice({
    days,
    weighings,
    expenditure: actualExpenditure(days, weighings, day),
    profile: s.profile ?? LOSE,
    currentKcal: s.norm ?? NORM,
    today: day,
  });
};
const reason = (s: Story) => {
  const a = advise(s);
  return a.kind === 'wait' ? a.reason : a.kind;
};
/** Up to `kg` for days 12–8 ago, then back to nothing over the last week. */
const spike = (kg: number) => (ago: number) =>
  ago > 12 ? 0 : ago > 7 ? kg : Math.max(0, (kg * (ago - 2)) / 6);
/** Eats at the norm and the weight stands. */
const PLATEAU: Story = { burns: NORM };

describe('normAdvice, the stories (OCT-1441 §5)', () => {
  const gapThenSpike: Story = {
    eats: NORM + 220,
    burns: NORM + 220,
    skip: (ago) => ago >= 13 && ago <= 21,
    bump: spike(1.5),
  };
  it('1: a gap, a spike that comes back, 220 kcal over the norm → the spike', () => {
    expect(advise(gapThenSpike)).toEqual({
      kind: 'wait',
      reason: 'spike_up',
      avgKcal: NORM + 220,
    });
  });
  it('2: the same a week and two later → still no lower norm', () => {
    for (const later of [7, 14])
      expect(reason({ ...gapThenSpike, later }), `+${later}`).toBe('not_tried');
  });
  it('3: a spike up or down without a gap waits while it comes back', () => {
    expect(reason({ ...PLATEAU, bump: spike(1.5) })).toBe('spike_up');
    // Down: the person loses too fast, a higher norm waits too (AC-6).
    const fast = { burns: PLANNED + 300 };
    expect(reason(fast)).toBe('suggestion');
    expect(reason({ ...fast, bump: spike(-1.5) })).toBe('spike_down');
  });
  it('4: a gap without a spike, on plan → the norm fits', () => {
    expect(reason({ skip: gapThenSpike.skip })).toBe('norm_fits');
  });
  it('5: another weight after a gap that stays → lower only from the second week, by 250 at most', () => {
    // The gap ends 12 days ago, 2 kg up, and the weight stands since.
    const stays: Story = {
      skip: gapThenSpike.skip,
      bump: (ago) => (ago <= 12 ? 2 : 0),
      burns: (ago) => (ago <= 12 ? NORM : PLANNED),
    };
    const byDay = Array.from({ length: 40 }, (_, i) => ({
      later: i - 11,
      is: reason({ ...stays, later: i - 11 }),
    }));
    const waits = byDay.findIndex((d) => d.is === 'not_repeated');
    const lowers = byDay.findIndex((d) => d.is === 'suggestion');
    expect(waits).toBeGreaterThanOrEqual(0);
    expect(lowers - waits).toBeGreaterThanOrEqual(7);
    const a = advise({ ...stays, later: byDay[lowers]!.later });
    if (a.kind !== 'suggestion') throw new Error(a.kind);
    expect(a.suggestion.kcal).toBeLessThanOrEqual(NORM - 100);
    expect(a.suggestion.kcal).toBeGreaterThanOrEqual(NORM - 250);
  });
  it('6: a plateau of 4 weeks and more at the norm → a lower norm', () => {
    expect(advise(PLATEAU)).toMatchObject({
      kind: 'suggestion',
      suggestion: { kcal: NORM - 250, capped: true },
    });
    expect(reason({ ...PLATEAU, length: 28 })).toBe('suggestion');
  });
  it('7: a plateau at 150 kcal over the norm → not tried; at exactly 100 the rule is off', () => {
    const over = (kcal: number) =>
      reason({ eats: NORM + kcal, burns: NORM + kcal });
    expect(over(150)).toBe('not_tried');
    expect(over(101)).toBe('not_tried');
    expect(over(100)).toBe('suggestion');
  });
  it('8: a slow gain at the norm is not a spike → a lower norm', () => {
    expect(reason({ burns: NORM - 200 })).toBe('suggestion');
  });
  it('9: losing too fast, or gaining too slowly → a higher norm at once', () => {
    // Eats over the norm, and the 21-day history cannot repeat: neither holds a higher norm.
    const a = advise({ eats: NORM + 150, burns: PLANNED + 600, length: 21 });
    expect(a).toMatchObject({
      kind: 'suggestion',
      suggestion: { kcal: NORM + 250 },
    });
    const gain: Profile = { ...LOSE, goal: 'gain', targetWeightKg: 95 };
    expect(advise({ profile: gain, burns: NORM })).toMatchObject({
      kind: 'suggestion',
      suggestion: { kcal: expect.toSatisfy((k: number) => k > NORM) },
    });
  });
  it('10: after «Apply» of −250 no lower norm until the new one was eaten', () => {
    const norm = NORM - 250;
    expect(reason({ ...PLATEAU, norm })).toBe('not_tried');
    // From today on eats the new norm: the 21-day average comes within 100 on day 13.
    const eats = (ago: number) => (ago > 0 ? NORM : norm);
    const at = (later: number) =>
      reason({ eats, burns: norm, norm, later, length: 60 });
    expect(at(12)).toBe('not_tried');
    expect(at(13)).not.toBe('not_tried');
  });
  it('11: never under 1200 / 1500', () => {
    const low = (sex: 'male' | 'female', norm: number) =>
      advise({
        eats: norm,
        burns: norm,
        norm,
        profile: { ...LOSE, sex },
      });
    expect(low('male', 1650)).toMatchObject({
      kind: 'suggestion',
      suggestion: { kcal: 1500, floorHit: true },
    });
    expect(low('female', 1350)).toMatchObject({
      kind: 'suggestion',
      suggestion: { kcal: 1200, floorHit: true },
    });
  });
  it('12: a history of exactly 21 days: an expenditure, no lower norm', () => {
    expect(reason({ ...PLATEAU, length: 21 })).toBe('not_repeated');
    expect(reason({ burns: PLANNED + 300, length: 21 })).toBe('suggestion');
  });
});

describe('normAdvice, the edges', () => {
  it('E-1: a spike and food over the norm → one reason, the spike', () => {
    const over = { eats: NORM + 300, burns: NORM + 300 };
    expect(reason(over)).toBe('not_tried');
    expect(reason({ ...over, bump: spike(1.5) })).toBe('spike_up');
  });
  it('E-2: up and not coming back yet → not a spike, the result has not repeated', () => {
    const s: Story = {
      length: 28,
      bump: (ago) => (ago <= 9 ? (2 * (10 - ago)) / 9 : 0),
    };
    expect(reason(s)).toBe('not_repeated');
  });
  it('a spike counts from 1 kg, twice, and until half of it is back', () => {
    const at = (kg: number, days: number, left = 0) =>
      reason({
        ...PLATEAU,
        bump: (ago) =>
          ago <= 3 ? left : ago > 10 - days && ago <= 10 ? kg : 0,
      });
    expect(at(1, 2)).toBe('spike_up');
    expect(at(0.98, 2)).toBe('suggestion');
    expect(at(1.5, 1)).toBe('suggestion');
    expect(at(2, 2, 1)).toBe('spike_up');
    expect(at(2, 2, 1.1)).not.toBe('spike_up');
  });
  it('no usual weight below 3 weighings in the 14 days before', () => {
    const s = (left: number): Story => ({
      ...PLATEAU,
      bump: spike(1.5),
      skip: (ago) => ago > 14 + left && ago <= 28,
    });
    expect(reason(s(3))).toBe('spike_up');
    expect(reason(s(2))).not.toBe('spike_up');
  });
  it('a planned loss does not hide a jump: the usual weight goes on at the pace', () => {
    // −0.7 kg a week over two weeks eats more than the 0.2 kg above the threshold.
    const s: Story = { burns: PLANNED + 400, bump: spike(1.2) };
    expect(reason(s)).toBe('spike_up');
  });
  it('without an expenditure or a calculated norm → insufficient', () => {
    expect(reason({ length: 10 })).toBe('insufficient');
    expect(reason({ profile: { ...LOSE, activity: null } })).toBe(
      'insufficient',
    );
    expect(reason({ eats: 400, burns: 400 })).toBe('insufficient');
  });
});

it('adviceVisible: suggestions on, a week after «Apply»', () => {
  const on = { enabled: null, adaptiveAt: null };
  expect(adviceVisible(on, today)).toBe(true);
  expect(adviceVisible({ ...on, enabled: false }, today)).toBe(false);
  const applied = (ago: number) =>
    adviceVisible({ ...on, adaptiveAt: addDays(today, -ago) }, today);
  expect([applied(0), applied(6), applied(7)]).toEqual([false, false, true]);
});
