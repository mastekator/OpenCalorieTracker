import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReportData, Weighing } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { fatMonth, lose, OCTOBER, WEIGHT_GAP, weightMonth } from './fixtures';
import { WeightPeriodCard } from './WeightPeriodCard';

afterEach(cleanup);

const card = async (
  data: ReportData,
  weighings: readonly Weighing[],
  props: {
    onOpenWeight?: () => void;
    onSetGoal?: () => void;
    today?: string;
  } = {},
) => {
  await renderLoaded(
    <I18nProvider>
      <WeightPeriodCard
        data={data}
        weighings={weighings}
        units="metric"
        today={props.today ?? '2026-10-31'}
        onOpenWeight={props.onOpenWeight ?? vi.fn()}
        onSetGoal={props.onSetGoal ?? vi.fn()}
      />
    </I18nProvider>,
  );
  return screen.getByRole('region', { name: 'Weight' });
};

describe('WeightPeriodCard (OCT-153 2.8, 2W)', () => {
  it('on plan: verdict, chart, tiles against the plan, the hint and the target', async () => {
    const { data, weighings } = weightMonth(-0.4, lose(0.4));
    const el = await card(data, weighings);
    expect(screen.getByText('on plan')).toBeTruthy();
    expect(
      screen.getByRole('img', { name: /Weight chart: 10 weigh-ins/ }),
    ).toBeTruthy();
    expect(screen.getByText('By trend')).toBeTruthy();
    expect(screen.getByText('plan −0.4')).toBeTruthy();
    expect(el.textContent).toContain('“On plan” means');
    expect(el.textContent).toMatch(
      /10 weigh-ins\u00a0· target 73\skg, lose weight/,
    );
  });

  it('slower: the diary check names the missed kcal, a jump reads as water and salt', async () => {
    const { data, weighings } = weightMonth(-0.2, lose(0.4), true);
    const el = await card(data, weighings);
    expect(screen.getByText('slower than plan')).toBeTruthy();
    expect(el.textContent).toMatch(
      /By calories we expected −1\.3\skg, by trend it’s −0\.\d\skg: about 160 kcal a day aren’t in the diary\./,
    );
    expect(el.textContent).toMatch(
      /\+1\.\d\skg on Oct\s5 is most likely water and salt\./,
    );
    expect(el.querySelectorAll('.wchart__mark')).toHaveLength(1);
  });

  it('faster: warns past 1 % of the weight a week', async () => {
    const { data, weighings } = weightMonth(-0.9, lose(0.4));
    await card(data, weighings);
    expect(screen.getByText('faster than plan')).toBeTruthy();
    expect(screen.getByText(/More than 1% of your weight a week/)).toBeTruthy();
  });

  it('trend well below the calories: the diary check gives numbers, no verdict', async () => {
    const { data, weighings } = weightMonth(-0.9, lose(0.4));
    const el = await card(data, weighings);
    expect(el.textContent).toMatch(
      /By calories we expected −1\.3\skg, by trend it’s −3\.\d\skg\./,
    );
    expect(el.textContent).not.toContain('weight follows calories');
  });

  it('no goal: no verdict, no plan, an invite to set the goal', async () => {
    const onSetGoal = vi.fn();
    const { data, weighings } = weightMonth(-0.2, null);
    await card(data, weighings, { onSetGoal });
    expect(screen.queryByText(/than plan|on plan/)).toBeNull();
    expect(screen.queryByText(/^plan /)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    expect(onSetGoal).toHaveBeenCalled();
  });

  it('a goal without the pace: no verdict, no plan, no invite to set a goal (OCT-971)', async () => {
    const { data, weighings } = weightMonth(-0.9, lose(null));
    const el = await card(data, weighings);
    expect(screen.queryByText(/than plan|on plan/)).toBeNull();
    expect(screen.queryByText(/^plan /)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set goal' })).toBeNull();
    expect(el.textContent).not.toMatch(/More than 1%|By calories/);
    expect(screen.getByText('By trend')).toBeTruthy();
  });

  it('few: lists the weigh-ins, says what is missing and offers to log one', async () => {
    const onOpenWeight = vi.fn();
    const { data, weighings } = WEIGHT_GAP.underThree;
    await card(data, weighings, { onOpenWeight, today: data.to });
    expect(
      screen.getByText(/^82\.1\skg Nov\s3 and 81\.3\skg Nov\s8$/),
    ).toBeTruthy();
    expect(
      screen.getByText('2 weigh-ins this period. The trend needs at least 3.'),
    ).toBeTruthy();
    expect(screen.queryByText('By trend')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(onOpenWeight).toHaveBeenCalled();
  });

  it('a short span: names its dates', async () => {
    const { data, weighings } = WEIGHT_GAP.shortSpan;
    await card(data, weighings);
    expect(
      screen.getByText(
        /^3 weigh-ins from November 4 to November 8\. The first/,
      ),
    ).toBeTruthy();
  });

  it('preliminary: the chart and the marked change, no pace, plan, verdict or invite (ADR-0085)', async () => {
    const { data, weighings } = WEIGHT_GAP.preliminary;
    const el = await card(
      { ...data, weight: { ...data.weight!, goal: null } },
      weighings,
      { today: data.to },
    );
    expect(
      screen.getByRole('img', { name: /Weight chart: 6 weigh-ins/ }),
    ).toBeTruthy();
    expect(screen.getByText('By trend')).toBeTruthy();
    expect(screen.getByText('preliminary')).toBeTruthy();
    expect(
      screen.getByText(/^6 weigh-ins from November 3 to November 8\. Judging/),
    ).toBeTruthy();
    expect(el.querySelector('.wchart__plan')).toBeNull();
    expect(el.textContent).not.toMatch(/a week|plan|By calories/);
    expect(screen.queryByRole('button', { name: 'Set goal' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Log weight' })).toBeTruthy();
  });

  it('no weigh-ins: says so and offers to log one', async () => {
    await card(OCTOBER, []);
    expect(OCTOBER.weight).toBeNull();
    expect(screen.getByText('No weigh-ins in this period')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log weight' })).toBeTruthy();
  });

  it.each(['none', 'underThree', 'shortSpan', 'preliminary'] as const)(
    'a period that is over, %s: no «Log weight»',
    async (key) => {
      const { data, weighings } = WEIGHT_GAP[key];
      await card(data, weighings, { today: '2026-11-09' });
      expect(screen.queryByRole('button', { name: 'Log weight' })).toBeNull();
    },
  );

  it('an old snapshot without the new fields: verdict, no tiles', async () => {
    const { data, weighings } = weightMonth(-0.4, lose(0.4));
    const { startKg, endKg, count, planKgPerWeek, goal, targetKg, ...old } =
      data.weight!;
    void [startKg, endKg, count, planKgPerWeek, goal, targetKg];
    await card({ ...data, weight: old }, weighings);
    expect(screen.getByText('on plan')).toBeTruthy();
    expect(screen.queryByText('By trend')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set goal' })).toBeNull();
  });

  it('draws the plan line from the span start, from `from` in old snapshots (OCT-773)', async () => {
    const { data, weighings } = weightMonth(-0.4, lose(0.4));
    const planY = async (weight: typeof data.weight) => {
      await card({ ...data, weight }, weighings);
      const y = document.querySelector('.wchart__plan')!.getAttribute('y1');
      cleanup();
      return y;
    };
    const { startDate, ...old } = data.weight!;
    void startDate;
    const atFrom = await planY({ ...old, startDate: data.from });
    expect(await planY(old)).toBe(atFrom);
    // A start 7 days earlier: the plan is 0.4 kg lower by `from`.
    expect(await planY({ ...old, startDate: '2026-09-24' })).not.toBe(atFrom);
  });

  it('body composition (ADR-0065 §5): fat, fat and lean mass, the scale note', async () => {
    const { data, weighings } = fatMonth(0, lose(0.4), -0.15);
    const el = await card(data, weighings);
    expect(
      screen.getByRole('heading', { name: 'Body composition' }),
    ).toBeTruthy();
    const terms = [...el.querySelectorAll('dt')].map((x) => x.textContent);
    expect(terms).toEqual(['Body fat', 'Fat mass', 'Lean mass']);
    expect(el.querySelector('dd')!.textContent).toMatch(/^−1\.\d\u00a0pts$/);
    expect(el.textContent).toMatch(
      /By the trend of \d+ weigh-ins with body fat/,
    );
  });

  it('without enough fat or with the switch off the card has no body block', async () => {
    for (const o of [{ fat: 2 }, { body: false }]) {
      const { data, weighings } = fatMonth(0, lose(0.4), -0.15, o);
      await card(data, weighings);
      expect(screen.queryByText('Body composition')).toBeNull();
      cleanup();
    }
  });
});
