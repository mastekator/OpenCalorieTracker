import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import {
  actualExpenditure,
  addDays,
  calculateNorm,
  suggestNorm,
  weekOf,
  type AccountSettings,
  type MeResponse,
  type ProfileRequest,
  type ProfileResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { emitChange } from '../../data/changes';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { maintenancePlan } from '../profile/goalReached';
import { CheckinScreen, CheckinView } from './CheckinScreen';
import {
  CHECKIN_ENERGY,
  CHECKIN_NORM,
  CHECKIN_PROFILE,
  CHECKIN_SETTINGS,
  CHECKIN_TODAY,
  checkinAfterGap,
  checkinDays,
  checkinOf,
  checkinWaits,
  checkinWeighings,
} from './checkinFixtures';

type Props = ComponentProps<typeof CheckinView>;
const props = (over: Partial<Props> = {}): Props => ({
  c: checkinOf(),
  today: CHECKIN_TODAY,
  normKcal: CHECKIN_NORM.kcal,
  adaptiveAt: null,
  snoozedUntil: null,
  units: 'metric',
  online: true,
  onApply: vi.fn(),
  onKeep: vi.fn(),
  maintenance: { kcal: 2390, burn: true },
  maintained: false,
  onMaintain: vi.fn(),
  onContinue: vi.fn(),
  onLogWeight: vi.fn(),
  onSetGoal: vi.fn(),
  onProfile: vi.fn(),
  activityLevel: CHECKIN_PROFILE.activity,
  onReport: vi.fn(),
  ...over,
});
const show = (over: Partial<Props> = {}) =>
  renderLoaded(
    <I18nProvider>
      <CheckinView {...props(over)} />
    </I18nProvider>,
  );
const conclusion = () =>
  screen.getByRole('region', { name: 'Conclusion' }).textContent ?? '';
const page = () => document.body.textContent ?? '';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CheckinView (OCT-895)', () => {
  it('AC-1.5: four fact rows, then the suggestion with Apply and Keep as is', async () => {
    const p = props();
    await show(p);
    expect(page()).toMatch(/November\s16[\s\u2060]*–[\s\u2060]*22/);
    for (const label of [
      'Week',
      'Weight',
      'Pace to goal',
      'Actual expenditure',
    ])
      expect(
        screen.getByRole('button', { name: new RegExp(label) }),
      ).toBeTruthy();
    expect(page()).toContain('2,000 kcal a day');
    expect(page()).toContain('7 of 7 days\u00a0· 400 kcal below target');
    expect(page()).toMatch(/−0\.3\skg this week/);
    expect(conclusion()).toContain('Suggested new target');
    expect(conclusion()).toContain('You burn less than the formula assumes');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(p.onApply).toHaveBeenCalledWith(
      (p.c.conclusion as { suggestion: unknown }).suggestion,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Keep as is' }));
    expect(p.onKeep).toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Detailed report for this week' }),
    );
    expect(p.onReport).toHaveBeenCalled();
    expect(page()).toContain('Not medical advice. Targets are approximate.');
  });

  it('offline: Apply is off with the existing hint, the data line says so', async () => {
    await show({ online: false });
    expect(
      (screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(conclusion()).toContain('Needs a connection');
    expect(page()).toContain('Offline\u00a0· from the data on this device');
  });

  it('after the answer: kept until Monday, or applied', async () => {
    const snoozed = addDays(CHECKIN_TODAY, 7);
    await show({
      c: checkinOf({
        settings: { ...CHECKIN_SETTINGS, normSnoozedUntil: snoozed },
      }),
      snoozedUntil: snoozed,
    });
    expect(conclusion()).toContain('Target stays at 2,400 kcal');
    expect(conclusion()).toMatch(/Monday, November\s30/);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    cleanup();

    await show({
      c: checkinOf({
        norm: { ...CHECKIN_NORM, kcal: 2150 },
        settings: { ...CHECKIN_SETTINGS, adaptiveAt: CHECKIN_TODAY },
      }),
      normKcal: 2150,
      adaptiveAt: CHECKIN_TODAY,
    });
    expect(conclusion()).toContain('Target set to 2,150 kcal');
    expect(conclusion()).toMatch(/Based on actual expenditure, November\s23/);
  });

  it.each([
    ['spike_up', 'Your weight recently went up and is coming back'],
    ['spike_down', 'Your weight recently dipped and is coming back'],
    ['not_tried', 'You averaged 2,612 kcal a day over 3 weeks'],
    ['not_repeated', 'You may be burning less than we estimated'],
  ] as const)('wait, %s: the reason, no buttons', async (reason, text) => {
    await show({ c: checkinWaits(reason) });
    expect(conclusion()).toContain('Keeping your target for now');
    expect(conclusion()).toContain(text);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep as is' })).toBeNull();
  });

  it('after «Apply» the untried new target reads «Target set to», for 7 days (OCT-1445)', async () => {
    const at = async (ago: number) => {
      const adaptiveAt = addDays(CHECKIN_TODAY, -ago);
      const c = checkinOf({
        days: checkinDays(2400),
        weighings: checkinWeighings(60, 0),
        norm: { ...CHECKIN_NORM, kcal: 2150 },
        settings: { ...CHECKIN_SETTINGS, adaptiveAt },
      });
      expect(c.conclusion).toMatchObject({ kind: 'wait', reason: 'not_tried' });
      await show({ c, normKcal: 2150, adaptiveAt });
      const text = conclusion();
      cleanup();
      return text;
    };
    for (const ago of [0, 3, 6])
      expect(await at(ago), `${ago}`).toContain('Target set to 2,150 kcal');
    expect(await at(7)).toContain('Keeping your target for now');
  });

  it('the target fits: no buttons', async () => {
    const e = actualExpenditure(
      checkinDays(2000),
      checkinWeighings(60),
      CHECKIN_TODAY,
    );
    const kcal = suggestNorm(e, CHECKIN_PROFILE, null, CHECKIN_TODAY)!.kcal;
    await show({
      c: checkinOf({ norm: { ...CHECKIN_NORM, kcal } }),
      normKcal: kcal,
    });
    expect(conclusion()).toContain('Your target fits');
    expect(conclusion()).toContain('planned deficit');
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('not enough data: rows are plain text and the conclusion lists what is missing', async () => {
    await show({
      c: checkinOf({ weighings: checkinWeighings(6, -0.05, 3) }),
    });
    expect(screen.queryByRole('button', { name: /Pace to goal/ })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Actual expenditure/ }),
    ).toBeNull();
    expect(page()).toMatch(/Weigh in \d more time/);
    expect(conclusion()).toContain('Not enough data yet to judge your target');
    expect(conclusion()).toMatch(/Weigh in \d more time/);
  });

  it('one weigh-in after a long gap: «Not enough data yet», no button (OCT-1408)', async () => {
    await show({
      c: checkinOf({ weighings: checkinAfterGap('2026-11-22') }),
    });
    const row = screen.getByText('Weight', {
      selector: '.checkin__l',
    }).parentElement!;
    expect(row.textContent).toContain('Not enough data yet');
    expect(page()).not.toMatch(/No weigh\u2060-\u2060ins/);
    expect(screen.queryByRole('button', { name: 'Log weight' })).toBeNull();
  });

  it.each([
    [checkinAfterGap('2026-11-18'), 'Nov 18'],
    [checkinWeighings(60), 'Nov 16'],
    [checkinWeighings(60).filter((w) => !/-1[56]$/.test(w.date)), 'Nov 16'],
  ])('the weight sheet names the day the count starts: %#', async (w, day) => {
    await show({ c: checkinOf({ weighings: w }) });
    fireEvent.click(screen.getByRole('button', { name: /^Weight/ }));
    const sheet = await screen.findByRole('dialog', { name: 'How it works' });
    expect(sheet.textContent?.replaceAll('\u00a0', ' ')).toContain(
      `Trend on ${day}`,
    );
  });

  it('no target, no goal, no weigh-ins: the action of each', async () => {
    const p = props({
      c: checkinOf({
        norm: null,
        profile: { ...CHECKIN_PROFILE, goal: null, targetWeightKg: null },
        weighings: checkinWeighings(60).filter((w) => w.date < '2026-11-16'),
      }),
      normKcal: null,
    });
    await show(p);
    expect(conclusion()).toContain('No target set');
    expect(page()).not.toContain('below target');
    expect(page()).toContain('no goal set');
    expect(page()).toMatch(/No weigh\u2060-\u2060ins/);
    fireEvent.click(screen.getByRole('button', { name: 'Set a target' }));
    expect(p.onProfile).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
    expect(p.onSetGoal).toHaveBeenCalledOnce();
    expect(p.onProfile).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(p.onLogWeight).toHaveBeenCalled();
  });

  it('goal reached: the maintenance target, Switch and Continue as is (AC-3.5)', async () => {
    const p = props({
      c: checkinOf({ profile: { ...CHECKIN_PROFILE, targetWeightKg: 88 } }),
    });
    await show(p);
    expect(conclusion()).toContain('Goal reached');
    // The last trend of 60 days losing 0.05 kg a day from 90.
    expect(conclusion()).toMatch(/Trend 87\.\d.kg: your goal weight is 88\.0/);
    expect(conclusion()).toContain(
      'On maintenance your target will be 2,390 kcal a day: your actual expenditure.',
    );
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Switch to maintenance' }),
    );
    expect(p.onMaintain).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue as is' }));
    expect(p.onContinue).toHaveBeenCalledWith(88);
  });

  it.each([
    ['lose', 75],
    ['gain', 85],
  ] as const)(
    'goal reached (%s) before the pace is ready: the trend, not the goal weight (OCT-1417)',
    async (goal, kg) => {
      const weighings = checkinWeighings(3).map((w) => ({
        ...w,
        weightKg: kg,
      }));
      const p = props({
        c: checkinOf({ profile: { ...CHECKIN_PROFILE, goal }, weighings }),
      });
      expect(p.c.pace.status).toBe('insufficient');
      await show(p);
      expect(conclusion()).toMatch(
        new RegExp(`Trend ${kg}\\.0.kg: your goal weight is 80\\.0`),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Continue as is' }));
      expect(p.onContinue).toHaveBeenCalledWith(80);
    },
  );

  it('goal reached without expenditure and offline: the formula, Switch off (E-10, E-12)', async () => {
    await show({
      c: checkinOf({ profile: { ...CHECKIN_PROFILE, targetWeightKg: 88 } }),
      maintenance: { kcal: 2700, burn: false },
      online: false,
    });
    expect(conclusion()).toContain('by the formula');
    expect(
      (
        screen.getByRole('button', {
          name: 'Switch to maintenance',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(conclusion()).toContain('Needs a connection');
    expect(
      (
        screen.getByRole('button', {
          name: 'Continue as is',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('after the switch: You’re on maintenance', async () => {
    await show({
      c: checkinOf({
        profile: { ...CHECKIN_PROFILE, goal: 'maintain', targetWeightKg: null },
      }),
      normKcal: 2390,
      maintained: true,
    });
    expect(conclusion()).toContain('You’re on maintenance');
    expect(conclusion()).toContain('target 2,390 kcal a day');
  });

  it('AC-1.6: a row opens «How it works» in the user’s numbers', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /^Week/ }));
    const sheet = await screen.findByRole('dialog', { name: 'How it works' });
    expect(sheet.textContent).toContain('7 of 7');
    expect(sheet.textContent).toContain('14,000 ÷ 7');
  });

  it.each([
    // Rounded on its own the change is 0.0 here, next to «87.2 → 87.1».
    ['metric', 87.15, 87.14, '87.2', '87.1', '−0.1', 'kg'],
    ['metric', 87.44, 87.06, '87.4', '87.1', '−0.3', 'kg'],
    ['metric', 87.14, 87.06, '87.1', '87.1', '0.0', 'kg'],
    // 192.04 → 191.96 lb.
    ['us', 87.108, 87.072, '192.0', '192.0', '0.0', 'lb'],
    // 192.06 → 192.04 lb.
    ['us', 87.117, 87.108, '192.1', '192.0', '−0.1', 'lb'],
    ['us', 87.5, 87.1, '192.9', '192.0', '−0.9', 'lb'],
  ] as const)(
    'the weight change equals the shown ends: %s %f → %f (OCT-1418)',
    async (units, startKg, endKg, from, to, delta, unit) => {
      const c = checkinOf();
      if (c.weight.status !== 'ok') throw new Error('weight');
      const weight = { ...c.weight, startKg, endKg, changeKg: endKg - startKg };
      await show({ c: { ...c, weight }, units });
      const row = screen.getByRole('button', { name: /^Weight/ });
      const text = row.textContent!.replaceAll('\u00a0', ' ');
      expect(text).toContain(`Weight${delta} ${unit} this week`);
      expect(text).toContain(`${from} → ${to} ${unit}`);
      fireEvent.click(row);
      const s = (
        await screen.findByRole('dialog', { name: 'How it works' })
      ).textContent!.replaceAll('\u00a0', ' ');
      expect(s).toContain(`${from} ${unit}`);
      expect(s).toContain(`${to} ${unit}`);
      expect(s).toContain(`Change this week${delta} ${unit}`);
    },
  );

  it('the pace sheet: the window, the plan and what is left, from the check-in itself', async () => {
    const c = checkinOf();
    if (c.pace.status !== 'ok') throw new Error('pace');
    await show({ c });
    fireEvent.click(screen.getByRole('button', { name: /^Pace to goal/ }));
    const s = (await screen.findByRole('dialog', { name: 'How it works' }))
      .textContent!;
    expect(s).toMatch(/Pace−0\.35\skg a weekOct.12.*Nov.22, 42 days/);
    expect(s).toContain(
      `trend ${c.pace.trendKg.toFixed(1)} − goal weight 80.0`,
    );
    expect(s).toContain('uses every weigh-in in this period');
    expect(s).not.toContain('21 days');
  });
});

describe('CheckinView: activity (OCT-1340)', () => {
  type Level = keyof typeof CHECKIN_ENERGY;
  const item = () =>
    screen.getByRole('button', { name: /^Activity/ }).closest('li')!;
  const open = async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Activity/ }));
    return (await screen.findByRole('dialog', { name: 'How it works' }))
      .textContent!;
  };

  it('AC-4.11: without counted days there is no row', async () => {
    await show();
    expect(page()).not.toContain('Activity');
  });

  it.each<[Level, string, string | null]>([
    [
      'dropped',
      '310 kcal a day90 kcal less than usual\u00a0· based on 6 of 7 days',
      'Your quietest day is Wednesday, about 140 kcal.',
    ],
    [
      'profile_low',
      '160 kcal a dayless than your target assumes\u00a0· based on 6 of 7 days',
      'Your quietest day is Wednesday, about 80 kcal.',
    ],
    [
      'usual',
      '390 kcal a dayabout the same as usual\u00a0· based on 6 of 7 days',
      'Pick two days this week',
    ],
    [
      'above',
      '500 kcal a day100 kcal more than usual\u00a0· based on 6 of 7 days',
      null,
    ],
    ['gap', '120 kcal a dayMuch less data than usual.', null],
    ['few', 'Not enough data yet3 of 7 days so far', null],
    ['no_baseline', '390 kcal a daybased on 6 of 7 days', null],
  ])(
    '%s: the row right after «Week» and its step',
    async (level, text, step) => {
      // Slower than the plan, so «usual» has a step too.
      const c = checkinOf({
        energy: CHECKIN_ENERGY[level],
        weighings: checkinWeighings(60, -0.01),
      });
      expect(c.activity?.level).toBe(level);
      await show({ c });
      const rows = screen.getAllByRole('listitem');
      expect(rows[1]).toBe(item());
      expect(item().textContent).toContain(text);
      if (step) expect(item().textContent).toContain(step);
      else expect(item().textContent).not.toContain('Next step');
      expect(item().querySelector('button')!.textContent).not.toContain(
        'Next step',
      );
    },
  );

  it('AC-3.8: «Check the level» leads to the profile, only below the profile', async () => {
    const p = props({ c: checkinOf({ energy: CHECKIN_ENERGY.profile_low }) });
    await show(p);
    fireEvent.click(
      screen.getByRole('button', { name: 'Check the level in your profile' }),
    );
    expect(p.onProfile).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'How it works' })).toBeNull();
    cleanup();
    await show({ c: checkinOf({ energy: CHECKIN_ENERGY.dropped }) });
    expect(page()).not.toContain('Check the level');
  });

  it('AC-4.12: a step told in the explanation is not repeated; the profile link stays (AC-3.8)', async () => {
    await show({
      c: checkinOf({ energy: CHECKIN_ENERGY.dropped }),
      stepTold: true,
    });
    expect(item().textContent).toContain('90 kcal less than usual');
    expect(page()).not.toContain('Next step');
    cleanup();
    await show({
      c: checkinOf({ energy: CHECKIN_ENERGY.profile_low }),
      stepTold: true,
    });
    expect(page()).not.toContain('Next step');
    expect(item().textContent).toContain('Check the level in your profile');
  });

  it('AC-5.2: goal «gain»: the step is about food', async () => {
    await show({
      c: checkinOf({
        energy: CHECKIN_ENERGY.above,
        profile: { ...CHECKIN_PROFILE, goal: 'gain', targetWeightKg: 100 },
        weighings: checkinWeighings(60, 0.005),
      }),
    });
    expect(item().textContent).toContain('Pick one meal');
  });

  it('«How it works»: the average, the usual level, the profile, the difference', async () => {
    await show({ c: checkinOf({ energy: CHECKIN_ENERGY.profile_low }) });
    const text = await open();
    expect(text).toContain('over 6 finished days of 7');
    expect(text).toContain('4 weeks before, 28 days with data');
    expect(text).toMatch(/In your target≈\s7\d\d\skcal“Moderate” level/);
    expect(text).toMatch(/Difference from usual−10\skcal/);
    expect(text).toContain('Active energy from Health on finished days.');
    expect(text).toContain('Your target doesn’t change');
  });

  it('«How it works» without a usual level or an average', async () => {
    await show({ c: checkinOf({ energy: CHECKIN_ENERGY.no_baseline }) });
    let text = await open();
    expect(text).toContain('Needs 14 days with data before this week');
    expect(text).not.toContain('Difference from usual');
    cleanup();
    await show({ c: checkinOf({ energy: CHECKIN_ENERGY.few }) });
    text = await open();
    expect(text).toContain('Average this week—over 3 finished days of 7');
    expect(text).not.toContain('Difference from usual');
  });

  it('names Health Connect on Android', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 16');
    await show({ c: checkinOf({ energy: CHECKIN_ENERGY.dropped }) });
    expect(await open()).toContain('Active energy from Health Connect');
  });
});

