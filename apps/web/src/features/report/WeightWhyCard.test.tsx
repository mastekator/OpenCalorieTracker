import { afterEach, expect, it, vi } from 'vitest';
import type { ReportDataV2 } from '@oct/shared';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { BY_WEIGHT, WEIGHT_GAP } from './fixtures';
import { WeightWhyCard } from './WeightWhyCard';

afterEach(cleanup);

const card = (data: ReportDataV2, today = '2026-11-16') => {
  const onSetGoal = vi.fn();
  const onProfile = vi.fn();
  return renderLoaded(
    <I18nProvider>
      <WeightWhyCard
        data={data}
        text={null}
        units="metric"
        today={today}
        onEnableWeight={vi.fn()}
        onOpenWeight={vi.fn()}
        onSetGoal={onSetGoal}
        onProfile={onProfile}
      />
    </I18nProvider>,
  ).then(() => ({ onSetGoal, onProfile }));
};

it('a goal without the pace: asks for the profile, not for the goal (OCT-971)', async () => {
  const { onSetGoal, onProfile } = await card(BY_WEIGHT.noPace);
  expect(
    screen.getByText(
      'Fill in your profile to compare your weight with the plan',
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Fill in profile' }));
  expect(onProfile).toHaveBeenCalledOnce();
  expect(onSetGoal).not.toHaveBeenCalled();
});

it('no goal: still asks for the goal', async () => {
  const { onSetGoal, onProfile } = await card(BY_WEIGHT.noGoal);
  fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
  expect(onSetGoal).toHaveBeenCalledOnce();
  expect(onProfile).not.toHaveBeenCalled();
});

it('under 18: no block', async () => {
  expect(BY_WEIGHT.minor.weightBlock).toMatchObject({ why: 'minor' });
  await card(BY_WEIGHT.minor);
  expect(screen.queryByRole('heading')).toBeNull();
});

const { preliminary, none, underThree, shortSpan } = WEIGHT_GAP;
const old = (data: ReportDataV2): ReportDataV2 => {
  const { span, ...weight } = data.weight!;
  void span;
  return { ...data, weight };
};
/** One weigh-in before the week and two in it: three counted over 4 days. */
const early: ReportDataV2 = {
  ...shortSpan.data,
  weight: {
    ...shortSpan.data.weight!,
    count: 2,
    span: { from: '2026-10-31', to: '2026-11-04', count: 3 },
  },
};

// ADR-0085: what exactly is missing; «Log weight» only while the period runs.
it.each([
  [
    'preliminary',
    preliminary.data,
    /^Weight by trend: −0\.\d\skg, preliminary$/,
    /^6 weigh-ins from November 3 to November 8\. Judging the pace/,
  ],
  ['none', none.data, 'No weigh-ins in this period', /^Without them/],
  [
    'under 3',
    underThree.data,
    'Not enough data for a weight trend',
    '2 weigh-ins this period. The trend needs at least 3.',
  ],
  [
    'short span',
    shortSpan.data,
    'Not enough data for a weight trend',
    '3 weigh-ins from November 4 to November 8. The first and the last need to be at least 6 days apart.',
  ],
  [
    'short span from before the period',
    early,
    'Not enough data for a weight trend',
    /^3 weigh-ins from October 31 to November 4\./,
  ],
  [
    'old snapshot',
    old(shortSpan.data),
    'Not enough data for a weight trend',
    '3 weigh-ins this period.',
  ],
  [
    'old snapshot, under 3',
    old(underThree.data),
    'Not enough data for a weight trend',
    '2 weigh-ins this period. The trend needs at least 3.',
  ],
] as const)('%s', async (_, data, title, text) => {
  await card(data, '2026-11-08');
  expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log weight' })).toBeTruthy();
});

it.each([
  [none.data, 'No weigh-ins in this period'],
  [underThree.data, 'There wasn’t enough data for a weight trend'],
  [shortSpan.data, 'There wasn’t enough data for a weight trend'],
  [preliminary.data, /preliminary$/],
])('a period that is over: no «Log weight» (%#)', async (data, title) => {
  await card(data, '2026-11-09');
  expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('weight off: says it is not in the report, not that there are no weigh-ins', async () => {
  await card(BY_WEIGHT.off);
  expect(
    screen.getByRole('heading', {
      name: 'Weight isn’t included in this report',
    }),
  ).toBeTruthy();
});
