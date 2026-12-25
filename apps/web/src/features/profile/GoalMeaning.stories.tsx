import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import {
  addDays,
  bodyBasis,
  weightToKg,
  type Profile,
  type Units,
} from '@oct/shared';
import {
  bannerIcon,
  brokenNumbers,
  largeText,
  largerText,
  largestText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import { GoalMeaning } from './GoalMeaning';

const TODAY = '2026-12-22';
const PROFILE: Profile = {
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  weightKg: 82,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 76,
  deadline: null,
  targetFatPct: 15,
};

type Args = {
  goal?: Partial<Profile>;
  /** Current body fat; null: no readings. */
  fat?: number | null;
  readings?: number;
  /** Days since the last reading. */
  ago?: number;
  units?: Units;
  offline?: boolean;
};

function Story({
  goal,
  fat = 21.2,
  readings = 4,
  ago = 0,
  units = 'metric',
  offline,
}: Args) {
  const profile = { ...PROFILE, ...goal };
  const points = Array.from({ length: readings }, (_, i) => ({
    date: addDays(TODAY, (i - readings + 1) * 7 - ago),
    weightKg: profile.weightKg!,
    bodyFatPct: fat,
  }));
  return (
    <GoalMeaning
      profile={profile}
      basis={bodyBasis(points, TODAY)}
      units={units}
      today={TODAY}
      onUse={offline ? undefined : fn()}
    />
  );
}

const meta = {
  title: 'Screens/Profile/GoalMeaning',
  component: Story,
} satisfies Meta<typeof Story>;
export default meta;
type S = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };

/** A: the weight and the body fat agree. */
export const Consistent: S = {};
export const ConsistentRussianDark: S = { globals: { ...ru, ...dark } };
/** B: lean mass would go. */
export const LeanLoss: S = { args: { goal: { targetWeightKg: 73 } } };
export const LeanLossDark: S = { ...LeanLoss, globals: dark };
export const LeanLossRussian: S = { ...LeanLoss, globals: ru };
/** C: lean mass would have to grow. */
export const LeanGain: S = {
  args: { goal: { weightKg: 78, targetWeightKg: 73 }, fat: 22.3 },
};
export const LeanGainDark: S = { ...LeanGain, globals: dark };
export const LeanGainRussian: S = { ...LeanGain, globals: ru };
/** Neither goal has a value to offer. */
export const NothingToOffer: S = {
  args: { goal: { targetWeightKg: 60, targetFatPct: 21 } },
};
export const NothingToOfferRussianDark: S = {
  ...NothingToOffer,
  globals: { ...ru, ...dark },
};
/** D1 */
export const FatOnly: S = { args: { goal: { targetWeightKg: null } } };
export const FatOnlyRussianDark: S = {
  ...FatOnly,
  globals: { ...ru, ...dark },
};
/** D2 */
export const WeightOnly: S = {
  args: { goal: { targetWeightKg: 73, targetFatPct: null } },
};
export const WeightOnlyRussianDark: S = {
  ...WeightOnly,
  globals: { ...ru, ...dark },
};
/** F: below the safe minimum. */
export const LowFat: S = {
  args: { goal: { targetWeightKg: 68.7, targetFatPct: 6 } },
};
export const LowFatDark: S = { ...LowFat, globals: dark };
export const LowFatRussian: S = { ...LowFat, globals: ru };
/** G */
export const NoReadings: S = { args: { fat: null } };
export const NoReadingsDark: S = { ...NoReadings, globals: dark };
export const NoReadingsRussian: S = { ...NoReadings, globals: ru };
const woman = { sex: 'female', goal: 'gain', weightKg: 56 } as const;
/** H */
export const Gain: S = {
  args: {
    goal: {
      ...woman,
      targetWeightKg: 59,
      targetFatPct: 24,
      deadline: '2027-09-01',
    },
    fat: 24,
  },
};
export const GainRussianDark: S = { ...Gain, globals: { ...ru, ...dark } };
/** I: lean mass would have to grow too fast. */
export const GainFast: S = {
  args: {
    goal: {
      ...woman,
      targetWeightKg: 62,
      targetFatPct: 22,
      deadline: '2027-03-01',
    },
    fat: 24,
  },
};
export const GainFastDark: S = { ...GainFast, globals: dark };
export const GainFastRussian: S = { ...GainFast, globals: ru };
/** J */
export const Maintain: S = {
  args: {
    goal: {
      sex: 'female',
      goal: 'maintain',
      weightKg: 70,
      targetWeightKg: null,
      targetFatPct: 24,
    },
    fat: 28,
  },
};
export const MaintainRussianDark: S = {
  ...Maintain,
  globals: { ...ru, ...dark },
};
/** K1 */
export const OneReading: S = { args: { readings: 1 } };
export const OneReadingRussianDark: S = {
  ...OneReading,
  globals: { ...ru, ...dark },
};
/** K2 */
export const OldReading: S = { args: { ago: 38 } };
export const OldReadingRussianDark: S = {
  ...OldReading,
  globals: { ...ru, ...dark },
};
export const Offline: S = { args: { ...LeanLoss.args, offline: true } };

