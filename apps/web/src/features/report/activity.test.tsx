import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import {
  LOCALES,
  type ActivityStatus,
  type Locale,
  type ReportDataV2,
  type ReviewTextV2,
} from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { loadDict, translate } from '../../i18n/translate';
import { renderLoaded } from '../../test-utils';
import { activityView } from './activityView';
import {
  exportDoc,
  hasPersonal,
  reportText,
  type ExportFormat,
} from './export/exportDoc';
import {
  activeMonth,
  activityReason,
  BY_WEIGHT,
  REVIEW_RETRO,
} from './fixtures';
import { ReportNumbers } from './ReportNumbers';
import { RetroList } from './RetroList';
import {
  activityStep,
  asksLevel,
  isActivity,
  reasonTitle,
  reviewLists,
  templateReview,
} from './templateReview';
import { weightWhy } from './weightWhy';

afterEach(cleanup);

const dicts = Object.fromEntries(
  await Promise.all(LOCALES.map(async (l) => [l, await loadDict(l)])),
);
const format = (locale: Locale): ExportFormat => ({
  t: (key, params) => translate(locale, dicts[locale], key, params),
  num: (v) => String(Math.round(v)),
  locale,
  weight: (kg) => `${kg.toFixed(1)} kg`,
  signed: (kg) => `${kg.toFixed(1)} kg`,
  weightChange: (w) => `${(w?.change ?? 0).toFixed(1)} kg`,
  units: 'metric',
  title: 'October 2026',
  mode: 'month',
});
const en = format('en');

const LEVELS: ActivityStatus[] = [
  'few',
  'gap',
  'dropped',
  'above',
  'profile_low',
  'usual',
  'no_baseline',
];
const DAY_STEP =
  'Your quietest day is Wednesday, about 250 kcal. Add a 20–30 minute walk that day, or any movement that suits you.';
const ANY_STEP =
  'Pick two days this week and add a 20–30 minute walk, or any movement that suits you.';
const WALK = /walk/g;

const item = (finding: string, text: string, step: string | null = null) => ({
  ref: { finding },
  text,
  step,
});
/** The AI never saw activity: three items of its own to improve and a step for the weight. */
const BLIND: ReviewTextV2 = {
  ...REVIEW_RETRO,
  weight: {
    items: [
      {
        ref: { finding: 'undercount' },
        text: 'AI: missing food',
        step: null,
        likelihood: 'high',
      },
    ],
    step: 'AI: weigh the oil',
  },
  good: [item('diary.logged', 'AI: diary')],
  improve: [
    item('macro.protein', 'AI: protein', 'AI: eggs'),
    item('meal.late', 'AI: late'),
    { ref: { days: ['2026-10-10'] }, text: 'AI: own', step: null },
  ],
};
const improving = (more: Partial<ReviewTextV2>) => ({ ...BLIND, ...more });
/** Everything a report says, as in the plain text. */
const said = (data: ReportDataV2, text: ReviewTextV2 | null, personal = true) =>
  reportText(exportDoc(data, text, { personal }, en), en);

