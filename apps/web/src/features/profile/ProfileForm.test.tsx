import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  actualExpenditure,
  addDays,
  calculateNorm,
  suggestNorm,
  type Expenditure,
  type ManualNorm,
  type Profile,
  type ProfileRequest,
  type ProfileResponse,
  type Units,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { maintenancePlan, type MaintenancePlan } from './goalReached';
import { ProfileForm } from './ProfileForm';

const today = '2026-01-01';
// Reference example 1 (product OCT-5 §2.6): 2 760 kcal.
const base: Profile = {
  sex: 'male',
  birthDate: '1996-01-01',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'maintain',
  targetWeightKg: null,
  deadline: null,
};
const response = (profile: Profile): ProfileResponse => ({
  profile,
  manual: null,
  rev: 1,
});
const echo = vi.fn(async (req: ProfileRequest) => ({ ...req, rev: 2 }));

type Extra = Partial<Parameters<typeof ProfileForm>[0]>;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider>
    <ToastProvider>{children}</ToastProvider>
  </I18nProvider>
);

function setup(
  profile: Profile,
  {
    units = 'metric' as Units,
    onSave = echo,
    rev = 1,
    manual = null,
    ...extra
  }: Extra & {
    rev?: number;
    manual?: ManualNorm | null;
  } = {},
) {
  const props = {
    initial: { ...response(profile), manual, rev },
    today,
    onSave,
    ...extra,
  };
  const view = render(<ProfileForm {...props} units={units} />, { wrapper });
  return {
    setUnits: (u: Units) => view.rerender(<ProfileForm {...props} units={u} />),
    setInitial: (initial: typeof props.initial) =>
      view.rerender(<ProfileForm {...props} initial={initial} units={units} />),
  };
}

const field = (name: string) =>
  screen.findByRole('textbox', { name }) as Promise<HTMLInputElement>;
async function type(name: string, value: string) {
  const input = await field(name);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}
const save = () => screen.getByRole('button', { name: 'Save' });
/** Save is active, sends nothing and leads to the field. */
function expectSaveLeadsTo(el: Element, sent = echo) {
  const before = sent.mock.calls.length;
  (document.activeElement as HTMLElement | null)?.blur();
  expect((save() as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(save());
  expect(document.activeElement).toBe(el);
  expect(sent.mock.calls.length).toBe(before);
  expect(screen.queryByRole('alertdialog')).toBeNull();
}
/** Every save is refused with these errors. */
const refuse = (...errors: [keyof Profile, string][]) =>
  vi.fn(async (): Promise<never> => {
    throw new ApiError(
      400,
      'validation_failed',
      errors.map(([f, code]) => ({ path: ['profile', f], code })),
    );
  });
/** The big number in the norm card. */
const kcal = (n: number) => new Intl.NumberFormat('en').format(n);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  history.replaceState(null, '', '/profile');
});
afterEach(() => {
  cleanup();
  echo.mockClear();
});

