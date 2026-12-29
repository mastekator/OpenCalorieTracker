import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  checkWords,
  largerText,
  largestText,
  pastBox,
  pastWindow,
  wrapped,
} from '../../../.storybook/largeText';
import { addDays, type Profile, type ProfileRequest } from '@oct/shared';
import { ApiError } from '../../api/client';
import { ProfileForm } from './ProfileForm';

const today = '2026-11-14';
const filled: Profile = {
  sex: 'male',
  birthDate: '1996-03-14',
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 75,
  deadline: '2027-03-01',
};
const empty = Object.fromEntries(
  Object.keys(filled).map((k) => [k, null]),
) as unknown as Profile;

const meta = {
  title: 'Screens/Profile',
  component: ProfileForm,
  args: {
    initial: { profile: filled, manual: null, rev: 1 },
    units: 'metric',
    today,
    onAgent: () => {},
    onSave: async (req: ProfileRequest) => ({ ...req, rev: 2 }),
    onHideDisclaimer: () => {},
    weighedOn: '2026-11-13',
    onWeighIn: () => {},
  },
  decorators: [
    (Story) => (
      <div className="screen screen--wide">
        <main className="screen__body">
          <Story />
        </main>
      </div>
    ),
  ],
} satisfies Meta<typeof ProfileForm>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 8.4: the norm is set. Edit a field for 8.5 (preview, «not saved», save bar). */
export const Filled: Story = {};
/** 8.1: first visit, AI set up. */
export const FirstVisit: Story = {
  args: {
    initial: { profile: empty, manual: null, rev: 0 },
    weighedOn: undefined,
  },
};
/** 8.2: first visit without AI. */
export const FirstVisitNoAi: Story = {
  args: { ...FirstVisit.args, onAgent: undefined },
};
/** 8.3: height and activity missing. */
export const Incomplete: Story = {
  args: {
    initial: {
      profile: { ...filled, heightCm: null, activity: null },
      manual: null,
      rev: 1,
    },
  },
};
export const IncompleteDark: Story = {
  ...Incomplete,
  globals: { theme: 'dark' },
};
/** No weighing yet: the weight row has no value, «+» logs the first one (OCT-189 §4). */
export const NoWeighing: Story = {
  args: {
    initial: { profile: { ...filled, weightKg: null }, manual: null, rev: 1 },
    weighedOn: undefined,
  },
};
export const NoWeighingDark: Story = {
  ...NoWeighing,
  globals: { theme: 'dark' },
};
/** 8.11: out of range (as if typed). */
export const RangeError: Story = {
  args: {
    initial: { profile: { ...filled, heightCm: 260 }, manual: null, rev: 1 },
  },
};
/** 8.17: every save fails; edit a field and press Save. */
export const SaveFails: Story = {
  args: {
    onSave: async () => {
      throw new ApiError(0, 'internal');
    },
  },
};
/** Goal reached its date: «This date has passed». */
export const Overdue: Story = {
  args: {
    initial: {
      profile: { ...filled, deadline: '2026-11-01' },
      manual: null,
      rev: 1,
    },
  },
};
const withProfile = (p: Partial<Profile>) => ({
  initial: { profile: { ...filled, ...p }, manual: null, rev: 1 },
});
/** 8.5b: over 1 % a week, «Move the date». */
export const FastPace: Story = {
  args: withProfile({
    weightKg: 90,
    targetWeightKg: 80,
    deadline: '2027-01-23',
  }),
};
/** 8.6: over 1.5 % a week and capped at the floor, with the real date. */
export const DangerFloor: Story = {
  args: withProfile({
    sex: 'female',
    heightCm: 165,
    weightKg: 60,
    activity: 'minimal',
    targetWeightKg: 55,
    deadline: '2026-12-05',
  }),
};
/** OCT-173: gaining capped at the gain_fast pace, with the real date. */
export const GainFast: Story = {
  args: withProfile({
    weightKg: 70,
    goal: 'gain',
    targetWeightKg: 75,
    deadline: '2026-12-14',
  }),
};
export const GainFastDark: Story = { ...GainFast, globals: { theme: 'dark' } };
/** 8.6, AC-2.1b: burns less than the floor. */
export const BelowFloor: Story = {
  args: withProfile({
    sex: 'female',
    birthDate: '1966-01-01',
    heightCm: 150,
    weightKg: 45,
    activity: 'minimal',
    targetWeightKg: null,
    deadline: null,
  }),
};
/** 8.11: implausible BMI. */
export const BmiCheck: Story = {
  args: withProfile({ weightKg: 40, goal: 'maintain' }),
};
/** 8.12: under 18, the disclaimer has no close button. */
export const Minor: Story = { args: withProfile({ birthDate: '2010-05-01' }) };
/** 8.13: target reached; «Switch» sets the target from expenditure (ADR-0057 §5). */
export const GoalReached: Story = {
  args: {
    ...withProfile({ weightKg: 74.5 }),
    // The trend up to yesterday at the same weight (ADR-0057 §5).
    weighings: Array.from({ length: 10 }, (_, i) => ({
      date: addDays(today, i - 10),
      weightKg: 74.5,
    })),
    keptGoal: { keptAtKg: null, keep: () => {} },
    onMaintain: async () => {},
    expenditure: {
      status: 'ok',
      kcal: 2480,
      avgKcal: 2300,
      mealDays: 19,
      kgPerWeek: -0.13,
      days: 21,
      from: '2026-10-24',
      to: '2026-11-13',
    },
  },
};
const manual = { kcal: 2000, proteinPct: 26, fatPct: 30, carbsPct: 44 };
/** 8.9: a manual goal is in effect, «From your profile» and «Reset to calculated». */
export const ManualSet: Story = {
  args: { initial: { profile: filled, manual, rev: 1 } },
};
/** 8.8: below the floor — a warning with the disclaimer. Edit a share for the sum hint and 8.8a. */
export const ManualLow: Story = {
  args: {
    initial: { profile: filled, manual: { ...manual, kcal: 1300 }, rev: 1 },
  },
};
/** OCT-1291: a share out of range — the goal card names it, not kcal. */
export const ManualShareError: Story = {
  args: {
    initial: {
      profile: filled,
      manual: { ...manual, proteinPct: 120 },
      rev: 1,
    },
  },
};
export const ManualShareErrorDark: Story = {
  ...ManualShareError,
  globals: { theme: 'dark' },
};
/** AC-3.7: a manual goal without a profile. */
export const ManualNoProfile: Story = {
  args: { initial: { profile: empty, manual, rev: 1 } },
};
export const ManualSetDark: Story = {
  ...ManualSet,
  globals: { theme: 'dark' },
};
export const ManualLowDark: Story = {
  ...ManualLow,
  globals: { theme: 'dark' },
};
/** 8.21: the disclaimer was closed. */
export const DisclaimerHidden: Story = { args: { disclaimerHidden: true } };
export const FastPaceDark: Story = { ...FastPace, globals: { theme: 'dark' } };
export const GoalReachedDark: Story = {
  ...GoalReached,
  globals: { theme: 'dark' },
};
export const MinorDark: Story = { ...Minor, globals: { theme: 'dark' } };
/** OCT-228: an older weighing in RU on 375 px; the weight row caption stays on one line. */
export const WeightCaptionRu: Story = {
  args: { weighedOn: '2026-11-03' },
  globals: { viewport: { value: 'iphoneSE' }, locale: 'ru' },
};
export const WeightCaptionEn: Story = {
  args: { weighedOn: '2026-11-03', units: 'us' },
  globals: { viewport: { value: 'iphoneSE' }, theme: 'dark' },
};
/** 8.19: feet and inches, pounds. */
export const UsUnits: Story = { args: { units: 'us' } };
export const Dark: Story = { globals: { theme: 'dark' } };
export const FirstVisitDark: Story = {
  ...FirstVisit,
  globals: { theme: 'dark' },
};
export const RangeErrorDark: Story = {
  ...RangeError,
  globals: { theme: 'dark' },
};
export const Russian: Story = { globals: { locale: 'ru' } };
/** D.1: columns 3 : 2, the norm column sticks with Save. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** 8.15: offline — values only, no save bar, the assistant greyed out with why; «How it’s calculated» works. */
export const Offline: Story = { args: { readOnly: true } };
export const OfflineDark: Story = { ...Offline, globals: { theme: 'dark' } };
export const OfflineManual: Story = {
  args: { ...ManualSet.args, readOnly: true },
};

