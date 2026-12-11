import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { BY_WEIGHT } from './fixtures';
import { WeightWhyCard } from './WeightWhyCard';

afterEach(cleanup);

const card = (data: (typeof BY_WEIGHT)[keyof typeof BY_WEIGHT]) => {
  const onSetGoal = vi.fn();
  return renderLoaded(
    <I18nProvider>
      <WeightWhyCard
        data={data}
        text={null}
        units="metric"
        onEnableWeight={vi.fn()}
        onOpenWeight={vi.fn()}
        onSetGoal={onSetGoal}
      />
    </I18nProvider>,
  ).then(() => onSetGoal);
};

it('a goal without the pace: asks for the profile, not for the goal (OCT-971)', async () => {
  const open = await card(BY_WEIGHT.noPace);
  expect(
    screen.getByText(
      'Fill in your profile to compare your weight with the plan',
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Fill in profile' }));
  expect(open).toHaveBeenCalledOnce();
});

it('no goal: still asks for the goal', async () => {
  await card(BY_WEIGHT.noGoal);
  expect(screen.getByRole('button', { name: 'Set a goal' })).toBeTruthy();
});

it('under 18: no block', async () => {
  expect(BY_WEIGHT.minor.weightBlock).toMatchObject({ why: 'minor' });
  await card(BY_WEIGHT.minor);
  expect(screen.queryByRole('heading')).toBeNull();
});