describe('ProfileForm: a field reads its own error (OCT-1251)', () => {
  /** The texts the field points to; an id without an element fails. */
  const described = (label: string) =>
    (screen.getByLabelText(label).getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)!.textContent);
  const lose: Profile = { ...base, goal: 'lose', targetWeightKg: 75 };
  const pick = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('birth date and height: each its own text, the unit stays', async () => {
    setup(base);
    await type('Height', '300');
    expect(described('Height')).toEqual(['cm', 'Height: 100 to 250 cm']);
    expect(described('Date of birth')).toEqual([]);
    const height = screen.getByRole('alert');

    // An error above it appears and goes: the height's line is the same element, not read again.
    pick('Date of birth', '2027-01-01');
    const [birth, second] = screen.getAllByRole('alert');
    expect(second).toBe(height);
    expect(described('Date of birth')).toEqual([birth!.textContent]);
    expect(described('Height')).toEqual(['cm', 'Height: 100 to 250 cm']);
    pick('Date of birth', '1996-01-01');
    expect(screen.getByRole('alert')).toBe(height);
    expect(described('Date of birth')).toEqual([]);

    await type('Height', '180');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(described('Height')).toEqual(['cm']);
  });

  it('typing on does not re-create the text', async () => {
    setup(base);
    const input = await field('Height');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '30' } });
    const alert = screen.getByRole('alert');
    const text = alert.firstChild;
    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.change(input, { target: { value: '3000' } });
    expect(screen.getByRole('alert')).toBe(alert);
    expect(alert.firstChild).toBe(text);
    expect(text!.textContent).toBe('Height: 100 to 250 cm');
  });

  it('target weight, body fat and deadline', async () => {
    setup(lose);
    await type('Target weight', '900');
    await type('Target body fat', '70');
    pick('By date', '2025-01-01');
    const [weight, fat, date] = screen
      .getAllByRole('alert')
      .map((el) => el.textContent);
    expect(described('Target weight')).toEqual(['kg', weight]);
    expect(described('Target body fat')).toEqual(['%', fat]);
    expect(described('By date')).toEqual([date]);
    expect(described('Height')).toEqual(['cm']);
  });

  it('own goal: kcal and every share, any of them blocks saving', async () => {
    setup(base, {
      manual: { kcal: 2000, proteinPct: 26, fatPct: 30, carbsPct: 44 },
    });
    await type('Protein', '101');
    await type('Carbs', '102');
    expect(described('Protein')).toEqual(['%', 'Protein: 0 to 100 %']);
    expect(described('Carbs')).toEqual(['%', 'Carbs: 0 to 100 %']);
    expect(described('Fat')).toEqual(['%']);
    const kcalField = screen
      .getAllByRole('textbox')
      .find((el) =>
        described(el.getAttribute('aria-label')!).includes('kcal'),
      )!;
    const kcalLabel = kcalField.getAttribute('aria-label')!;
    expect(described(kcalLabel)).toEqual(['kcal']);
    await type(kcalLabel, '1');
    expect(described(kcalLabel)).toHaveLength(2);
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    await type('Protein', '26');
    await type('Carbs', '44');
    expectSaveLeadsTo(kcalField);
    await type(kcalLabel, '2100');
    expect(screen.queryByRole('alert')).toBeNull();
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('ProfileForm: dietary restrictions (OCT-150)', () => {
  const chip = (name: string) => screen.getByRole('radio', { name });
  const box = (name: string) => screen.getByRole('checkbox', { name });

  it('choosing and un-choosing a chip leaves the form clean', async () => {
    setup(base);
    await screen.findByText('Dietary restrictions');
    expect(chip('No restrictions').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(box('Halal'));
    expect(box('Halal').getAttribute('aria-checked')).toBe('true');
    expect((save() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(box('Halal'));
    expect((save() as HTMLButtonElement).disabled).toBe(true);
  });

  it('diet-only edits keep the goal, save diet, toast «Profile saved», survive a remount', async () => {
    setup(base);
    await screen.findByText(kcal(2760));
    fireEvent.click(chip('Vegetarian'));
    fireEvent.click(box('Gluten-free'));
    fireEvent.click(box('Lactose-free'));
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Your own restriction' }),
      { target: { value: '  no mushrooms ' } },
    );
    screen.getByText('No meat or fish. Dairy and eggs are fine.');
    screen.getByText('Your goal stays the same');
    expect(screen.getByText('calculated')).toBeTruthy();
    fireEvent.click(save());
    await screen.findByText('Profile saved');
    const diet = {
      type: 'vegetarian',
      avoid: ['lactose_free', 'gluten_free'],
      custom: 'no mushrooms',
    };
    expect(echo).toHaveBeenCalledWith({ profile: base, manual: null, diet });
    expect((save() as HTMLButtonElement).disabled).toBe(true);

    // A reload: the form starts from the stored answer.
    const stored = await echo.mock.results[0]!.value;
    cleanup();
    render(
      <ProfileForm
        initial={stored}
        today={today}
        units="metric"
        onSave={echo}
      />,
      { wrapper },
    );
    await screen.findByText('Dietary restrictions');
    expect(chip('Vegetarian').getAttribute('aria-checked')).toBe('true');
    expect(box('Gluten-free').getAttribute('aria-checked')).toBe('true');
    expect(box('Halal').getAttribute('aria-checked')).toBe('false');
  });

  it('starts from the saved diet; a norm edit says «Goal saved» and omits an unchanged diet', async () => {
    const diet = {
      type: 'vegan' as const,
      avoid: ['kosher' as const],
      custom: 'no nuts',
    };
    render(
      <ProfileForm
        initial={{ ...response(base), diet }}
        today={today}
        units="metric"
        onSave={echo}
      />,
      { wrapper },
    );
    await screen.findByText('Dietary restrictions');
    expect(chip('Vegan').getAttribute('aria-checked')).toBe('true');
    expect(box('Kosher').getAttribute('aria-checked')).toBe('true');
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Your own restriction',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('no nuts');
    await type('Height', '190');
    expect(screen.queryByText('Your goal stays the same')).toBeNull();
    fireEvent.click(save());
    await screen.findByText('Goal saved');
    expect(echo.mock.calls[0]![0]).not.toHaveProperty('diet');
  });

  it('offline: chips and the field are disabled (P.7)', async () => {
    setup(base, { readOnly: true });
    await screen.findByText('Dietary restrictions');
    // The form's fieldset disables them (8.15).
    for (const el of [
      chip('Vegan'),
      box('Halal'),
      screen.getByRole('textbox', { name: 'Your own restriction' }),
    ])
      expect(el.matches(':disabled')).toBe(true);
  });

  it('the note names the AI provider only with recognition on', async () => {
    setup(base, { aiEnabled: true });
    await screen.findByText(/Sent to the AI provider/);
    cleanup();
    setup(base);
    await screen.findByText(/Helps recognize dishes/);
    expect(screen.queryByText(/Sent to the AI provider/)).toBeNull();
  });
});

describe('ProfileForm', () => {
  it('previews the norm on every edit, matching reference example 1', async () => {
    setup(base);
    await screen.findByText(kcal(2760));
    expect(screen.getByText('calculated')).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(true);

    await type('Height', '190');
    const next = calculateNorm({ ...base, heightCm: 190 }, today);
    if (next.status !== 'ok') throw new Error(next.status);
    expect(next.kcal).not.toBe(2760);
    await screen.findByText(kcal(next.kcal));
    expect(screen.getByText('not saved')).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('opens «How it’s calculated» over the kept draft and focuses back on return', async () => {
    setup(base);
    await type('Height', '190');
    const draft = calculateNorm({ ...base, heightCm: 190 }, today);
    if (draft.status !== 'ok') throw new Error(draft.status);
    const how = await screen.findByRole('button', {
      name: /How it’s calculated/,
    });
    act(() => fireEvent.click(how));
    expect(location.search).toBe('?how');
    const title = await screen.findByRole('heading', {
      name: 'How we calculated your goal',
    });
    expect(document.activeElement).toBe(title);
    // The steps explain the draft the card shows (AC-2.4b); the form is out of the way.
    expect(document.body.textContent).toContain(`${kcal(draft.kcal)} kcal`);
    expect(screen.queryByRole('textbox', { name: 'Height' })).toBeNull();

    act(() => history.back());
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'How we calculated your goal' }),
      ).toBeNull(),
    );
    expect((await field('Height')).value).toBe('190');
    expect(document.activeElement?.textContent).toMatch(/How it’s calculated/);
  });

  it('«How it’s calculated» with a missing field says what to fill in', async () => {
    history.replaceState(null, '', '/profile?how');
    setup({ ...base, heightCm: null });
    await screen.findByText('Fill in height to see the calculation');
  });

  it('asks for the missing fields and saves a partial profile', async () => {
    setup({ ...base, heightCm: null, activity: null });
    await screen.findByText('Add your height and activity to see your goal');
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
    await act(async () => fireEvent.click(save()));
    expect(echo.mock.calls[0]![0].profile).toMatchObject({
      heightCm: null,
      activity: null,
      sex: 'female',
    });
    await screen.findByText('Add your height and activity to see your goal');
  });

  it('shows a range error at the field, Save leads to it', async () => {
    setup(base);
    await type('Height', '300');
    await screen.findByText('Height: 100 to 250 cm');
    expect((await field('Height')).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Fix height to see your goal')).toBeTruthy();
    expectSaveLeadsTo(await field('Height'));
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    expect(echo).toHaveBeenCalledOnce();
  });

  it('shows a field the server rejected at the field', async () => {
    const onSave = vi.fn(async () => {
      throw new ApiError(400, 'validation_failed', [
        { path: ['profile', 'heightCm'], code: 'too_big' },
      ]);
    });
    setup(base, { onSave });
    await type('Height', '182');
    await act(async () => fireEvent.click(save()));
    await screen.findByText('Check the highlighted fields');
    expect((await field('Height')).getAttribute('aria-invalid')).toBe('true');
    // Editing the field clears the server's error.
    await type('Height', '183');
    expect(screen.queryByText('Check the highlighted fields')).toBeNull();
  });

  it("weight is a row, not a field: today's weighing, the weight screen, «+» (OCT-189 §4)", async () => {
    const onWeighIn = vi.fn();
    setup(
      { ...base, weightKg: 81.6466266 },
      { units: 'us', weighedOn: today, onWeighIn },
    );
    const row = await screen.findByRole('link', { name: /^Weight/ });
    // 180 lb stays 180 lb (AC-0.4b).
    expect(row.textContent).toBe('Weighttoday180.0\u00a0lb');
    expect(screen.queryByRole('textbox', { name: /^Weight/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(onWeighIn).toHaveBeenCalledOnce();
    expect(location.pathname).toBe('/profile');
    fireEvent.click(row);
    expect(location.pathname + location.search).toBe('/weight?from=profile');
  });

  it('a weigh-in under unsaved edits: the row and Save take the new weight', async () => {
    const { setInitial } = setup(base);
    await type('Height', '190');
    // «+» wrote a weighing: the local profile has the new weight, same rev.
    setInitial({
      ...response({ ...base, weightKg: 70 }),
      manual: null,
      rev: 1,
    });
    const row = await screen.findByRole('link', { name: /^Weight/ });
    expect(row.textContent).toContain('70.0');
    await act(async () => fireEvent.click(save()));
    expect(echo.mock.calls[0]![0].profile).toMatchObject({
      heightCm: 190,
      weightKg: 70,
    });
  });

  it('no weighing yet: the weight row has no value', async () => {
    setup({ ...base, weightKg: null });
    const row = await screen.findByRole('link', { name: /^Weight/ });
    expect(row.textContent).toBe('Weighthistory');
  });

  it('converts the unsaved height when the units change (E-1.9)', async () => {
    const { setUnits } = setup(base);
    setUnits('us');
    expect((await field('Height, feet')).value).toBe('5');
    expect((await field('Height, inches')).value).toBe('11');

    await type('Height, inches', '10');
    await type('Height, inches', '11');
    setUnits('metric');
    expect((await field('Height')).value).toBe('180');
  });

  it('flags 12 inches', async () => {
    setup(base, { units: 'us' });
    await type('Height, inches', '12');
    await screen.findByText('Height: inches must be 0 to 11');
    expectSaveLeadsTo(await field('Height, inches'));
  });

  it('shows the pace under the goal for a target weight', async () => {
    setup({ ...base, goal: 'lose', targetWeightKg: 75 });
    const goal = await screen.findByRole('radiogroup', { name: 'Goal' });
    expect(within(goal).getByRole('radio', { name: 'Lose' }).ariaChecked).toBe(
      'true',
    );
    await screen.findByText(/≈ 0\.4 kg a week/);
    // The date tail is one unbreakable piece.
    expect(screen.getByText(/^· around/).className).toBe('profile__nowrap');
    expect(screen.getByLabelText('By date')).toBeTruthy();
  });

  it('offers both paths on the first visit, only the form without AI', async () => {
    const empty = Object.fromEntries(
      Object.keys(base).map((k) => [k, null]),
    ) as unknown as Profile;
    const onAgent = vi.fn();
    const view = render(
      <ProfileForm
        initial={response(empty)}
        units="metric"
        today={today}
        onSave={echo}
        onAgent={onAgent}
      />,
      { wrapper: I18nProvider },
    );
    await screen.findByText('Let’s work out your daily goal');
    fireEvent.click(screen.getByRole('button', { name: /With the assistant/ }));
    expect(onAgent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Form/ }));
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Male' }),
    );
    expect(screen.queryByText('Let’s work out your daily goal')).toBeNull();

    view.unmount();
    render(
      <ProfileForm
        initial={response(empty)}
        units="metric"
        today={today}
        onSave={echo}
      />,
      { wrapper: I18nProvider },
    );
    await screen.findByText(
      'Fill in the fields below — your goal appears as you type.',
    );
    expect(
      screen.queryByRole('button', { name: /With the assistant/ }),
    ).toBeNull();
  });

  it('reference 3: «Fast pace», «Move the date» sets the date for 1 % a week', async () => {
    const p3 = {
      ...base,
      weightKg: 90,
      goal: 'lose' as const,
      targetWeightKg: 80,
      deadline: '2026-03-12',
    };
    setup(p3);
    await screen.findByText('Fast pace');
    fireEvent.click(screen.getByRole('button', { name: 'Move the date' }));
    expect(screen.queryByText('Fast pace')).toBeNull();
    await act(async () => fireEvent.click(save()));
    const sent = echo.mock.calls[0]![0].profile;
    expect(sent.deadline).toBe('2026-03-20');
    const next = calculateNorm(sent, today);
    if (next.status !== 'ok') throw new Error(next.status);
    expect(next.pace!.pctPerWeek).toBeLessThanOrEqual(1);
  });

  it('reference 5: dangerous pace, capped at the floor with the real date', async () => {
    setup({
      ...base,
      sex: 'female',
      heightCm: 165,
      weightKg: 60,
      activity: 'minimal',
      goal: 'lose',
      targetWeightKg: 55,
      deadline: '2026-01-22',
    });
    await screen.findByText('This pace may harm your health');
    screen.getByText(/you won’t make it by Jan 22, more likely by Apr 12\./);
  });

  it('gaining capped at gain_fast shows the deadline and the real date (OCT-173)', async () => {
    setup({
      ...base,
      weightKg: 70,
      goal: 'gain',
      targetWeightKg: 75,
      deadline: '2026-02-01',
    });
    await screen.findByText(
      /Gaining this fast adds mostly fat, so your goal is capped: you won’t make it by Feb 1, more likely by Apr 11\./,
    );
    expect(screen.queryByText(/safe minimum/)).toBeNull();
  });

  it('reference 4: TDEE below the floor (AC-2.1b)', async () => {
    setup({
      ...base,
      sex: 'female',
      birthDate: '1966-01-01',
      heightCm: 150,
      weightKg: 45,
      activity: 'minimal',
      goal: 'lose',
    });
    await screen.findByText(/can’t safely lose weight through diet alone/);
  });

  it('warns about an implausible BMI without blocking saving', async () => {
    setup({ ...base, weightKg: 40 });
    await screen.findByText('Check your height and weight');
    await type('Height', '181');
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('under 18: 8.12, the disclaimer stays without a close button', async () => {
    setup(
      { ...base, birthDate: '2010-01-01' },
      { onAgent: vi.fn(), onHideDisclaimer: vi.fn(), disclaimerHidden: true },
    );
    await screen.findByText('This calculation is for adults');
    screen.getByText(/For teenagers, it’s best to set a goal with a doctor/);
    screen.getByText(/This is an estimate, not medical advice/);
    expect(
      screen.queryByRole('button', { name: 'Hide this notice' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: /with the assistant/ }),
    ).toBeNull();
  });

  const reached = {
    ...base,
    weightKg: 79.5,
    goal: 'lose' as const,
    targetWeightKg: 80,
    deadline: '2026-03-12',
  };
  const burned: Expenditure = {
    status: 'ok',
    kcal: 2840,
    avgKcal: 2600,
    mealDays: 19,
    trendChangeKg: -0.4,
    trendKg: 79.5,
    from: '2025-12-11',
    to: '2025-12-31',
  };
  /** Ten daily weighings up to yesterday at `kg`: the trend the goal is judged by. */
  const trendAt = (kg: number) =>
    Array.from({ length: 10 }, (_, i) => ({
      date: addDays(today, i - 10),
      weightKg: kg,
    }));
  const onMaintain = vi.fn<(plan: MaintenancePlan) => Promise<void>>(
    async () => {},
  );
  const goalOn = (keptAtKg: number | null = null) => ({
    weighings: trendAt(79.5),
    keptGoal: { keptAtKg, keep: vi.fn() },
    onMaintain,
  });
  const switchTo = async () => {
    onMaintain.mockClear();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Switch' })),
    );
    expect(echo).not.toHaveBeenCalled();
    return onMaintain.mock.calls[0]![0];
  };

  it("goal reached: «Switch» hands the check-in's plan to the shared save (ADR-0057 §5)", async () => {
    setup(reached, { expenditure: burned, ...goalOn() });
    await screen.findByText('You’ve reached 80 kg');
    const plan = maintenancePlan(reached, burned, today)!;
    expect(plan.suggestion).not.toBeNull();
    screen.getByText(new RegExp(`Your goal will be ${kcal(plan.kcal)} kcal`));
    expect(await switchTo()).toEqual(plan);
    expect(plan.profile).toMatchObject({
      goal: 'maintain',
      targetWeightKg: null,
      deadline: null,
    });
  });

  it('goal reached with a hand-set target: no banner; one from a suggestion: the banner (OCT-1081)', async () => {
    const own = { kcal: 2000, proteinPct: 30, fatPct: 30, carbsPct: 40 };
    setup(reached, { expenditure: burned, ...goalOn(), manual: own });
    await screen.findByRole('link', { name: /^Weight/ });
    expect(screen.queryByText('You’ve reached 80 kg')).toBeNull();
    cleanup();
    setup(reached, {
      expenditure: burned,
      ...goalOn(),
      manual: { ...own, adaptiveAt: addDays(today, -40) },
    });
    await screen.findByText('You’ve reached 80 kg');
  });

  it('goal reached without expenditure: the manual target dropped, the formula (E-10)', async () => {
    setup(reached, {
      expenditure: actualExpenditure([], [], today),
      ...goalOn(),
    });
    await screen.findByText('You’ve reached 80 kg');
    const keep = calculateNorm({ ...base, weightKg: 79.5 }, today);
    if (keep.status !== 'ok') throw new Error(keep.status);
    screen.getByText(new RegExp(`Your goal will be ${kcal(keep.kcal)} kcal`));
    expect(await switchTo()).toEqual({
      profile: maintenancePlan(reached, burned, today)!.profile,
      suggestion: null,
      kcal: keep.kcal,
    });
  });

  it('goal reached: «Switch» waits for the expenditure to load', async () => {
    setup(reached, goalOn());
    await screen.findByText('You’ve reached 80 kg');
    const btn = screen.getByRole('button', { name: 'Switch' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Your goal will be/)).toBeNull();
  });

  it('goal reached: «Not now» keeps this target in the synced setting, like the check-in (ADR-0057 §5)', async () => {
    const on = goalOn();
    setup(reached, on);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(on.keptGoal.keep).toHaveBeenCalledWith(80);
    cleanup();
    // «Continue as is» on the check-in or another device: no banner.
    setup(reached, goalOn(80));
    await screen.findByText('Daily goal');
    expect(screen.queryByText('You’ve reached 80 kg')).toBeNull();
    cleanup();
    // Kept for another target: asked again.
    setup(reached, goalOn(81));
    await screen.findByText('You’ve reached 80 kg');
  });

  it('goal reached: the weight below the target but the trend above → no banner', async () => {
    setup(reached, { ...goalOn(), weighings: trendAt(81) });
    await screen.findByText('Daily goal');
    expect(screen.queryByText('You’ve reached 80 kg')).toBeNull();
  });

  it('hides the disclaimer for good and moves focus to the assistant', async () => {
    const onHideDisclaimer = vi.fn();
    setup(base, { onAgent: vi.fn(), onHideDisclaimer });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Hide this notice' }),
    );
    expect(onHideDisclaimer).toHaveBeenCalledOnce();
    expect(screen.queryByText(/not medical advice/)).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Recalculate with the assistant' }),
    );
    // After a reload the account flag keeps it hidden.
    cleanup();
    setup(base, { onHideDisclaimer, disclaimerHidden: true });
    await screen.findByText(kcal(2760));
    expect(screen.queryByText(/not medical advice/)).toBeNull();
  });

  it('the assistant button: «work out» without a goal, «recalculate» with the hint once there is one (OCT-302)', async () => {
    setup({ ...base, activity: null }, { onAgent: vi.fn() });
    await screen.findByRole('button', {
      name: 'Calculate with the assistant',
    });
    expect(screen.queryByText(/Nothing changes until/)).toBeNull();
    cleanup();
    setup(base, { onAgent: vi.fn() });
    const button = await screen.findByRole('button', {
      name: 'Recalculate with the assistant',
    });
    const hint = screen.getByText(
      'Nothing changes until you apply the new goal',
    );
    expect(button.getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('no close button on the disclaimer before a norm was ever saved', async () => {
    setup({ ...base, activity: null }, { onHideDisclaimer: vi.fn() });
    await screen.findByText(/not medical advice/);
    expect(
      screen.queryByRole('button', { name: 'Hide this notice' }),
    ).toBeNull();
  });
  it('under 18: «Set manually» turns the switch on and focuses it', async () => {
    setup({ ...base, birthDate: '2010-01-01' });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Set manually' }),
    );
    const toggle = screen.getByRole('switch', { name: 'Set my own goal' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(toggle);
    // No calculation for under-18s: default shares, kcal to fill in.
    expect((await field('Protein')).value).toBe('20');
    expect((await field('Kcal a day')).value).toBe('');
    expectSaveLeadsTo(await field('Kcal a day'));
    await type('Kcal a day', '2200');
    await screen.findByText(kcal(2200));
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('«Go to the form» from the chat: filled fields become unsaved edits (OCT-91)', async () => {
    const partial = {
      ...base,
      birthDate: null,
      weightKg: null,
      activity: null,
    };
    const props = {
      initial: response(partial),
      units: 'metric' as Units,
      today,
      onSave: echo,
    };
    const view = render(<ProfileForm {...props} />, { wrapper });
    await type('Height', '175');

    view.rerender(
      <ProfileForm
        {...props}
        agentDraft={{
          profile: {
            ...partial,
            sex: 'female',
            birthDate: '1990-05-01',
            // Not told in the chat: the typed height stays.
            heightCm: null,
            activity: 'light',
            goal: 'lose',
            targetWeightKg: 60,
          },
          at: 1,
        }}
      />,
    );

    expect(
      screen
        .getByRole('radio', { name: 'Female' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect((await field('Height')).value).toBe('175');
    expect(screen.getByDisplayValue('1990-05-01')).toBeTruthy();
    expect(screen.getByText(/^Light/)).toBeTruthy();
    expect((await field('Target weight')).value).toBe('60.0');
    // Unsaved edits (no norm yet without the weight, so no badge on the card).
    expect(document.querySelector('.profile--dirty')).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(false);
    // The first empty field gets the focus, the weight's «+»; nothing is saved.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Log weight' }),
      ),
    );
    expect(echo).not.toHaveBeenCalled();
  });

  it('«Go to the form» with an empty draft still starts the form (OCT-91)', async () => {
    const props = {
      initial: response({ ...base, weightKg: null }),
      units: 'metric' as Units,
      today,
      onSave: echo,
    };
    const view = render(<ProfileForm {...props} />, { wrapper });
    await field('Height');
    view.rerender(
      <ProfileForm {...props} agentDraft={{ profile: null, at: 1 }} />,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Log weight' }),
      ),
    );
    expect(echo).not.toHaveBeenCalled();
  });

  it('8.14: the AI-unavailable banner', async () => {
    setup(base, { onAgent: vi.fn(), agentUnavailable: true });
    expect(
      await screen.findByText('The AI isn’t available right now'),
    ).toBeTruthy();
    expect(
      screen.getByText('Try again later or fill in the form below.'),
    ).toBeTruthy();
  });

  it('the switch starts from the current calculation', async () => {
    setup(base);
    fireEvent.click(await screen.findByRole('switch'));
    expect((await field('Kcal a day')).value).toBe('2760');
    const shares = ['Protein', 'Fat', 'Carbs'].map(async (n) =>
      Number((await field(n)).value),
    );
    const [p, f, c] = await Promise.all(shares);
    expect(p! + f! + c!).toBe(100);
    screen.getByText('not saved');
    // Below the floor: a warning with the disclaimer, saving still allowed (AC-3.3).
    await type('Kcal a day', '1400');
    screen.getByText(/That’s below 1,500 kcal/);
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('21/30/44: the dialog fills carbs; «I’ll fix it myself» keeps the input', async () => {
    setup(base);
    fireEvent.click(await screen.findByRole('switch'));
    await type('Kcal a day', '2000');
    await type('Carbs', '44');
    await type('Fat', '30');
    await type('Protein', '21');
    screen.getByText('5% left — we’ll fill it in when you save');
    fireEvent.click(save());
    const dialog = await screen.findByRole('alertdialog');
    within(dialog).getByText('Carbs 44 → 49%');
    within(dialog).getByText(/add the rest to carbs/);
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'I’ll fix it myself' }),
    );
    expect(echo).not.toHaveBeenCalled();
    const carbs = await field('Carbs');
    expect(carbs.value).toBe('44');
    expect(document.activeElement).toBe(carbs);

    fireEvent.click(save());
    await act(async () =>
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Fill in and save',
        }),
      ),
    );
    expect(echo.mock.calls[0]![0].manual).toEqual({
      kcal: 2000,
      proteinPct: 21,
      fatPct: 30,
      carbsPct: 49,
      adaptiveAt: null,
    });
    await screen.findByText('set manually');
  });

  it('the rest goes to fat when carbs were edited last', async () => {
    setup(base);
    fireEvent.click(await screen.findByRole('switch'));
    await type('Protein', '20');
    await type('Fat', '30');
    await type('Carbs', '55');
    screen.getByText('5% over — we’ll trim it when you save');
    fireEvent.click(save());
    within(await screen.findByRole('alertdialog')).getByText('Fat 30 → 25%');
  });

  it('a goal applied from expenditure: badge and date; a hand edit clears adaptiveAt', async () => {
    const manual = {
      kcal: 2000,
      proteinPct: 25,
      fatPct: 30,
      carbsPct: 45,
      adaptiveAt: '2025-12-28',
    };
    setup(base, { manual });
    await screen.findByText('from expenditure');
    screen.getByText('Based on actual expenditure, Dec 28');
    // Sum 100 %, kcal above the floor: the Own goal footer still names the source.
    const line = screen.getByText(
      /^Based on actual expenditure, Dec 28\. Turn off to go back to the calculated goal: [\d,]+ kcal\.$/,
    );
    expect(
      screen
        .getByRole('switch', { name: 'Set my own goal' })
        .getAttribute('aria-describedby'),
    ).toBe(line.id);
    await type('Kcal a day', '2100');
    expect(screen.queryByText(/Turn off to go back/)).toBeNull();
    fireEvent.click(save());
    await waitFor(() => expect(echo).toHaveBeenCalled());
    expect(echo.mock.calls[0]![0].manual).toMatchObject({
      kcal: 2100,
      adaptiveAt: null,
    });
  });

  it('a plain own goal has no expenditure line under the switch', async () => {
    setup(base, {
      manual: { kcal: 2000, proteinPct: 25, fatPct: 30, carbsPct: 45 },
    });
    await screen.findByText('set manually');
    expect(screen.queryByText(/Turn off to go back/)).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Set my own goal' })
        .hasAttribute('aria-describedby'),
    ).toBe(false);
  });

  describe('«Recalculate for the new goal?» (ADR-0045 §3)', () => {
    const adaptive = {
      kcal: 2000,
      proteinPct: 25,
      fatPct: 30,
      carbsPct: 45,
      adaptiveAt: '2025-12-28',
    };
    const expenditure: Expenditure = {
      status: 'ok',
      kcal: 2800,
      avgKcal: 2700,
      mealDays: 20,
      trendChangeKg: 0.3,
      trendKg: 80,
      from: '2025-12-11',
      to: today,
    };
    const ask = () =>
      screen.queryByRole('group', { name: 'Target and new goal' });
    const gain = async () =>
      fireEvent.click(await screen.findByRole('radio', { name: 'Gain' }));
    const sent = async () => {
      fireEvent.click(save());
      await waitFor(() => expect(echo).toHaveBeenCalled());
      return echo.mock.calls[0]![0];
    };

    it('«Recalculate» fills the new target without the ±250 step, saved with adaptiveAt today', async () => {
      setup(base, { manual: adaptive, expenditure });
      await gain();
      const group = ask()!;
      const s = suggestNorm(
        expenditure,
        { ...base, goal: 'gain' },
        null,
        today,
        { capStep: false },
      )!;
      expect(Math.abs(s.kcal - adaptive.kcal)).toBeGreaterThan(250);
      within(group).getByText(`It will be ${kcal(s.kcal)} kcal`, {
        exact: false,
      });
      fireEvent.click(
        within(group).getByRole('button', { name: 'Recalculate' }),
      );
      expect(ask()).toBeNull();
      screen.getByText('not saved');
      expect((await sent()).manual).toEqual({
        kcal: s.kcal,
        proteinPct: s.proteinPct,
        fatPct: s.fatPct,
        carbsPct: s.carbsPct,
        adaptiveAt: today,
      });
    });

    it('«Keep» and no answer save the target as it was', async () => {
      setup(base, { manual: adaptive, expenditure });
      await gain();
      fireEvent.click(within(ask()!).getByRole('button', { name: 'Keep' }));
      expect(ask()).toBeNull();
      expect(await sent()).toEqual({
        profile: { ...base, goal: 'gain' },
        manual: adaptive,
      });
      cleanup();
      echo.mockClear();

      setup(base, { manual: adaptive, expenditure });
      await gain();
      expect(ask()).not.toBeNull();
      expect((await sent()).manual).toEqual(adaptive);
    });

    it('no line without adaptiveAt or with an implausible expenditure', async () => {
      const manual = { ...adaptive, adaptiveAt: null };
      setup(base, { manual, expenditure });
      await gain();
      expect(ask()).toBeNull();
      cleanup();

      setup(base, {
        manual: adaptive,
        expenditure: { status: 'implausible', kcal: 900 },
      });
      await gain();
      expect(ask()).toBeNull();
    });

    it('saving the profile without touching the target keeps adaptiveAt', async () => {
      setup(base, { manual: adaptive, expenditure });
      await type('Height', '181');
      expect(ask()).toBeNull();
      expect((await sent()).manual).toEqual(adaptive);
    });

    describe('only the body fat goal changed (OCT-1329)', () => {
      const FAT = 'Target body fat';
      const burn: Expenditure = { ...expenditure, kcal: 2700, trendKg: 82 };
      const lose: Profile = {
        ...base,
        weightKg: 82,
        goal: 'lose',
        targetWeightKg: 76,
        targetFatPct: null,
      };
      const saved = {
        kcal: 2250,
        proteinPct: 23,
        fatPct: 30,
        carbsPct: 47,
        adaptiveAt: '2025-12-28',
      };
      const higher = { ...saved, proteinPct: 26, carbsPct: 44 };
      const open = (profile: Profile, manual: ManualNorm = saved) =>
        setup(profile, { manual, expenditure: burn });

      it('«Recalculate» takes the new protein share', async () => {
        open(lose);
        await type(FAT, '15');
        within(ask()!).getByText('Protein: 26% instead of 23%.');
        fireEvent.click(
          within(ask()!).getByRole('button', { name: 'Recalculate' }),
        );
        expect(ask()).toBeNull();
        expect((await sent()).manual).toEqual({ ...higher, adaptiveAt: today });
      });

      it('clearing the goal brings the share back down', async () => {
        open({ ...lose, targetFatPct: 15 }, higher);
        await type(FAT, '');
        within(ask()!).getByText('Protein: 23% instead of 26%.');
      });

      it('«Keep» saves the target as it was', async () => {
        open(lose);
        await type(FAT, '15');
        fireEvent.click(within(ask()!).getByRole('button', { name: 'Keep' }));
        expect(ask()).toBeNull();
        expect(await sent()).toEqual({
          profile: { ...lose, targetFatPct: 15 },
          manual: saved,
        });
      });

      it.each<[string, Profile, string, ManualNorm]>([
        [
          'to maintain',
          { ...lose, goal: 'maintain', targetWeightKg: null },
          '15',
          saved,
        ],
        ['to gain', { ...lose, goal: 'gain', targetWeightKg: 90 }, '15', saved],
        ['no target weight', { ...lose, targetWeightKg: null }, '15', saved],
        [
          'a goal that moves no protein',
          lose,
          '25',
          { ...saved, proteinPct: 24, carbsPct: 46 },
        ],
        ['the target has the new share already', lose, '15', higher],
        ['a target set by hand', lose, '15', { ...saved, adaptiveAt: null }],
      ])('no question: %s', async (_, profile, pct, manual) => {
        open(profile, manual);
        await type(FAT, pct);
        expect((await field(FAT)).value).toBe(pct);
        expect(ask()).toBeNull();
      });

      it('with the goal changed too: the question without the protein line', async () => {
        open(lose);
        await type(FAT, '15');
        fireEvent.click(screen.getByRole('radio', { name: 'Maintain' }));
        expect(ask()).not.toBeNull();
        expect(within(ask()!).queryByText(/Protein/)).toBeNull();
      });
    });
  });

  it('a manual goal: «Reset to calculated» saves at once, «Undo» brings it back', async () => {
    const manual = { kcal: 2000, proteinPct: 25, fatPct: 30, carbsPct: 45 };
    setup(base, { manual });
    await screen.findByText('set manually');
    screen.getByText('From your profile: 2,760 kcal');
    await act(async () =>
      fireEvent.click(
        screen.getByRole('button', { name: 'Reset to calculated' }),
      ),
    );
    expect(echo.mock.calls[0]![0]).toEqual({ profile: base, manual: null });
    await screen.findByText('Using the calculated goal');
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe(
      'false',
    );
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Undo' })),
    );
    expect(echo.mock.calls[1]![0]).toEqual({ profile: base, manual });
    await screen.findByText('set manually');
  });
});

describe('ProfileForm: body fat goal (OCT-1239)', () => {
  const NAME = 'Target body fat';
  const lose: Profile = {
    ...base,
    weightKg: 82,
    goal: 'lose',
    targetWeightKg: 73,
    targetFatPct: 15,
  };
  /** Three weigh-ins at the same numbers: the trend is exactly them. */
  const readings = (weightKg = 82, bodyFatPct = 21.2) =>
    [-14, -7, 0].map((d) => ({
      date: addDays(today, d),
      weightKg,
      bodyFatPct,
    }));
  const text = () => document.body.textContent!.replaceAll('\u00a0', ' ');
  const sent = () => echo.mock.calls.at(-1)![0].profile;

  it('«Use 76 kg» fills the weight, moves focus there and the hint goes', async () => {
    setup(lose, { weighings: readings() });
    await screen.findByText('You’d lose lean mass too');
    expect(text()).toContain('now 82 kg');
    expect(text()).toContain('now 21.2%');
    fireEvent.click(screen.getByRole('button', { name: /^Use 76.kg$/ }));
    const weight = await field('Target weight');
    expect(document.activeElement).toBe(weight);
    expect(weight.value).toBe('76.0');
    expect(screen.queryByText('You’d lose lean mass too')).toBeNull();
    fireEvent.click(save());
    await waitFor(() => expect(echo).toHaveBeenCalled());
    expect(sent()).toMatchObject({ targetWeightKg: 76, targetFatPct: 15 });
  });

  it('«Use 11.5%» fills the body fat and the hint goes', async () => {
    setup(lose, { weighings: readings() });
    fireEvent.click(await screen.findByRole('button', { name: 'Use 11.5%' }));
    const fat = await field(NAME);
    expect(document.activeElement).toBe(fat);
    expect(fat.value).toBe('11.5');
    expect(screen.queryByText('You’d lose lean mass too')).toBeNull();
  });

  it('only a goal not below the current % blocks saving; the block hides with it', async () => {
    setup(lose, { weighings: readings() });
    await screen.findByText('You’d lose lean mass too');
    // Below the safe minimum: a warning only.
    await type(NAME, '6');
    screen.getByText('Body fat this low can harm your health');
    expect(screen.queryByRole('alert')).toBeNull();
    await type(NAME, '21.2');
    expect(text()).toContain(
      'the target body fat must be below your current level — 21.2%',
    );
    expectSaveLeadsTo(await field(NAME));
    expect(screen.queryByText(/^Losing/)).toBeNull();
    await type(NAME, '61');
    expect(text()).toContain('Target body fat: 3 to 60 %');
    expectSaveLeadsTo(await field(NAME));
  });

  it('a reached body fat goal does not block another edit', async () => {
    setup(lose, { weighings: readings(82, 14) });
    await type('Target weight', '74');
    await act(async () => fireEvent.click(save()));
    expect(echo).toHaveBeenCalledOnce();
  });

  it('clears with null and rounds to 0.1', async () => {
    setup(lose, { weighings: readings() });
    await type(NAME, '15.26');
    expect((await field(NAME)).value).toBe('15.3');
    await type(NAME, '');
    fireEvent.click(save());
    await waitFor(() => expect(echo).toHaveBeenCalled());
    expect(sent().targetFatPct).toBeNull();
  });

  it('to maintain: the body fat goal without a target weight', async () => {
    setup(
      { ...lose, goal: 'maintain', targetWeightKg: null },
      { weighings: readings() },
    );
    await screen.findByText(/^15% at the same weight$/);
    expect(screen.queryByRole('textbox', { name: 'Target weight' })).toBeNull();
  });

  it.each([
    ['height is missing', { heightCm: null }],
    ['another field has an error', { heightCm: 260 }],
  ])('at 16 no field and no block when %s; the goal is kept', async (_, p) => {
    setup(
      { ...lose, birthDate: '2010-01-01', targetFatPct: 30, ...p },
      { weighings: readings() },
    );
    await field('Target weight');
    expect(screen.queryByRole('textbox', { name: NAME })).toBeNull();
    expect(text()).not.toContain('Lean mass');
    await type('Height', '170');
    fireEvent.click(screen.getByRole('radio', { name: 'Gain' }));
    await type('Target weight', '90');
    fireEvent.click(save());
    await waitFor(() => expect(echo).toHaveBeenCalled());
    expect(sent().targetFatPct).toBe(30);
  });

  it('while the weighings load: no block, the server’s error is at the field', async () => {
    const onSave = vi.fn(async () => {
      throw new ApiError(400, 'validation_failed', [
        {
          path: ['profile', 'targetFatPct'],
          code: 'target_fat_not_below_current',
        },
      ]);
    });
    setup(lose, { onSave });
    await type(NAME, '30');
    expect(text()).not.toContain('No body fat readings yet');
    fireEvent.click(save());
    await waitFor(() =>
      expect(text()).toContain(
        'the target body fat must be below your current level',
      ),
    );
    expect((await field(NAME)).getAttribute('aria-invalid')).toBe('true');
    // The rule is only for losing.
    fireEvent.click(screen.getByRole('radio', { name: 'Maintain' }));
    expect((await field(NAME)).getAttribute('aria-invalid')).toBeNull();
  });

  it('«Move the date» ends the fast gain warning', async () => {
    setup(
      {
        ...lose,
        weightKg: 56,
        goal: 'gain',
        targetWeightKg: 62,
        targetFatPct: 22,
        deadline: '2026-04-01',
      },
      { weighings: readings(56, 24) },
    );
    const warning = (
      await screen.findByText('Lean mass usually grows more slowly')
    ).closest<HTMLElement>('.banner')!;
    // 1.5 % of 42.6 kg.
    expect(warning.textContent!.replaceAll('\u00a0', ' ')).toContain(
      'Up to 0.6 kg is typical',
    );
    fireEvent.click(
      within(warning).getByRole('button', { name: 'Move the date' }),
    );
    expect(
      screen.queryByText('Lean mass usually grows more slowly'),
    ).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('By date'));
  });

  it('offline: the block without buttons', async () => {
    setup(lose, { weighings: readings(), readOnly: true });
    await screen.findByText('You’d lose lean mass too');
    expect(screen.queryByRole('button', { name: /^Use/ })).toBeNull();
  });
});

describe('ProfileForm at «Goal»: /profile?goal (OCT-1324)', () => {
  const goalTitle = () => screen.findByRole('heading', { name: 'Goal' });
  const scroll = vi.fn();
  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('scrolls and moves focus to the title once, the address is /profile without a new entry', async () => {
    history.replaceState(null, '', '/profile?goal');
    const entries = history.length;
    const { setInitial } = setup(base);
    const title = await goalTitle();
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(scroll.mock.contexts).toEqual([title]);
    expect(location.pathname + location.search).toBe('/profile');
    expect(history.length).toBe(entries);
    // New data later does not jump back.
    setInitial({ ...response({ ...base, weightKg: 79 }), manual: null });
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('waits for the sections above', async () => {
    history.replaceState(null, '', '/profile?goal');
    const props = { initial: response(base), units: 'metric', today } as const;
    const form = (ready: boolean) => (
      <ProfileForm {...props} onSave={echo} sectionsReady={ready} />
    );
    const { rerender } = render(form(false), { wrapper });
    const title = await goalTitle();
    expect(scroll).not.toHaveBeenCalled();
    expect(location.search).toBe('?goal');
    rerender(form(true));
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('/profile stays at its top', async () => {
    setup(base);
    const title = await goalTitle();
    expect(scroll).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(title);
  });
});

describe('ProfileForm: Save leads to the first error (OCT-1325)', () => {
  const own: ManualNorm = {
    kcal: 2000,
    proteinPct: 26,
    fatPct: 30,
    carbsPct: 44,
  };
  const lose: Profile = { ...base, goal: 'lose', targetWeightKg: 75 };

  it('several errors: in the order on the screen, not the order of typing', async () => {
    setup(lose, { manual: own });
    await type('Fat', '102');
    await type('Protein', '101');
    await type('Kcal a day', '');
    await type('Target body fat', '70');
    await type('Height', '300');
    expectSaveLeadsTo(await field('Height'));
    await type('Height', '181');
    expectSaveLeadsTo(await field('Target body fat'));
    await type('Target body fat', '');
    // Empty kcal are above the wrong shares.
    expectSaveLeadsTo(await field('Kcal a day'));
    await type('Kcal a day', '2000');
    expectSaveLeadsTo(await field('Protein'));
    await type('Protein', '26');
    expectSaveLeadsTo(await field('Fat'));
  });

  it('the goal card names the own goal’s field that Save leads to (OCT-1291)', async () => {
    setup(base, { manual: own });
    await type('Fat', '102');
    screen.getByText('Fix fat to see your goal');
    await type('Protein', '101');
    screen.getByText('Fix protein to see your goal');
    expectSaveLeadsTo(await field('Protein'));
    await type('Kcal a day', '1');
    screen.getByText('Fix kcal a day to see your goal');
    expectSaveLeadsTo(await field('Kcal a day'));
    await type('Kcal a day', '');
    screen.getByText('Add your kcal a day to see your goal');
    // A profile error comes first for Save, the card still speaks about the own goal.
    await type('Kcal a day', '2000');
    await type('Height', '300');
    screen.getByText('Fix protein to see your goal');
    expectSaveLeadsTo(await field('Height'));
  });

  it('the goal card names a wrong share in Russian', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    setup(base, { manual: { ...own, proteinPct: 101 } });
    await screen.findByText(/^Исправьте белки\s— и норма появится$/);
  });

  it('a diet-only edit with an error elsewhere leads there too', async () => {
    setup({ ...base, heightCm: 260 });
    const height = await field('Height');
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Vegetarian' }));
    expectSaveLeadsTo(height);
  });

  it('refused by the server: a field without an error mark keeps its place in the order', async () => {
    const onSave = refuse(['targetWeightKg', 'too_big'], ['activity', 'x']);
    setup(lose, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    expectSaveLeadsTo(
      screen.getByRole('button', { name: /^Activity/ }),
      onSave,
    );
  });

  it.each([
    ['sex', () => screen.getByRole('radio', { name: 'Male' })],
    ['goal', () => screen.getByRole('radio', { name: 'Lose' })],
    ['weightKg', () => screen.getByRole('button', { name: /weigh/i })],
  ] as const)('refused by the server: %s', async (name, el) => {
    const onSave = refuse([name, 'x']);
    setup(lose, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    expectSaveLeadsTo(el(), onSave);
  });

  it('a new weighing clears the server’s weight error', async () => {
    const onSave = refuse(['weightKg', 'x']);
    const { setInitial } = setup(lose, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    screen.getByRole('alert');
    setInitial({ ...response({ ...lose, weightKg: 79 }), manual: null });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a field hidden by the new goal does not hold the form', async () => {
    const onSave = refuse(['targetWeightKg', 'x'], ['deadline', 'x']);
    setup({ ...lose, deadline: '2026-06-01' }, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    fireEvent.click(screen.getByRole('radio', { name: 'Maintain' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => fireEvent.click(save()));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('an emptied target weight takes the deadline’s error with it', async () => {
    const onSave = refuse(['deadline', 'x']);
    setup({ ...lose, deadline: '2026-06-01' }, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    screen.getByRole('alert');
    await type('Target weight', '');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('«Try again» after a failed save does not send a wrong value', async () => {
    const onSave = vi.fn(async (): Promise<never> => {
      throw new ApiError(0, 'internal');
    });
    setup(base, { onSave });
    await type('Height', '181');
    await act(async () => fireEvent.click(save()));
    const retry = await screen.findByRole('button', { name: /again|retry/i });
    await type('Height', '300');
    fireEvent.click(retry);
    expect(document.activeElement).toBe(await field('Height'));
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('offline there is no Save, whatever the errors', async () => {
    setup({ ...base, heightCm: 260 }, { readOnly: true });
    await field('Height');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