describe('activity in the lists (AC-4.2, AC-4.14)', () => {
  const dropped = activeMonth('dropped');

  it('without AI: after the findings about food, with the step', () => {
    expect(reviewLists(dropped, null, en).improve.at(-1)).toEqual({
      ref: { finding: 'activity.dropped' },
      text: 'Less movement than usual: 303\u00a0kcal a day instead of 391.',
      step: DAY_STEP,
    });
    expect(dropped.takeaway).not.toContain('activity');
  });

  it('the AI left it out: third, and none of its items is lost', () => {
    const { improve } = reviewLists(dropped, BLIND, en);
    expect(improve.map((x) => x.text)).toEqual([
      'AI: protein',
      'AI: late',
      'Less movement than usual: 303\u00a0kcal a day instead of 391.',
      'AI: own',
    ]);
    expect(improve[2]!.step).toBe(DAY_STEP);
    // The same four in an export.
    const text = said(dropped, BLIND);
    for (const x of improve) expect(text).toContain(`• ${x.text}`);
  });

  it.each([
    ['without a step: the template’s', null, DAY_STEP],
    ['with a step: its own', 'AI: walk on Wednesday', 'AI: walk on Wednesday'],
  ])('the AI named it %s', (_, step, shown) => {
    const { improve } = reviewLists(
      dropped,
      improving({
        improve: [
          item('activity.dropped', 'AI: moved less', step),
          ...BLIND.improve,
        ],
      }),
      en,
    );
    expect(improve).toHaveLength(4);
    expect(improve.filter(isActivity)).toEqual([
      item('activity.dropped', 'AI: moved less', shown),
    ]);
  });

  it('no right to advise: no step, not even the AI’s (AC-4.13)', () => {
    const data = {
      ...dropped,
      activity: { ...dropped.activity!, step: null },
    };
    const review = improving({
      improve: [item('activity.dropped', 'AI: moved less', 'AI: run')],
    });
    for (const text of [null, review])
      expect(
        reviewLists(data, text, en).improve.find(isActivity)!.step,
      ).toBeNull();
  });

  it('as usual while the weight lags: an extra way, no reason (AC-4.7)', () => {
    const data = activeMonth('usual', { perWeek: 0 });
    expect(reviewLists(data, null, en).improve.at(-1)).toMatchObject({
      text: 'About as much movement as usual: 383\u00a0kcal a day. You could add a little more.',
      step: ANY_STEP,
    });
    expect(weightWhy(data, null, en)!.items.map((x) => x.title)).not.toContain(
      'Less movement than usual',
    );
  });

  it('above usual: in «What went well», without a step', () => {
    for (const text of [null, BLIND]) {
      const { good, improve } = reviewLists(activeMonth('above'), text, en);
      expect(good.filter(isActivity)).toHaveLength(1);
      expect(good.find(isActivity)!.step).toBeNull();
      expect(improve.some(isActivity)).toBe(false);
    }
  });

  it.each(['few', 'gap', 'no_baseline'] as const)('%s: nothing', (level) => {
    const data = activeMonth(level, { perWeek: 0 });
    for (const text of [null, BLIND]) {
      const { good, improve } = reviewLists(data, text, en);
      expect([...good, ...improve].some(isActivity)).toBe(false);
      expect(said(data, text)).not.toMatch(WALK);
    }
  });
});

describe('activity in the weight card (AC-4.4–4.6)', () => {
  it('the likeliest reason: its step instead of the AI’s about food, nothing below', () => {
    const data = activityReason('dropped');
    for (const text of [null, BLIND]) {
      const why = weightWhy(data, text, en)!;
      expect(why.step).toBe(DAY_STEP);
      expect(why.checkLevel).toBe(false);
      const { good, improve } = reviewLists(data, text, en);
      expect([...good, ...improve].some(isActivity)).toBe(false);
      expect(said(data, text).match(WALK)).toHaveLength(1);
    }
  });

  it('the AI named it: its own words and step', () => {
    const review = improving({
      weight: {
        items: [
          {
            ref: { finding: 'activity_drop' },
            text: 'AI: moved less',
            step: null,
            likelihood: 'medium',
          },
        ],
        step: 'AI: a stroll',
      },
    });
    const why = weightWhy(activityReason('dropped'), review, en)!;
    expect(why.items.map((x) => x.text)).toEqual(['AI: moved less']);
    expect(why.step).toBe('AI: a stroll');
    expect(
      weightWhy(
        activityReason('dropped'),
        { ...review, weight: { ...review.weight!, step: null } },
        en,
      )!.step,
    ).toBe(DAY_STEP);
  });

  it('behind another reason: no step about movement anywhere', () => {
    const data = activityReason('dropped', { first: false });
    expect(weightWhy(data, null, en)!.step).toBeNull();
    expect(weightWhy(data, BLIND, en)!.step).toBe('AI: weigh the oil');
    for (const text of [null, BLIND]) {
      expect(said(data, text)).toContain('Less movement than usual');
      expect(said(data, text)).not.toMatch(WALK);
    }
  });

  it('no right to advise: the AI’s step about food stays', () => {
    const data = activityReason('dropped');
    const quiet = { ...data, activity: { ...data.activity!, step: null } };
    expect(weightWhy(quiet, null, en)!.step).toBeNull();
    expect(weightWhy(quiet, BLIND, en)!.step).toBe('AI: weigh the oil');
  });

  it('gaining: the reason and a step about food (AC-5.2)', () => {
    const data = activityReason('above', { goal: 'gain' });
    const why = weightWhy(data, null, en)!;
    expect(why.items[0]!.title).toBe('You moved more than usual');
    expect(why.step).toMatch(/^Pick one meal/);
    expect(said(data, null)).not.toMatch(WALK);
  });

  it('on plan and above usual: in «What helped», once (AC-4.5)', () => {
    const data = activeMonth('above', { perWeek: -0.4 });
    for (const text of [null, BLIND]) {
      const line = /You moved more than usual/;
      expect(
        weightWhy(data, text, en)!.items.filter((x) => line.test(x.text)),
      ).toHaveLength(1);
      expect(reviewLists(data, text, en).good.some(isActivity)).toBe(false);
    }
  });
});

