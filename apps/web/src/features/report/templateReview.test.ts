import { describe, expect, it } from 'vitest';
import {
  addDays,
  buildReport,
  LOCALES,
  type Finding,
  type Locale,
  type MealType,
  type ReportDataV2,
  type ReportInput,
  type ReportMeal,
  type WeightReason,
} from '@oct/shared';
import { loadDict, translate } from '../../i18n/translate';
import { BY_WEIGHT, draftOf, fatMonth, lose, NO_NORM, NORM } from './fixtures';
import {
  reasonTitle,
  templateReview,
  type ReviewFormat,
} from './templateReview';

const dicts = Object.fromEntries(
  await Promise.all(LOCALES.map(async (l) => [l, await loadDict(l)])),
);
const format = (locale: Locale): ReviewFormat => ({
  t: (key, params) => translate(locale, dicts[locale], key, params),
  num: (v) => String(Math.round(v)),
  locale,
  weight: (kg) => `${kg.toFixed(1)} kg`,
  signed: (kg) => `${kg < 0 ? '−' : '+'}${Math.abs(kg).toFixed(1)} kg`,
  weightChange: (w) => format(locale).signed(w?.change ?? 0),
});
const en = format('en');

const meal = (
  localDate: string,
  mealType: MealType,
  kcal: number,
  time = '12:00',
): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T${time}:00Z`,
  tzOffsetMin: 0,
  mealType,
  kcal,
  proteinG: kcal * 0.05,
  fatG: kcal * 0.035,
  carbsG: kcal * 0.12,
  items: [],
});
const FROM = '2026-11-02';
const week = (meals: ReportMeal[], more: Partial<ReportInput> = {}) =>
  buildReport({
    from: FROM,
    to: '2026-11-08',
    today: '2026-11-16',
    meals,
    drinks: [],
    weighings: [],
    norm: NORM,
    plan: null,
    profileUpdatedOn: null,
    ...more,
  });

const TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** Reports that together make every finding `buildFindings` has. */
const REPORTS: ReportDataV2[] = [
  ...Object.values(BY_WEIGHT),
  draftOf(FROM, Array<number>(7).fill(2100)),
  draftOf(FROM, Array<number>(7).fill(1200)),
  draftOf(FROM, Array<number>(7).fill(3000)),
  ...TYPES.flatMap((type) => [
    week([meal(FROM, type, 900)]),
    week(
      [0, 1, 2, 3].map((i) =>
        meal(
          addDays(FROM, i),
          i ? (type === 'lunch' ? 'dinner' : 'lunch') : type,
          2000,
        ),
      ),
    ),
  ]),
  // Eats 2100 a day and holds the weight against the plan: kcal are missing.
  draftOf('2026-10-01', Array<number>(31).fill(1700), {
    plan: { goal: 'lose', kgPerWeek: 0.5 },
    weighings: Array.from({ length: 11 }, (_, i) => ({
      date: addDays('2026-10-01', i * 3),
      weightKg: 80,
    })),
  }),
];
const FINDINGS = [
  'kcal.in',
  'kcal.below',
  'kcal.above',
  'days.below',
  'days.above',
  'macro.protein',
  'macro.fat',
  'macro.carbs',
  'streak.in',
  ...TYPES.map((x) => `meal.${x}.share`),
  'meal.late',
  'gap.empty',
  'gap.partial',
  'gap.undercount',
  ...TYPES.map((x) => `gap.meal.${x}`),
  'diary.logged',
  'weight.on_plan',
].toSorted();

const REASONS: WeightReason[] = [
  { id: 'undercount', likelihood: 'high', values: { kcal: 310 } },
  {
    id: 'gaps',
    likelihood: 'high',
    values: { share: 40, empty: 2, partial: 1 },
  },
  {
    id: 'weekdays',
    likelihood: 'medium',
    values: { weekday: 6, k: 3, n: 4 },
  },
  { id: 'few_weighings', likelihood: 'high', values: { count: 3, days: 14 } },
  { id: 'water', likelihood: 'low', values: { days: 30, swingKg: 1.1 } },
  { id: 'water', likelihood: 'low', values: { days: 7, swingKg: 0 } },
  {
    id: 'stale_norm',
    likelihood: 'medium',
    values: { profileKg: 91, lastKg: 88, tdee: 2300 },
  },
  {
    id: 'lean_loss',
    likelihood: 'medium',
    values: { fatPp: -0.4, fatKg: -0.8, leanKg: -1.6, totalKg: -2.4 },
  },
  {
    id: 'lean_gain',
    likelihood: 'medium',
    values: { fatPp: -0.3, fatKg: -0.1, leanKg: 0.9, totalKg: 0.8 },
  },
];
/** Activity reasons and findings (ADR-0079 §3). */
const MOVED = { average: 310, usual: 400 };
const ACTIVITY_REASONS = (
  ['activity_drop', 'activity_profile_low', 'activity_gain'] as const
).map((id): WeightReason => ({ id, likelihood: 'medium', values: MOVED }));
const ACTIVITY_FINDINGS = ['dropped', 'profile_low', 'usual', 'above'].map(
  (level): Finding => ({
    id: `activity.${level}`,
    kind: level === 'above' ? 'good' : 'improve',
    topic: 'activity',
    values: MOVED,
    score: 0.2,
    details: 'activity',
  }),
);

/** The report with only these reasons in its weight block. */
const withReasons = (reasons: WeightReason[]): ReportDataV2 => ({
  ...BY_WEIGHT.slower,
  weightBlock: { verdict: 'slower', reasons },
});
const texts = (data: ReportDataV2, f: ReviewFormat) => {
  const r = templateReview(data, f);
  return [
    r.takeaway,
    ...[...r.good, ...r.improve, ...r.gaps, ...(r.weight?.items ?? [])].map(
      (x) => x.text,
    ),
  ];
};

describe('templateReview: every id has its words', () => {
  it('the reports make every finding there is', () => {
    const ids = new Set(REPORTS.flatMap((r) => r.findings.map((f) => f.id)));
    expect([...ids].toSorted()).toEqual(FINDINGS);
  });

  it.each(LOCALES)('%s: findings, verdicts and reasons', (locale) => {
    const f = format(locale);
    const all = [
      ...REPORTS.flatMap((r) =>
        // One finding at a time: the lists keep only three of a kind.
        [
          r,
          ...r.findings.map((x) => ({ ...r, findings: [x], takeaway: x.id })),
        ],
      ),
      ...[...REASONS, ...ACTIVITY_REASONS].map((r) => withReasons([r])),
      ...ACTIVITY_FINDINGS.map((x) => ({
        ...REPORTS[0]!,
        findings: [x],
        takeaway: x.id,
      })),
    ].flatMap((r) => texts(r, f));
    all.push(
      ...[...REASONS, ...ACTIVITY_REASONS].map((r) => reasonTitle(r, f)),
    );
    // Body composition (ADR-0065 §5): the good finding of a lean gain.
    const lean = {
      id: 'body.lean_gain',
      kind: 'good',
      topic: 'body',
      values: { fatPp: 0.2, fatKg: 0.3, leanKg: 1.2, totalKg: 1.5 },
      score: 1,
      details: 'weight',
    } as const;
    all.push(
      ...texts({ ...REPORTS[0]!, findings: [lean], takeaway: lean.id }, f),
    );
    for (const text of all) {
      expect(text).not.toContain('report.');
      expect(text).not.toMatch(/[{}]|NaN|undefined/);
    }
  });
});

it('words the body reasons with signs and units', () => {
  const [loss, gain] = REASONS.slice(-2).map(
    (r) => templateReview(withReasons([r]), en).weight!.items[0]!.text,
  );
  expect(loss).toBe(
    'Of the \u22122.4 kg trend, \u22121.6 kg is lean mass: probably water. If it keeps going like this, check your protein.',
  );
  expect(gain).toBe(
    'Weight +0.8 kg by trend while body fat \u22120.3\u00a0pts: fat mass did not grow.',
  );
});

describe('templateReview: the main conclusion', () => {
  const takeaway = (d: ReportDataV2) => templateReview(d, en).takeaway;

  it('follows the verdict of the weight block', () => {
    expect(takeaway(BY_WEIGHT.onPlan)).toMatch(/^Your weight is on plan: −/);
    expect(takeaway(BY_WEIGHT.holds)).toBe('Your weight holds, as planned.');
    expect(takeaway(BY_WEIGHT.faster)).toMatch(/faster than planned: −/);
    expect(takeaway(BY_WEIGHT.against)).toMatch(
      /went up, against the plan: \+/,
    );
    expect(takeaway(BY_WEIGHT.slower)).toMatch(
      /^Weight: −.* by trend, .* expected from calories/,
    );
  });

  it('the weight stands but the fat went down: says so (AC-3.3)', () => {
    const { data } = fatMonth(0, lose(0.4), -0.15);
    expect(data.v === 2 && data.weightBlock.fatDown).toBe(true);
    expect(takeaway(data as ReportDataV2)).toMatch(
      /^The weight barely moved, but body fat fell by 1\.\d\u00a0pts/,
    );
  });

  it('weight off: the main finding, no weight part', () => {
    const r = templateReview(BY_WEIGHT.off, en);
    expect(r.weight).toBeNull();
    expect(r.takeaway).not.toMatch(/weight/i);
  });

  it('no target: nothing is compared with one', () => {
    expect(texts(NO_NORM, en).join(' ')).not.toContain('target');
  });

  it('an empty period says so', () => {
    expect(takeaway(draftOf(FROM, Array(7).fill(null)))).toBe(
      'There are no entries in this period.',
    );
  });
});

describe('templateReview: items', () => {
  it('has no steps and does not repeat what helped the weight', () => {
    const r = templateReview(BY_WEIGHT.onPlan, en);
    const items = [...r.good, ...r.improve, ...r.gaps, ...r.weight!.items];
    expect(items.every((x) => x.step === null)).toBe(true);
    const helped = r.weight!.items.map((x) => x.text);
    expect(helped.length).toBeGreaterThan(0);
    expect(r.good.filter((x) => helped.includes(x.text))).toEqual([]);
  });

  it('AC-W.6: a gap named as a reason of the weight is not repeated', () => {
    const ids = BY_WEIGHT.slower.findings.map((x) => x.id);
    expect(ids).toContain('gap.undercount');
    const r = templateReview(BY_WEIGHT.slower, en);
    expect(r.weight!.items.map((x) => x.ref)).toContainEqual({
      finding: 'undercount',
    });
    expect(r.gaps.map((x) => x.ref)).not.toContainEqual({
      finding: 'gap.undercount',
    });
  });

  it('low intake: «below the target» comes with the fixed warning', () => {
    const below = draftOf(FROM, Array<number>(7).fill(1200));
    const of = (d: ReportDataV2) =>
      templateReview(
        { ...d, findings: d.findings.filter((x) => x.id === 'kcal.below') },
        en,
      ).improve[0]!.text;
    expect(of({ ...below, lowIntake: true })).toContain('safe minimum');
    expect(of({ ...below, lowIntake: false })).not.toContain('safe minimum');
  });

  const only = (x: ReportDataV2['findings'][number], f: ReviewFormat) =>
    texts({ ...NO_NORM, findings: [x], takeaway: x.id }, f);

  it('a macro on target reads as on target, off it as before', () => {
    const fat = {
      id: 'macro.fat',
      kind: 'good',
      topic: 'diet',
      values: { eaten: 76, norm: 70, diff: 6 },
      score: 0.09,
      details: 'macros',
    } as const;
    expect(only(fat, en)[0]).toBe(
      'Fat on target: 76\u00a0g, target 70\u00a0g.',
    );
    expect(only({ ...fat, kind: 'improve' }, en)[0]).toBe(
      'Fat averaged 76 of 70\u00a0g.',
    );
  });

  it('a date at the end of a phrase leaves one full stop', () => {
    const streak = {
      id: 'streak.in',
      kind: 'good',
      topic: 'diet',
      values: { days: 6, from: '2026-10-18', to: '2026-10-23' },
      score: 0.2,
      details: 'calendar',
    } as const;
    expect(only(streak, format('ru'))[0]).toMatch(/[^.]\.$/);
  });
});