const fits: S['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByRole('heading');
  await expect(pastWindow(canvasElement, '.goal-meaning *')).toEqual([]);
  // A clipped text is wider than its own box.
  const clipped = [...canvasElement.querySelectorAll('.goal-meaning *')].filter(
    (el) =>
      el instanceof HTMLElement &&
      el.clientWidth > 0 &&
      getComputedStyle(el).overflowX !== 'visible' &&
      el.scrollWidth > el.clientWidth,
  );
  await expect(clipped.map((el) => el.className)).toEqual([]);
};
/** Pounds and the largest numbers on the narrowest phone. */
export const Extreme320: S = {
  args: {
    goal: {
      weightKg: weightToKg(660, 'us'),
      targetWeightKg: weightToKg(254.6, 'us'),
      targetFatPct: 20.5,
    },
    fat: 59.9,
    units: 'us',
    readings: 1,
    ago: 400,
  },
  parameters: { layout: 'fullscreen' },
  globals: phone320,
  play: fits,
};
export const Extreme320LargeText: S = {
  ...Extreme320,
  decorators: [largeText],
};
export const Extreme320LargeTextRussianDark: S = {
  ...Extreme320LargeText,
  globals: { ...phone320, ...ru, ...dark },
};
export const GainFast320LargeTextRussian: S = {
  ...GainFast,
  parameters: { layout: 'fullscreen' },
  decorators: [largeText],
  globals: { ...phone320, ...ru },
  play: fits,
};

const hintFits: S['play'] = async (context) => {
  await fits(context);
  const { canvasElement } = context;
  await expect(pastBox(canvasElement, '.banner__body')).toEqual([]);
  await expect(
    brokenNumbers(canvasElement.querySelector('.banner__text')!),
  ).toEqual([]);
  await expect(bannerIcon(canvasElement)).toBe('above');
};
/** OCT-1368: large text, the icon above the text and no number torn, the buttons included. */
export const LeanLoss320LargerText: S = {
  ...LeanLoss,
  decorators: [largerText],
  globals: phone320,
  play: hintFits,
};
export const LeanLoss320LargerTextRussian: S = {
  ...LeanLoss320LargerText,
  globals: { ...phone320, ...ru },
};
export const LeanLoss320LargestText: S = {
  ...LeanLoss320LargerText,
  decorators: [largestText],
};
export const LeanLoss320LargestTextRussian: S = {
  ...LeanLoss320LargestText,
  globals: { ...phone320, ...ru },
};
export const GainFast320LargerTextRussian: S = {
  ...GainFast,
  decorators: [largerText],
  globals: { ...phone320, ...ru },
  play: hintFits,
};