describe('maintenancePlan (ADR-0057 §5)', () => {
  const maintain = {
    ...CHECKIN_PROFILE,
    goal: 'maintain' as const,
    targetWeightKg: null,
    deadline: null,
  };
  it('the target is the expenditure itself, past the ±250 step', () => {
    const e = actualExpenditure(
      checkinDays(2000),
      checkinWeighings(60),
      CHECKIN_TODAY,
    );
    if (e.status !== 'ok') throw new Error(e.status);
    const plan = maintenancePlan(CHECKIN_PROFILE, e, CHECKIN_TODAY)!;
    expect(plan.profile).toEqual(maintain);
    expect(plan.kcal).toBe(Math.round(e.kcal / 10) * 10);
    expect(plan.suggestion?.kcal).toBe(plan.kcal);
  });
  it('without expenditure: the maintenance formula, no manual target (E-10)', () => {
    const e = actualExpenditure([], [], CHECKIN_TODAY);
    const plan = maintenancePlan(CHECKIN_PROFILE, e, CHECKIN_TODAY)!;
    const calc = calculateNorm(maintain, CHECKIN_TODAY);
    expect(plan.suggestion).toBeNull();
    expect(plan.kcal).toBe(calc.status === 'ok' ? calc.kcal : -1);
  });
});