describe('«Details» → «Activity» (AC-4.1, AC-1.6)', () => {
  const lines: Record<ActivityStatus, string> = {
    few: 'Activity: Not enough data yet, 3 of 31 days so far',
    gap: 'Activity: 113 kcal a day, based on 26 of 31 days. Much less data than usual. Your watch or phone may not have been with you',
    dropped:
      'Activity: 303 kcal a day, 88 kcal less than usual, based on 26 of 31 days',
    above:
      'Activity: 493 kcal a day, 102 kcal more than usual, based on 26 of 31 days',
    profile_low:
      'Activity: 153 kcal a day, less than your target assumes, based on 26 of 31 days',
    usual:
      'Activity: 383 kcal a day, about the same as usual, based on 26 of 31 days',
    no_baseline:
      'Activity: 303 kcal a day, based on 26 of 31 days. We’ll compare with your usual level once there are 2 weeks of data before this period',
  };
  it.each(LEVELS)('%s', (level) => {
    const view = activityView(activeMonth(level).activity!, en);
    expect(view.line).toBe(lines[level]);
    expect(view.bars.map((b) => b.label)).toEqual(
      level === 'few' || level === 'no_baseline'
        ? []
        : [
            'Usual',
            ...(level === 'profile_low' ? ['In your target'] : []),
            'This period',
          ],
    );
  });

  const numbers = (data: ReportDataV2) =>
    renderLoaded(
      <I18nProvider>
        <ReportNumbers
          data={data}
          mode="month"
          units="metric"
          onOpenDay={vi.fn()}
        />
      </I18nProvider>,
    );
  const section = () => document.querySelector('[data-section="activity"]');

  it('says where the numbers are from', async () => {
    await numbers(activeMonth('dropped'));
    expect(section()!.querySelector('summary')!.textContent).toBe(
      'Activity303 a day',
    );
    expect(section()!.textContent).toContain(
      'Based on 26 of 31 days. Active energy from Health on finished days.',
    );
  });

  it('no counted days, the switch off or an older report: no section (E-9)', async () => {
    const old = activeMonth('dropped');
    delete old.activity;
    for (const data of [{ ...old, activity: null }, old]) {
      await numbers(data);
      expect(section()).toBeNull();
      cleanup();
    }
  });
});

it('below the profile’s level: the link under the step (AC-3.8)', async () => {
  const onProfile = vi.fn();
  const show = (level: ActivityStatus) =>
    renderLoaded(
      <I18nProvider>
        <RetroList
          data={activeMonth(level)}
          text={null}
          units="metric"
          targets={new Set(['activity'])}
          onOpen={vi.fn()}
          onProfile={onProfile}
        />
      </I18nProvider>,
    );
  await show('profile_low');
  const link = { name: 'Check the level in your profile' };
  fireEvent.click(screen.getByRole('button', link));
  expect(onProfile).toHaveBeenCalledOnce();
  cleanup();
  await show('dropped');
  expect(screen.queryByRole('button', link)).toBeNull();
  expect(weightWhy(activityReason('profile_low'), null, en)!.checkLevel).toBe(
    true,
  );
});

