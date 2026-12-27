import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import { addDays, type ProfileResponse } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import type { CardWeighing } from './WeightCard';
import { BURN_TODAY, burnDays, burnWeighings } from './burnFixtures';
import { CHART_MODE_KEY, WeightView } from './WeightScreen';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const TODAY = '2026-11-16';
const PROFILE: ProfileResponse = {
  profile: {
    sex: 'male',
    birthDate: '1990-03-10',
    heightCm: 180,
    weightKg: 80.2,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 73,
    deadline: null,
  },
  manual: null,
  rev: 4,
};

const w = (
  date: string,
  weightKg: number,
  status: CardWeighing['status'] = 'synced',
): CardWeighing => ({ date, weightKg, status });
/** One weighing every `every` days for `count` weighings, ending today. */
const daily = (count: number, every = 1) =>
  Array.from({ length: count }, (_, i) =>
    w(addDays(TODAY, (i - count + 1) * every), 80 + (i % 7) * 0.1),
  );

type Props = ComponentProps<typeof WeightView>;
async function show(over: Partial<Props> = {}) {
  const props: Props = {
    today: TODAY,
    units: 'metric',
    weighings: daily(30, 7),
    profile: PROFILE,
    online: true,
    onAdd: vi.fn(),
    onEdit: vi.fn(),
    onSetGoal: vi.fn(),
    onProfile: vi.fn(),
    ...over,
  };
  const r = render(
    <I18nProvider>
      <WeightView {...props} />
    </I18nProvider>,
  );
  await screen.findByRole('radiogroup', { name: 'Period' });
  return { ...r, props };
}

/** Text with the non-breaking spaces as plain ones. */
const plain = (s: string | null) => s?.replaceAll('\u00a0', ' ');
const tip = (c: HTMLElement) =>
  plain(c.querySelector('.wchart__tip')!.textContent);
const dots = (c: HTMLElement) =>
  c.querySelector('.wchart__dots')?.getAttribute('d')?.match(/M/g)?.length ?? 0;