/** ADR-0045 §3: the target is from expenditure and the goal changed — «Recalculate» / «Keep». */
export const AdaptiveGoalChanged: Story = {
  args: {
    initial: {
      profile: {
        ...filled,
        goal: 'maintain',
        targetWeightKg: null,
        deadline: null,
      },
      manual: {
        kcal: 1970,
        proteinPct: 26,
        fatPct: 30,
        carbsPct: 44,
        adaptiveAt: '2026-11-07',
      },
      rev: 1,
    },
    expenditure: {
      status: 'ok',
      kcal: 2220,
      avgKcal: 2100,
      mealDays: 19,
      kgPerWeek: -0.13,
      days: 21,
      from: '2026-10-24',
      to: '2026-11-13',
    },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement);
    (await body.findByRole('radio', { name: /Gain|Набрать/ })).click();
  },
};

export const AdaptiveGoalChangedDark: Story = {
  ...AdaptiveGoalChanged,
  globals: { theme: 'dark' },
};

/** OCT-1329: only the body fat goal changed — the question names the protein share. */
export const AdaptiveFatGoalChanged: Story = {
  args: {
    initial: {
      profile: {
        ...filled,
        weightKg: 82,
        targetWeightKg: 76,
        targetFatPct: null,
        deadline: null,
      },
      manual: {
        kcal: 2250,
        proteinPct: 23,
        fatPct: 30,
        carbsPct: 47,
        adaptiveAt: '2026-11-07',
      },
      rev: 1,
    },
    expenditure: {
      status: 'ok',
      kcal: 2700,
      avgKcal: 2250,
      mealDays: 19,
      kgPerWeek: -0.3,
      days: 21,
      from: '2026-10-24',
      to: '2026-11-13',
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = await canvas.findByRole('textbox', {
      name: /^(Target body fat|Целевой % жира)$/,
    });
    await userEvent.type(input, '15');
    await userEvent.tab();
    await canvas.findByText(/^(Protein: 26% instead|Белок: 26\s% вместо)/);
    await expect(pastBox(canvasElement, '.profile__ask')).toEqual([]);
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};
export const AdaptiveFatGoalChangedDark: Story = {
  ...AdaptiveFatGoalChanged,
  globals: { theme: 'dark' },
};
export const AdaptiveFatGoalChanged320LargeTextRussian: Story = {
  ...AdaptiveFatGoalChanged,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largerText],
};

/** The form at 320 px with text at 175 %: the birth date with the age wraps under its label (OCT-1182). */
export const Filled320LargeText: Story = {
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        canvasElement.querySelector('.inline-field--date')?.textContent,
      ).toMatch(/years|лет/),
    );
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};
export const Filled320LargeTextRussian: Story = {
  ...Filled320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1292: nothing sticks out of the cards, a diet chip out of its row, a word out of its chip. */
const expectInCards = async (root: HTMLElement) => {
  for (const box of [
    '.norm-card',
    '.list__rows',
    '.choice-chips',
    '.choice-chips__chip',
  ]) {
    await expect(root.querySelector(box)).not.toBeNull();
    await expect(pastBox(root, box)).toEqual([]);
  }
  await expect(pastWindow(root, '.profile *')).toEqual([]);
};

/** OCT-1292: a manual goal — the badge, «Reset to calculated» and the diet chips stay in their cards. */
export const ManualSet320LargeText: Story = {
  ...Filled320LargeText,
  // The canvas padding grows with the text: a narrower row, where «1500 g» used to break.
  parameters: { layout: 'padded' },
  args: ManualSet.args,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', {
      name: /Reset to calculated|Сбросить к расчёту/,
    });
    await expectInCards(canvasElement);
  },
};
export const ManualSet320LargeTextRussian: Story = {
  ...ManualSet320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

const expectGramsOnOneLine = async (root: HTMLElement) => {
  await expect(root.querySelectorAll('.profile__grams')).toHaveLength(3);
  await expect(wrapped(root, '.profile__grams')).toEqual([]);
};

/** OCT-1292: the longest real grams stay on one line with their unit. */
export const ManualAllProtein320LargeText: Story = {
  ...ManualSet320LargeText,
  args: {
    initial: {
      profile: filled,
      manual: { kcal: 6000, proteinPct: 100, fatPct: 0, carbsPct: 0 },
      rev: 1,
    },
  },
  play: async (context) => {
    await ManualSet320LargeText.play!(context);
    await expect(
      context.canvasElement.querySelector('.profile__grams')?.textContent,
    ).toMatch(/^1500 (g|г)$/);
    await expectGramsOnOneLine(context.canvasElement);
  },
};
export const ManualAllProtein320LargeTextRussian: Story = {
  ...ManualAllProtein320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1292: a share typed by mistake does not push the names of the rows out on the left. */
export const ManualHugeShare320LargeText: Story = {
  ...ManualSet320LargeText,
  args: ManualAllProtein320LargeText.args,
  play: async (context) => {
    const { canvas, canvasElement, userEvent } = context;
    for (const name of [
      /^(Protein|Белки)$/,
      /^(Fat|Жиры)$/,
      /^(Carbs|Углеводы)$/,
    ]) {
      const input = await canvas.findByRole('textbox', { name });
      await userEvent.clear(input);
      await userEvent.type(input, '9999');
      await expect(input).toHaveValue('9999');
    }
    await expectGramsOnOneLine(canvasElement);
    await expectInCards(canvasElement);
  },
};
export const ManualHugeShare320LargeTextRussian: Story = {
  ...ManualHugeShare320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** Both goals empty: the long placeholders fit the row (OCT-1239). */
export const EmptyGoals320LargeTextRussian: Story = {
  ...Filled320LargeTextRussian,
  args: withProfile({
    targetWeightKg: null,
    targetFatPct: null,
    deadline: null,
  }),
};

/** Pixels of the placeholder that don't fit: `scrollWidth` leaves the placeholder out. */
const placeholderCut = (input: HTMLInputElement) => {
  const css = getComputedStyle(input);
  const text = document.createElement('span');
  text.textContent = input.placeholder;
  text.style.cssText = `position: absolute; white-space: nowrap; font: ${css.font}; font-weight: ${getComputedStyle(input, '::placeholder').fontWeight}`;
  input.parentElement!.append(text);
  const { width } = text.getBoundingClientRect();
  text.remove();
  // The input is content-box: its width is the room for the text.
  return Math.floor(width - parseFloat(css.width));
};

/** An empty goal in focus: no unit yet, so «optional» is not cut (OCT-1251). */
export const EmptyGoalFocused320LargeText: Story = {
  ...Filled320LargeText,
  args: EmptyGoals320LargeTextRussian.args,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = await canvas.findByRole<HTMLInputElement>('textbox', {
      name: /^(Target weight|Целевой вес)$/,
    });
    await userEvent.click(input);
    await expect(input).toHaveFocus();
    await expect(placeholderCut(input)).toBeLessThanOrEqual(0);
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};
export const EmptyGoalFocused320LargeTextRussian: Story = {
  ...EmptyGoalFocused320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** Two wrong fields in a group: each has its own line under it (OCT-1251). */
export const TwoErrors320LargeText: Story = {
  ...Filled320LargeText,
  args: withProfile({ targetWeightKg: 900, targetFatPct: 70, deadline: null }),
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(canvas.getAllByRole('alert')).toHaveLength(2));
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};
export const TwoErrors320LargeTextRussianDark: Story = {
  ...TwoErrors320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru', theme: 'dark' },
};

/** OCT-1239: the body fat goal and what it means; «Use 76 kg» fills the field. */
export const FatGoal: Story = {
  args: {
    ...withProfile({
      weightKg: 82,
      targetWeightKg: 73,
      targetFatPct: 15,
      deadline: null,
    }),
    weighings: [-14, -7, 0].map((d) => ({
      date: addDays(today, d),
      weightKg: 82,
      bodyFatPct: 21.2,
    })),
  },
};
export const FatGoalRussianDark: Story = {
  ...FatGoal,
  globals: { locale: 'ru', theme: 'dark' },
};
/** E: not below the current body fat, the only fat error that stops a save. */
export const FatGoalError: Story = {
  ...FatGoal,
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByRole('textbox', {
      name: /^(Target body fat|Целевой % жира)$/,
    });
    await userEvent.clear(input);
    await userEvent.type(input, '23');
    await canvas.findByText(/must be below|должен быть меньше/);
  },
};
export const FatGoalErrorRussianDark: Story = {
  ...FatGoalError,
  globals: { locale: 'ru', theme: 'dark' },
};
/** E: Save stays active and leads to the first field with an error, clear of the bar. */
export const SaveLeadsToError: Story = {
  ...FatGoal,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement, userEvent }) => {
    for (const [name, value] of [
      [/^(Target body fat|Целевой % жира)$/, '23'],
      [/^(Height|Рост)$/, '260'],
    ] as const) {
      const input = await canvas.findByRole('textbox', { name });
      await userEvent.clear(input);
      await userEvent.type(input, value);
    }
    window.scrollTo(0, document.body.scrollHeight);
    await userEvent.click(
      canvas.getByRole('button', { name: /^(Save|Сохранить)$/ }),
    );
    const height = canvas.getByRole('textbox', { name: /^(Height|Рост)$/ });
    await expect(height).toHaveFocus();
    const bar = canvasElement.querySelector('.save-bar')!;
    await waitFor(() => {
      const { top, bottom } = height.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(bar.getBoundingClientRect().top);
    });
  },
};
export const SaveLeadsToErrorRussianDark: Story = {
  ...SaveLeadsToError,
  globals: { ...SaveLeadsToError.globals, locale: 'ru', theme: 'dark' },
};
export const FatGoal320LargeTextRussian: Story = {
  ...FatGoal,
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largerText],
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText('Уйдёт и безжировая масса');
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};