it.each(['en', 'ru'] as const)(
  '%s: no blame, no food for movement, no kilograms promised (AC-3.5–3.7)',
  (locale) => {
    const f = format(locale);
    const words = [
      ...LEVELS.flatMap((level) => {
        const view = activityView(activeMonth(level).activity!, f);
        return [view.line, view.sum, view.value, view.days ?? ''];
      }),
      ...(['dropped', 'profile_low', 'usual', 'above'] as const).flatMap(
        (level) => {
          const data = activeMonth(level, { perWeek: 0 });
          return templateReview(data, f)
            .improve.concat(templateReview(data, f).good)
            .filter(isActivity)
            .map((x) => x.text);
        },
      ),
      ...[
        activityReason('dropped'),
        activityReason('profile_low'),
        activityReason('above', { goal: 'gain' }),
      ].flatMap((data) => {
        const { weightBlock: block } = data;
        return [
          weightWhy(data, null, f)!.items[0]!.text,
          ...('reasons' in block
            ? block.reasons!.map((r) => reasonTitle(r, f))
            : []),
        ];
      }),
      ...(['dropped', 'usual'] as const).map((level) =>
        activityStep(activeMonth(level, { perWeek: 0 }).activity!.step, f)!,
      ),
    ];
    for (const text of words) {
      expect(text).not.toMatch(/report\.|checkin\.|[{}]|NaN|undefined/);
      expect(text).not.toMatch(
        /мало двига|ленив|лень|плохо|отработ|сожг|сжечь|съесть|пульс|интенсивн|\bкг\b|lazy|bad|too little|burn off|work off|earn|eat more|heart rate|intens|\bkg\b/i,
      );
    }
  },
);

describe('«Share» without personal data (AC-8.1–8.3)', () => {
  // The picture, the series and the PDF are drawn from the same blocks as the text.
  it.each([
    ['in the lists', activeMonth('dropped')],
    ['a reason of the weight', activityReason('dropped')],
    ['what helped', activeMonth('above', { perWeek: -0.4 })],
    ['below the profile', activeMonth('profile_low')],
  ])('no activity: %s', (_, data) => {
    const own = new RegExp(
      `movement|moved|walk|Activity|\\b${data.activity!.averageKcal}\\b`,
    );
    const review = improving({ takeaway: 'AI: you moved less' });
    for (const text of [null, review]) {
      expect(said(data, text)).toMatch(own);
      const blocks = exportDoc(data, text, { personal: false }, en);
      expect(JSON.stringify(blocks)).not.toMatch(own);
      expect(reportText(blocks, en)).not.toMatch(own);
    }
  });

  it('the main conclusion was about activity: another one', () => {
    const only = activeMonth('dropped');
    const data = {
      ...only,
      findings: only.findings.filter(
        (x) => x.topic === 'activity' || x.kind === 'good',
      ),
      takeaway: 'activity.dropped',
    };
    const takeaway = (personal: boolean) =>
      exportDoc(data, null, { personal }, en).find(
        (b) => b.type === 'takeaway',
      )!.text;
    expect(takeaway(true)).toContain('Less movement');
    expect(takeaway(false)).toBe(
      templateReview(
        { ...data, takeaway: data.findings.find((x) => x.kind === 'good')!.id },
        en,
      ).takeaway,
    );
  });

  it('activity is the only personal data: there is something to switch off', () => {
    const data = { ...BY_WEIGHT.off, personal: null };
    expect(hasPersonal(data, null)).toBe(false);
    expect(
      hasPersonal({ ...data, activity: activeMonth('few').activity }, null),
    ).toBe(true);
  });

  it('stands after the weight', () => {
    const blocks = exportDoc(
      activityReason('dropped'),
      null,
      { personal: true },
      en,
    ).map((b) => (b.type === 'table' ? b.id : b.type));
    expect(blocks.indexOf('activity')).toBe(blocks.indexOf('weight') + 1);
  });
});

it('asks about the level only below it', () => {
  expect(LEVELS.filter((l) => asksLevel(activeMonth(l)))).toEqual([
    'profile_low',
  ]);
});