describe('CheckinScreen', () => {
  const USER = { id: 7, units: 'metric' } as MeResponse;
  const MANUAL = { kcal: 2500, proteinPct: 30, fatPct: 30, carbsPct: 40 };
  const today = localToday();

  let puts: ProfileRequest[] = [];

  beforeEach(() => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    puts = [];
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/profile' && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string) as ProfileRequest;
          puts.push(body);
          return Response.json({ ...body, rev: 4 + puts.length });
        }
        throw new TypeError('no server in this test');
      }),
    );
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearLocal(USER.id);
  });

  const mount = async (
    settings: Partial<AccountSettings> = {},
    targetWeightKg = CHECKIN_PROFILE.targetWeightKg,
    manual: ProfileResponse['manual'] = MANUAL,
  ) => {
    const db = await openUserDb(USER.id);
    const profile: ProfileResponse = {
      profile: { ...CHECKIN_PROFILE, targetWeightKg },
      manual,
      rev: 3,
    };
    await db.put('kv', profile, 'profile');
    await db.put('kv', 3, 'rev');
    await db.put('kv', { locale: 'en', ...settings } as never, 'settings');
    for (let i = 1; i <= 30; i++)
      await db.put('weighings', {
        date: addDays(today, -i),
        weightKg: 85 + i * 0.05,
      });
    db.close();
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <CheckinScreen />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
  };
  const stored = async () => {
    const db = await openUserDb(USER.id);
    const s = (await db.get('kv', 'settings')) as AccountSettings;
    db.close();
    return s;
  };

  it('opening it records the week as seen, once', async () => {
    await mount({ normSuggestEnabled: false });
    await screen.findByRole('region', { name: 'Conclusion' });
    await waitFor(async () =>
      expect((await stored()).checkinSeenWeek).toBe(
        weekOf(addDays(today, -7)).from,
      ),
    );
  });

  // The trend is ≈ 85.1 kg, losing: 86 kg is reached. No meals here, so the formula (E-10).
  const switchBtn = () =>
    screen.findByRole('button', { name: 'Switch to maintenance' });

  // A target taken from a suggestion may go; one typed by hand stays (AC-9.12).
  const SUGGESTED = { ...MANUAL, adaptiveAt: addDays(today, -40) };

  it('a hand-set target: «Goal reached» and «Continue as is», no Switch (OCT-1081)', async () => {
    await mount({}, 86);
    await screen.findByRole('button', { name: 'Continue as is' });
    expect(conclusion()).toContain('Goal reached');
    expect(conclusion()).not.toContain('On maintenance your target');
    expect(
      screen.queryByRole('button', { name: 'Switch to maintenance' }),
    ).toBeNull();
  });

  it('Switch to maintenance: one save, the formula, Undo brings the goal back', async () => {
    await mount({}, 86, SUGGESTED);
    await switchBtn();
    // AC-3.6: nothing changes without a tap.
    await new Promise((r) => setTimeout(r, 50));
    expect(puts).toEqual([]);

    fireEvent.click(await switchBtn());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      profile: {
        ...CHECKIN_PROFILE,
        goal: 'maintain',
        targetWeightKg: null,
        deadline: null,
      },
      manual: null,
    });
    await waitFor(() =>
      expect(conclusion()).toContain('You’re on maintenance'),
    );
    expect(page()).toMatch(/Switched to maintenance\u00a0· target [\d,]+ kcal/);

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toEqual({
      profile: { ...CHECKIN_PROFILE, targetWeightKg: 86 },
      manual: SUGGESTED,
    });
    await switchBtn();
  });

  it('Continue as is: queued offline, not asked again for this goal weight (E-11)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await mount({}, 86);
    await screen.findByRole('button', { name: 'Continue as is' });
    // The hint belongs to Switch, which a hand-set target does not have.
    expect(page()).not.toContain('Needs a network');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Continue as is' }),
    );
    await waitFor(async () => expect((await stored()).goalKeptAtKg).toBe(86));
    await waitFor(() => expect(conclusion()).not.toContain('Goal reached'));
    expect(puts).toEqual([]);
  });

  it('food and drinks older than 21 days count from the local copy (ADR-0087 §1)', async () => {
    const db = await openUserDb(USER.id);
    for (let i = 1; i <= 42; i++)
      await db.put('meals', {
        clientId: `m${i}`,
        eatenAt: `${addDays(today, -i)}T08:00:00.000Z`,
        tzOffsetMin: 0,
        localDate: addDays(today, -i),
        mealType: 'lunch',
        photo: null,
        recalcOffer: false,
        items: [{ name: 'Lunch' }],
        kcal: 2000,
        proteinG: 0,
        fatG: 0,
        carbsG: 0,
      } as never);
    // 105 kcal a day over the 30 days of weigh-ins.
    await db.put('drinkEntries', {
      clientId: 'd1',
      date: addDays(today, -28),
      takenAt: `${addDays(today, -28)}T10:00:00.000Z`,
      drinkKey: 'juice',
      illustration: 'drinks',
      ml: 200,
      countsWater: true,
      kcal: 3150,
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      deleted: false,
    } as never);
    db.close();
    await mount();
    const burn = await screen.findByRole('button', {
      name: /^Actual expenditure/,
    });
    // 2,000 + 105 + 0.35 kg a week × 7,700 ÷ 7.
    expect(burn.textContent).toMatch(/≈\s2,490 kcal a day/);
    expect(burn.textContent).toContain('last\u00a030\u00a0days');
    const pace = screen.getByRole('button', { name: /^Pace to goal/ });
    expect(pace.textContent).toMatch(/−0\.35\skg a week/);
    expect(pace.textContent).toContain('last\u00a030\u00a0days\u00a0· plan');
  });

  it('activity from the local copy: no network, no AI; a late day changes it (E-10)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { from } = weekOf(addDays(today, -7));
    const put = async (first: number, last: number, activeKcal: number) => {
      const db = await openUserDb(USER.id);
      for (let i = first; i <= last; i++)
        await db.put('energyDays', {
          date: addDays(from, i),
          activeKcal,
          final: true,
          updatedAt: 1,
        } as never);
      db.close();
    };
    await put(-28, -1, 500);
    await put(0, 2, 300);
    await mount();
    const row = () => screen.findByRole('button', { name: /^Activity/ });
    expect((await row()).textContent).toContain('3 of 7 days so far');
    await put(3, 3, 300);
    emitChange();
    await waitFor(async () =>
      expect((await row()).textContent).toContain('200 kcal less than usual'),
    );
  });
});