/** OCT-1433: the notice's text clear of its close button, the assistant button in its column, no sideways scroll. */
const expectLargeTextFits = async (root: HTMLElement) => {
  await waitFor(() =>
    expect(root.querySelector('.profile__nowrap')).not.toBeNull(),
  );
  // The close button starts where the paragraph's column ends.
  for (const box of ['.disclaimer p', '.profile__agent']) {
    await expect(root.querySelector(box)).not.toBeNull();
    await expect(pastBox(root, box)).toEqual([]);
  }
  const button = root.querySelector('.profile__agent .button')!;
  await expect(pastBox(root, '.profile__agent .button')).toEqual([]);
  await expect(button.scrollHeight).toBeLessThanOrEqual(button.clientHeight);
  await expect(pastWindow(root, '.profile *')).toEqual([]);
};
// No locale: e2e/stories.spec.ts runs these in both languages.
export const Filled320LargerTextPadded: Story = {
  // The canvas padding grows with the text: a narrower column than in the app.
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: ({ canvasElement }) => expectLargeTextFits(canvasElement),
};
export const Filled320LargestTextPadded: Story = {
  ...Filled320LargerTextPadded,
  decorators: [largestText],
};
/** The column as wide as in the app. */
export const Filled320LargestText: Story = {
  ...Filled320LargestTextPadded,
  parameters: { layout: 'fullscreen' },
};
export const AdaptiveGoalChanged320LargestText: Story = {
  ...Filled320LargestTextPadded,
  args: AdaptiveGoalChanged.args,
  play: async (context) => {
    const { canvas, canvasElement } = context;
    await AdaptiveGoalChanged.play!(context);
    await canvas.findByRole('button', { name: /^(Recalculate|Пересчитать)$/ });
    await expect(pastBox(canvasElement, '.profile__ask')).toEqual([]);
    for (const button of canvasElement.querySelectorAll(
      '.profile__ask .button',
    ))
      await expect(button.scrollHeight).toBeLessThanOrEqual(
        button.clientHeight,
      );
    await expect(pastWindow(canvasElement, '.profile *')).toEqual([]);
  },
};
export const AdaptiveFatGoalChanged320LargestText: Story = {
  ...Filled320LargestTextPadded,
  args: AdaptiveFatGoalChanged.args,
  play: AdaptiveFatGoalChanged.play,
};
/** OCT-1503: the dates of the form at every text size: whole words inside their rows, the age too. */
export const Dates320LargeText: Story = {
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement,
      '.inline-field--date .inline-field__text',
      '.form-row:has(.inline-field--date)',
    ),
};