describe('WeightView', () => {
  it('shows the scales on both tabs, not on the empty screen or under 18', async () => {
    const name = 'Weight, BMI and body fat';
    const weighings = daily(5).map((d) => ({ ...d, bodyFatPct: 20 }));
    const { props, rerender } = await show({ weighings });
    screen.getByRole('region', { name });
    fireEvent.click(screen.getByRole('radio', { name: 'Body fat' }));
    screen.getByRole('region', { name });

    const again = (over: Partial<Props>) =>
      rerender(
        <I18nProvider>
          <WeightView {...props} {...over} />
        </I18nProvider>,
      );
    again({ weighings: [] });
    expect(screen.queryByRole('region', { name })).toBeNull();
    again({
      profile: {
        ...PROFILE,
        profile: { ...PROFILE.profile, birthDate: '2010-01-01' },
      },
    });
    screen.getByRole('button', { name: 'Log weight' });
    expect(screen.queryByRole('region', { name })).toBeNull();
  });

  it('shows 3 months by default and follows the period', async () => {
    // Weekly for 30 weeks: 14 in the last 3 months, 5 in the last month.
    const { container } = await show();
    expect(screen.getByRole('radio', { name: /^3.months$/ })).toHaveProperty(
      'ariaChecked',
      'true',
    );
    expect(dots(container)).toBe(14);
    screen.getByText(/^Trend over 3 months: /);
    expect(plain(screen.getByRole('img').getAttribute('aria-label'))).toMatch(
      /^Weight chart, 3 months: latest weigh-in 80\.\d kg, trend .+ kg, goal 73 kg\.$/,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
    expect(dots(container)).toBe(5);
    screen.getByText(/^Trend over the past month: /);

    expect(
      plain(screen.getByRole('radio', { name: /^3.months$/ }).textContent),
    ).toBe('3 mo');

    // 30 weeks are shorter than a year: the trend counts from the first weighing.
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }));
    expect(dots(container)).toBe(30);
    expect(plain(screen.getByText(/^Trend since /).textContent)).toMatch(
      /^Trend since Apr 27: [+−]?\d\.\d kg$/,
    );
    expect(plain(screen.getByRole('img').getAttribute('aria-label'))).toMatch(
      /^Weight chart since Apr 27: latest weigh-in /,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(dots(container)).toBe(30);
    screen.getByText(/^Trend since Apr 27: /);
  });

  it('names the year of a first weighing in another year', async () => {
    await show({ weighings: daily(60, 7) });
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    screen.getByText(/^Trend since Sep 29, 2025: /);
  });

  it('draws only the trend above 400 weighings', async () => {
    const { container } = await show({ weighings: daily(500) });
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(container.querySelector('.wchart__dots')).toBeNull();
    expect(container.querySelector('.wchart__trend')).not.toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }));
    expect(container.querySelector('.wchart__dots')).not.toBeNull();
  });

  it('picks weighings with the keyboard and opens the pick', async () => {
    const { props, container } = await show();
    const plot = screen.getByRole('img', { name: /^Weight chart/ });
    expect(screen.queryByText('Edit')).toBeNull();
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    // From nothing picked, ← starts at the latest weighing.
    expect(tip(container)).toMatch(/^Mon, Nov 16 · 80\.\d kg/);
    expect(
      plain(container.querySelector('.wchart__live')!.textContent),
    ).toMatch(/^Mon, Nov 16 · 80\.\d kg$/);
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    fireEvent.keyDown(plot, { key: 'Enter' });
    expect(props.onEdit).toHaveBeenCalledWith('2026-11-09');
    fireEvent.keyDown(plot, { key: 'Escape' });
    expect(screen.queryByText('Edit')).toBeNull();
  });

  it('a tap picks the nearest weighing, its tip or a second tap opens it', async () => {
    const { props, container } = await show({
      weighings: [
        w('2026-08-20', 82),
        w('2026-10-01', 81),
        w('2026-11-16', 80.2),
      ],
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
    fireEvent.click(screen.getByRole('radio', { name: /^3.months$/ }));
    const plot = screen.getByRole('img', { name: /^Weight chart/ });
    // 3 months from Aug 16: 92 days over 920 px, 10 px a day.
    plot.getBoundingClientRect = () => ({ left: 0, width: 920 }) as DOMRect;
    const at = (day: number) => ({ pointerType: 'touch', clientX: day * 10 });

    fireEvent.pointerDown(plot, at(30)); // Sep 15: Aug 20 is 26 days off, Oct 1 is 16
    fireEvent.pointerUp(plot, at(30));
    expect(tip(container)).toBe('Thu, Oct 1 · 81.0 kgEdit');
    expect(props.onEdit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Edit'));
    expect(props.onEdit).toHaveBeenLastCalledWith('2026-10-01');

    fireEvent.pointerDown(plot, at(90));
    fireEvent.pointerUp(plot, at(90));
    expect(props.onEdit).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(plot, at(91));
    fireEvent.pointerUp(plot, at(91));
    expect(props.onEdit).toHaveBeenLastCalledWith('2026-11-16');
  });

  it('a row under a still mouse does not take or drop the pick of the chart (OCT-1273)', async () => {
    const { container } = await show({
      weighings: [w('2026-11-12', 81), w('2026-11-16', 80.2)],
    });
    const picked = () => container.querySelector('.wchart__tip');
    const row = screen.getByRole('button', { name: /Nov.12/ });
    const mouse = { pointerType: 'mouse', clientX: 700, clientY: 200 };

    fireEvent.keyDown(screen.getByRole('img', { name: /^Weight chart/ }), {
      key: 'ArrowLeft',
    });
    expect(tip(container)).toContain('Nov 16');
    // The page scrolled: the row came under the mouse and then left it. WebKit sends move too.
    fireEvent.pointerEnter(row, mouse);
    fireEvent.pointerMove(row, mouse);
    expect(tip(container)).toContain('Nov 16');
    fireEvent.pointerLeave(row, mouse);
    expect(tip(container)).toContain('Nov 16');

    // The mouse itself moves over the row: the row picks and drops its own pick.
    fireEvent.pointerMove(row, { ...mouse, clientX: 701 });
    expect(tip(container)).toContain('Nov 12');
    fireEvent.pointerLeave(row, mouse);
    expect(picked()).toBeNull();
  });

  it('lists weighings by month, newest first, with the change since the one before', async () => {
    const { props } = await show({
      weighings: [
        w('2025-12-30', 82),
        w('2026-10-30', 81.4),
        w('2026-11-12', 80.6),
        w('2026-11-16', 80.6, 'pending'),
      ],
    });
    const months = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(months).toEqual(['November', 'October', 'December 2025']);
    const buttons = screen.getAllByRole('button', { name: /\d.kg/ });
    // Read as date, weight, change, status (OCT-1093 §8).
    expect(plain(buttons[0]!.getAttribute('aria-label'))).toBe(
      'Mon, Nov 16, 80.6 kg, 0.0, waiting to sync',
    );
    const rows = buttons.map((b) => plain(b.textContent));
    expect(rows).toEqual([
      'Mon, Nov 16waiting to sync0.080.6 kg',
      'Thu, Nov 12−0.880.6 kg',
      'Fri, Oct 30−0.681.4 kg',
      'Tue, Dec 3082.0 kg',
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Thu,.Nov.12/ }));
    expect(props.onEdit).toHaveBeenCalledWith('2026-11-12');
  });

  describe('a long gap before the period (OCT-1406)', () => {
    const today = '2026-12-27';
    const weighings = [
      w('2026-05-12', 75),
      ...Array.from({ length: 53 }, (_, i) =>
        w(addDays('2026-11-05', i), 78 - (1.8 * i) / 52),
      ),
    ].map((x, i) => ({ ...x, bodyFatPct: i ? 25 - i / 50 : 15 }));
    const label = () =>
      plain(screen.getByRole('img').getAttribute('aria-label'));

    it('counts from the first weigh-in inside and says since when', async () => {
      await show({ today, weighings });
      const line = plain(screen.getByText(/^Trend since /).textContent)!;
      expect(line).toMatch(/^Trend since Nov 5: −(0\.9|1\.\d) kg$/);
      expect(label()).toMatch(
        /^Weight chart since Nov 5: latest weigh-in 76\.2 kg, trend −/,
      );
      fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
      screen.getByText(/^Trend over the past month: −/);
      for (const name of ['Year', 'All']) {
        fireEvent.click(screen.getByRole('radio', { name }));
        screen.getByText(/^Trend since May 12: \+/);
      }
    });

    it('body fat too', async () => {
      localStorage.setItem(CHART_MODE_KEY, 'fat');
      await show({ today, weighings });
      screen.getByText('Trend since Nov 5:');
      expect(label()).toMatch(/, trend since Nov 5 −/);
      fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
      screen.getByText('Trend over the past month:');
      expect(label()).toMatch(/, trend −/);
    });

    it('one weigh-in in the period: the chart without a change', async () => {
      await show({
        today,
        weighings: [
          w('2026-05-10', 75),
          w('2026-05-11', 75),
          w('2026-05-12', 75),
          w('2026-12-20', 78),
        ],
      });
      expect(label()).toBe(
        'Weight chart since Dec 20: latest weigh-in 78.0 kg, goal 73 kg.',
      );
      expect(screen.queryByText(/^Trend |^The trend appears/)).toBeNull();
    });
  });

  it('one weighing: no trend yet', async () => {
    const { container } = await show({ weighings: [w(TODAY, 80.2)] });
    screen.getByText('The trend appears after your third weigh-in');
    screen.getByText('First weigh-in');
    expect(container.querySelector('.wchart__last')).not.toBeNull();
    expect(container.querySelector('.wchart__trend')).toBeNull();
  });

  it('a period without weigh-ins: a line instead of the chart, no trend, no legend', async () => {
    const { container } = await show({
      weighings: [w(addDays(TODAY, -200), 81), w(addDays(TODAY, -150), 80.5)],
    });
    screen.getByText('No weigh-ins in 3 months');
    expect(container.querySelector('.wchart__area')).toBeNull();
    expect(container.querySelector('.weight-screen__legend')).toBeNull();
    expect(screen.queryByText(/^Trend over/)).toBeNull();
    expect(container.querySelector('.weight-card__goal')).not.toBeNull();
    screen.getByRole('button', { name: 'Log weight' });
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }));
    expect(container.querySelector('.wchart__area')).not.toBeNull();
  });

  it('empty: an invitation, no chart', async () => {
    const onAdd = vi.fn();
    render(
      <I18nProvider>
        <WeightView
          today={TODAY}
          units="metric"
          weighings={[]}
          profile={PROFILE}
          online
          onAdd={onAdd}
          onEdit={vi.fn()}
          onSetGoal={vi.fn()}
          onProfile={vi.fn()}
        />
      </I18nProvider>,
    );
    await screen.findByText('No weigh-ins yet');
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(onAdd).toHaveBeenCalled();
  });

  it('10 years of daily weighings: 121 months, only the trend', async () => {
    const { container } = await show({ weighings: daily(3650) });
    expect(container.querySelectorAll('.weight-screen__month')).toHaveLength(
      121,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(container.querySelector('.wchart__dots')).toBeNull();
  });

  it('«Actual expenditure» under «Add weigh-in», not for minors', async () => {
    const days = Array.from({ length: 21 }, (_, i) => ({
      date: addDays(TODAY, i - 21),
      meals: 1,
      kcal: 2000,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
    }));
    await show({ days, normKcal: 1800 });
    const block = screen.getByRole('region', { name: 'Actual expenditure' });
    expect(
      screen
        .getByRole('button', { name: 'Log weight' })
        .compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    cleanup();
    await show({
      days,
      normKcal: 1800,
      profile: {
        ...PROFILE,
        profile: { ...PROFILE.profile, birthDate: '2010-01-01' },
      },
    });
    expect(
      screen.queryByRole('region', { name: 'Actual expenditure' }),
    ).toBeNull();
  });

  describe('body fat (OCT-1098)', () => {
    /** Weekly weighings, body fat on the last `n` of them, falling 0.2 points a week. */
    const withFat = (n: number) =>
      daily(30, 7).map((x, i) =>
        i >= 30 - n ? { ...x, bodyFatPct: 26 - (i - 30 + n) * 0.2 } : x,
      );
    const fatTab = () => screen.getByRole('radio', { name: 'Body fat' });
    const rows = (c: HTMLElement) =>
      [...c.querySelectorAll('.weight-screen__fat-change div')].map((d) =>
        plain(d.textContent),
      );

    it('without body fat the screen has no switch', async () => {
      const { container } = await show();
      expect(screen.queryByRole('radiogroup', { name: 'Chart' })).toBeNull();
      expect(container.querySelector('.wchart--fat')).toBeNull();
    });

    it('switches to body fat, keeps the choice on the device', async () => {
      const { container } = await show({ weighings: withFat(10) });
      expect(screen.getByRole('radio', { name: 'Weight' }).ariaChecked).toBe(
        'true',
      );
      fireEvent.click(fatTab());
      expect(localStorage.getItem(CHART_MODE_KEY)).toBe('fat');
      screen.getByRole('region', { name: 'Body fat' });
      // 24.2% today; the period started before the fat history, so from its first day.
      expect(
        plain(container.querySelector('.weight-card__big')!.textContent),
      ).toMatch(/^24\.2%body fat · today$/);
      screen.getByRole('img', {
        name: /^Body fat chart: 10 readings, trend since Sep.14 −/,
      });
      expect(dots(container)).toBe(10);
      expect(rows(container)).toEqual([
        expect.stringMatching(/^Body fat−\d\.\d pts$/),
        expect.stringMatching(/^Fat mass−\d\.\d kg$/),
        expect.stringMatching(/^Lean mass[+−]?\d\.\d kg$/),
      ]);
      screen.getByText(/^Home scales estimate body fat roughly/);
      cleanup();
      await show({ weighings: withFat(10) });
      expect(fatTab().ariaChecked).toBe('true');
    });

    it('below 3 values: no trend, no change rows', async () => {
      localStorage.setItem(CHART_MODE_KEY, 'fat');
      const { container } = await show({ weighings: withFat(2) });
      screen.getByText('The trend appears after 3 weigh-ins with body fat');
      expect(rows(container)).toEqual([]);
      expect(
        container.querySelector('.weight-card__now .weight-card__muted'),
      ).toBeNull();
    });

    it('masses in pounds, body fat in points', async () => {
      localStorage.setItem(CHART_MODE_KEY, 'fat');
      const { container } = await show({ weighings: withFat(10), units: 'us' });
      expect(rows(container)[0]).toMatch(/pts$/);
      expect(rows(container)[1]).toMatch(/ lb$/);
      expect(rows(container)[2]).toMatch(/ lb$/);
    });

    it('a saved «fat» without any body fat shows the weight', async () => {
      localStorage.setItem(CHART_MODE_KEY, 'fat');
      await show();
      screen.getByRole('region', { name: 'Weight' });
    });
  });

  describe('body fat goal (OCT-1240)', () => {
    beforeEach(() => localStorage.setItem(CHART_MODE_KEY, 'fat'));
    const goal = (over: Partial<ProfileResponse['profile']> = {}) => ({
      ...PROFILE,
      profile: { ...PROFILE.profile, targetFatPct: 15, ...over },
    });
    /** Weekly for 20 weeks: weight and body fat move evenly to the last pair. */
    const line = (
      [kg0, fat0]: [number, number],
      [kg1, fat1]: [number, number],
      ago = 0,
    ) =>
      Array.from({ length: 20 }, (_, i) => ({
        ...w(addDays(TODAY, (i - 19) * 7 - ago), kg0 + ((kg1 - kg0) * i) / 19),
        bodyFatPct: fat0 + ((fat1 - fat0) * i) / 19,
      }));
    const now = (c: HTMLElement) =>
      plain(c.querySelector('.weight-card__now')!.textContent);
    const banners = (c: HTMLElement) =>
      [...c.querySelectorAll('.banner__title')].map((b) =>
        plain(b.textContent),
      );
    const LOSING = line([88, 27], [82, 22]);

    it('no goal, under 18 or no direction: the tab is as before', async () => {
      const profiles = [
        PROFILE,
        goal({ birthDate: '2010-01-01' }),
        goal({ goal: null }),
      ];
      for (const profile of profiles) {
        const { container } = await show({ profile, weighings: LOSING });
        expect(now(container)).toMatch(/^22\.0%body fat · today/);
        expect(container.querySelector('.wchart__goal')).toBeNull();
        expect(
          container.querySelectorAll('.weight-screen__fat-change div'),
        ).toHaveLength(3);
        expect(screen.queryByText(/^Goal/)).toBeNull();
        cleanup();
      }
    });

    it('to lose: fat lost over the picked period, left, the dashed goal', async () => {
      const { container, props } = await show({
        profile: goal(),
        weighings: LOSING,
        units: 'us',
      });
      const head =
        /^(\d+\.\d) lbof fat lost · \d+\.\d lb to go22\.\d% → goal 15%$/;
      const quarter = now(container)!.match(head)![1]!;
      screen.getByText('Goal 15%');
      screen.getByRole('img', { name: /^Body fat chart: .*, goal 15%\.$/ });
      screen.getByText(/^Lean mass is everything except fat/);
      expect(
        container.querySelectorAll('.weight-screen__fat-change div'),
      ).toHaveLength(4);
      fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
      const month = now(container)!.match(head)![1]!;
      expect(Number(month)).toBeLessThan(Number(quarter));

      expect(
        plain(container.querySelector('.weight-card__goal')!.textContent),
      ).toBe('Goal: 15% body fat · 160.9 lbEdit');
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      expect(props.onSetGoal).toHaveBeenCalledOnce();
    });

    it('to lose: fat went up', async () => {
      const { container } = await show({
        profile: goal(),
        weighings: line([80, 20], [83, 23]),
      });
      expect(now(container)).toMatch(/kgof fat gained · /);
    });

    it('to gain: lean mass first; fat growing faster is said once', async () => {
      const { container } = await show({
        profile: goal({ goal: 'gain', targetWeightKg: 90, targetFatPct: 20 }),
        weighings: line([75, 18], [80, 22]),
      });
      expect(now(container)).toMatch(
        /^[+−]\d\.\d kglean mass · fat \+\d\.\d kg\+\d+\.\d kg to go · body fat 21\.\d%, goal 20%$/,
      );
      expect(banners(container)).toEqual([
        'Fat is growing faster than lean mass',
      ]);
    });

    it('to maintain: the percentage and both masses, no old goal weight', async () => {
      const { container } = await show({
        profile: goal({ goal: 'maintain' }),
        weighings: line([80, 24], [80, 22]),
      });
      expect(now(container)).toMatch(
        /^22\.\d%body fat · goal 15%Fat mass \d+\.\d kg, lean mass \d+\.\d kg$/,
      );
      expect(
        container.querySelector('.weight-card__goal')!.textContent,
      ).not.toContain('73');
    });

    it('losing lean mass: a message with the numbers', async () => {
      const { container } = await show({
        profile: goal(),
        weighings: line([92, 25], [82, 24]),
      });
      expect(banners(container)).toEqual([
        'A good part of the weight lost is lean mass',
      ]);
      expect(plain(container.querySelector('.banner')!.textContent)).toMatch(
        /Of −\d\.\d kg over 3 months, −\d\.\d kg was lean mass\./,
      );
    });

    it('one old reading: rough, dated, never reached', async () => {
      const { container } = await show({
        profile: goal(),
        weighings: [
          { ...w(addDays(TODAY, -40), 82), bodyFatPct: 14 },
          w(TODAY, 81),
        ],
      });
      expect(now(container)).toMatch(/^14%body fat · 40 days ago/);
      screen.getByText(/Rough, from one reading\.$/);
      expect(banners(container)).toEqual(['Last body fat reading: Oct 7']);
    });

    it('fat reached, weight not: removes only the fat goal, not offline', async () => {
      const onRemoveFatGoal = vi.fn(async () => true);
      const over = {
        profile: goal({ targetWeightKg: 70 }),
        weighings: line([82, 18], [78, 13]),
        onRemoveFatGoal,
      };
      const { container } = await show(over);
      expect(banners(container)).toEqual(['Body fat goal reached: 15%']);
      expect(now(container)).toMatch(/of fat lostNow 13\.\d%$/);
      fireEvent.click(screen.getByRole('button', { name: 'Remove goal' }));
      expect(onRemoveFatGoal).toHaveBeenCalledOnce();
      fireEvent.click(screen.getByRole('radio', { name: 'Weight' }));
      screen.getByText(/to go by trend$/);
      cleanup();
      localStorage.setItem(CHART_MODE_KEY, 'fat');
      await show({ ...over, online: false });
      const off = screen.getByRole('button', { name: 'Remove goal' });
      expect(off.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(off);
      expect(onRemoveFatGoal).toHaveBeenCalledOnce();
    });

    it('«Remove goal» keeps the focus on failure, moves it to the tab on success (OCT-1327)', async () => {
      const saves: ((ok: boolean) => void)[] = [];
      const onRemoveFatGoal = vi.fn(
        () => new Promise<boolean>((resolve) => saves.push(resolve)),
      );
      const over = {
        profile: goal({ targetWeightKg: 70 }),
        weighings: line([82, 18], [78, 13]),
        onRemoveFatGoal,
      };
      const { props, rerender } = await show(over);
      const again = (next: Partial<Props>) =>
        rerender(
          <I18nProvider>
            <WeightView {...props} {...next} />
          </I18nProvider>,
        );
      const button = screen.getByRole('button', { name: 'Remove goal' });
      button.focus();
      fireEvent.click(button);
      fireEvent.click(button);
      expect(onRemoveFatGoal).toHaveBeenCalledOnce();
      expect(button.getAttribute('aria-busy')).toBe('true');

      // The network is lost while saving, and the save fails.
      again({ online: false });
      await act(async () => saves[0]!(false));
      expect(document.activeElement).toBe(button);
      expect(button.getAttribute('aria-busy')).toBeNull();
      expect(button.getAttribute('aria-disabled')).toBe('true');

      again({ online: true });
      fireEvent.click(button);
      // The goal leaves the profile before the save resolves.
      again({ profile: goal({ targetFatPct: null }) });
      expect(document.activeElement).toBe(document.body);
      await act(async () => saves[1]!(true));
      expect(document.activeElement).toBe(
        screen.getByRole('radio', { name: 'Body fat' }),
      );
    });

    it('«Remove goal» leaves the focus where the user moved it (OCT-1327)', async () => {
      let done!: (ok: boolean) => void;
      await show({
        profile: goal({ targetWeightKg: 70 }),
        weighings: line([82, 18], [78, 13]),
        onRemoveFatGoal: () => new Promise<boolean>((r) => (done = r)),
      });
      const button = screen.getByRole('button', { name: 'Remove goal' });
      button.focus();
      fireEvent.click(button);
      const month = screen.getByRole('radio', { name: 'Month' });
      month.focus();
      await act(async () => done(true));
      expect(document.activeElement).toBe(month);
    });

    it('weight reached, fat not', async () => {
      const { container } = await show({
        profile: goal({ targetWeightKg: 79 }),
        weighings: line([84, 24], [76, 20]),
      });
      expect(banners(container)).not.toContain('Body fat goal reached: 15%');
      expect(now(container)).toContain('goal 15%');
      fireEvent.click(screen.getByRole('radio', { name: 'Weight' }));
      expect(
        container.querySelector('.weight-card__goal')!.textContent,
      ).toMatch(/reached/i);
    });

    it('no readings: the goal and where to get them; Health only in the app', async () => {
      const onHealth = vi.fn();
      const props = { profile: goal(), weighings: daily(5) };
      render(
        <I18nProvider>
          <WeightView
            today={TODAY}
            units="metric"
            online
            onAdd={vi.fn()}
            onEdit={vi.fn()}
            onSetGoal={vi.fn()}
            onProfile={vi.fn()}
            onHealth={onHealth}
            {...props}
          />
        </I18nProvider>,
      );
      await screen.findByText('Goal set, no readings yet');
      screen.getByRole('button', { name: 'Log weight and body fat' });
      fireEvent.click(
        screen.getByRole('button', { name: 'Connect Apple Health' }),
      );
      expect(onHealth).toHaveBeenCalledOnce();
      expect(screen.queryByRole('status')).toBeNull();
      cleanup();
    });
  });
});

it('missing fields and the norm open the profile, not the goal (OCT-1324)', async () => {
  const { props } = await show({
    profile: {
      ...PROFILE,
      profile: { ...PROFILE.profile, birthDate: null, heightCm: null },
    },
    days: burnDays(2000),
    weighings: burnWeighings(28).map((w) => ({ ...w, status: 'synced' })),
    today: BURN_TODAY,
    normKcal: null,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Fill in profile' }));
  fireEvent.click(screen.getByRole('button', { name: 'Set' }));
  expect(props.onProfile).toHaveBeenCalledTimes(2);
  expect(props.onSetGoal).not.toHaveBeenCalled();
});

describe('WeightView: import row (OCT-1093 I)', () => {
  it('opens the import at the end of the list, not offline', async () => {
    const onImport = vi.fn();
    await show({ onImport });
    const row = screen.getByRole('button', {
      name: /^Import weigh-ins from CSV/,
    });
    fireEvent.click(row);
    expect(onImport).toHaveBeenCalledTimes(1);

    cleanup();
    await show({ onImport, online: false });
    fireEvent.click(
      screen.getByRole('button', { name: /^Import weigh-ins from CSV/ }),
    );
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('opens the import from the empty screen, not offline (OCT-1106)', async () => {
    const onImport = vi.fn();
    const empty = (online: boolean) =>
      render(
        <I18nProvider>
          <WeightView
            today={TODAY}
            units="metric"
            weighings={[]}
            profile={PROFILE}
            online={online}
            onAdd={vi.fn()}
            onEdit={vi.fn()}
            onSetGoal={vi.fn()}
            onProfile={vi.fn()}
            onImport={onImport}
          />
        </I18nProvider>,
      );
    empty(true);
    fireEvent.click(
      await screen.findByRole('button', { name: /^Import weigh-ins from CSV/ }),
    );
    expect(onImport).toHaveBeenCalledTimes(1);

    cleanup();
    empty(false);
    const row = await screen.findByRole('button', {
      name: /^Import weigh-ins from CSV/,
    });
    expect(row.textContent).toContain(
      'Needs a connection: the file is read on the server',
    );
    fireEvent.click(row);
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('no row without the handler', async () => {
    await show();
    expect(screen.queryByText('Import weigh-ins from CSV')).toBeNull();
  });
});

describe('WeightView: source of a weighing from Health (OCT-1141)', () => {
  const diary = [
    { ...w('2026-11-13', 80.8), healthId: 'hc:13' },
    w('2026-11-14', 80.6),
    { ...w('2026-11-15', 80.4), healthId: 'hk:15', healthEdited: true },
    { ...w('2026-11-16', 80.2), bodyFatPct: 25.4, healthId: 'hk:16' },
  ];
  const label = (day: RegExp) =>
    plain(screen.getByRole('button', { name: day }).getAttribute('aria-label'));

  it('marks an unedited one with its platform, not an edited or hand-entered one', async () => {
    await show({ weighings: diary });
    expect(label(/^Mon,.Nov.16/)).toBe(
      'Mon, Nov 16, 80.2 kg, body fat 25.4%, −0.2, from Apple Health',
    );
    expect(label(/^Fri,.Nov.13/)).toMatch(/, from Health Connect$/);
    expect(label(/^Sat,.Nov.14/)).not.toMatch(/from/);
    expect(label(/^Sun,.Nov.15/)).not.toMatch(/from/);
    expect(
      [...document.querySelectorAll('.health-mark')].map((m) => m.textContent),
    ).toEqual(['Apple Health', 'Health Connect']);
  });

  it('a wide screen shows a table with the Source column', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    try {
      const { props } = await show({
        weighings: [w('2025-12-26', 81), ...diary],
      });
      const rows = screen
        .getAllByRole('row')
        .map((r) =>
          [...r.children].map((c) => plain(c.textContent)).join(' | '),
        );
      expect(rows).toEqual([
        'When | Weight | Body fat | Source',
        'Mon, Nov 16 | 80.2 kg | 25.4% | Apple Health',
        'Sun, Nov 15 | 80.4 kg | — | —',
        'Sat, Nov 14 | 80.6 kg | — | —',
        'Fri, Nov 13 | 80.8 kg | — | Health Connect',
        'Dec 26, 2025 | 81.0 kg | — | —',
      ]);
      fireEvent.click(screen.getByRole('button', { name: /^Sun,.Nov.15/ }));
      expect(props.onEdit).toHaveBeenCalledWith('2026-11-15');
      // OCT-1173: no month titles in the table, so a row of another year shows the year.
      expect(label(/^Dec.26,.2025/)).toBe('Dec 26, 2025, 81.0 kg');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('in Russian a row of another year shows the year too', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    try {
      render(
        <I18nProvider>
          <WeightView
            today={TODAY}
            units="metric"
            weighings={[w('2025-12-26', 81), ...diary]}
            profile={PROFILE}
            online
            onAdd={vi.fn()}
            onEdit={vi.fn()}
            onSetGoal={vi.fn()}
            onProfile={vi.fn()}
          />
        </I18nProvider>,
      );
      await screen.findByRole('columnheader', { name: 'Когда' });
      const days = screen
        .getAllByRole('row')
        .slice(1)
        .map((r) => plain(r.children[0]!.textContent));
      expect(days[0]).toMatch(/^Пн, 16 нояб\.?$/);
      expect(days.at(-1)).toBe('26 дек. 2025 г.');
      expect(
        plain(
          screen
            .getByRole('button', { name: /^26.дек/ })
            .getAttribute('aria-label'),
        ),
      ).toMatch(/^26 дек\. 2025 г\., 81,0 кг/);
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem(LOCALE_STORAGE_KEY);
    }
  });
});
