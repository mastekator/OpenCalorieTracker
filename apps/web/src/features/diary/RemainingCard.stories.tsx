import type { Meta, StoryObj } from '@storybook/react-vite';
import { remainingOf, type Macros } from '@oct/shared';
import { useLayoutEffect, type ReactNode } from 'react';
import { expect, fn, waitFor } from 'storybook/test';
import {
  checkBurnedLine,
  largestText,
  largeText,
  pastBox,
} from '../../../.storybook/largeText';
import { atPath } from '../../ui/navStory';
import { FULL_DAY } from '../micros/fixtures';
import { MicrosLine } from '../micros/MicrosLine';
import { BurnedLine, StepsLine } from './BurnedLine';
import { RemainingCard } from './RemainingCard';

const NORM: Macros = { kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 };
const day = (eaten: Macros, norm: Macros | null = NORM) => ({
  eaten,
  norm,
  remaining: norm && remainingOf(norm, eaten),
});

const meta = {
  title: 'Diary/RemainingCard',
  component: RemainingCard,
  decorators: [atPath],
  args: {
    ...day({ kcal: 1240, proteinG: 68, fatG: 52, carbsG: 141 }),
    weekRemainingKcal: 7270,
    onMacro: fn(),
  },
} satisfies Meta<typeof RemainingCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 2.1 */
export const Normal: Story = {};
/** 2.2: kcal over, fat over, protein and carbs still left (AC-1.5). */
export const Over: Story = {
  args: {
    ...day({ kcal: 2240, proteinG: 96, fatG: 82, carbsG: 232 }),
    weekRemainingKcal: 6270,
  },
};
/** Exactly the norm: «0 kcal left» (E-1.1). */
export const AtNorm: Story = {
  args: day({ kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 }),
};
/** 2.4 */
export const Empty: Story = {
  args: day({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 }),
};
export const WeekOver: Story = { args: { weekRemainingKcal: -1350 } };
/** 2.3 */
export const NoNorm: Story = {
  args: {
    ...day({ kcal: 1240, proteinG: 68, fatG: 52, carbsG: 141 }, null),
    weekRemainingKcal: undefined,
  },
};
export const WeekFocusVisible: Story = {
  parameters: { pseudo: { focusVisible: true } },
};
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
  decorators: [(Story) => <div style={{ maxWidth: 560 }}>{Story()}</div>],
};

/** «What to eat?» next to the number (OCT-783 A). */
export const Ideas: Story = {
  args: { ideas: { onOpen: fn(), offline: false } },
};
export const IdeasDark: Story = { ...Ideas, globals: { theme: 'dark' } };
export const IdeasDesktop: Story = {
  ...Ideas,
  globals: { viewport: { value: 'desktop' } },
  decorators: Desktop.decorators,
};
/** B: offline — disabled, «Needs internet» under it. */
export const IdeasOffline: Story = {
  args: { ideas: { onOpen: fn(), offline: true } },
};
export const IdeasOfflineDark: Story = {
  ...IdeasOffline,
  globals: { theme: 'dark' },
};

/** Micronutrients module on: its line at the card's bottom (OCT-786 B). */
export const WithMicros: Story = {
  args: {
    micros: (
      <MicrosLine
        meals={FULL_DAY}
        profile={{ sex: 'female', birthDate: '1994-05-01' }}
        date="2026-12-03"
        onOpen={fn()}
      />
    ),
  },
};
export const WithMicrosDark: Story = {
  ...WithMicros,
  globals: { theme: 'dark' },
};
/** Week over with the micros line below: the week line stays centred (OCT-915). */
export const WeekOverWithMicros: Story = {
  args: { ...WithMicros.args, weekRemainingKcal: -1350 },
};
/** Today's total from the phone at the bottom, «Left» unchanged (ADR-0048 §7). */
export const Burned: Story = {
  args: {
    burned: <BurnedLine kcal={420} updatedAt="2026-12-09T06:20:00.000Z" />,
  },
  play: async ({ canvasElement }) =>
    waitFor(() => checkBurnedLine(canvasElement)),
};
export const BurnedDark: Story = { ...Burned, globals: { theme: 'dark' } };
/** OCT-1371: the micros line right under it, the text stays centred. */
export const BurnedWithMicros: Story = {
  ...Burned,
  args: {
    ...WithMicros.args,
    burned: (
      <BurnedLine
        kcal={439}
        steps={12808}
        updatedAt="2026-12-09T06:20:00.000Z"
      />
    ),
  },
};
export const BurnedWithMicrosDark: Story = {
  ...BurnedWithMicros,
  globals: { theme: 'dark' },
};
/** Steps alone: no sheet behind the line, the same edges. */
export const StepsOnly: Story = {
  ...Burned,
  args: { burned: <StepsLine steps={12808} /> },
};
export const StepsOnlyWithMicros: Story = {
  ...Burned,
  args: { ...WithMicros.args, burned: <StepsLine steps={12808} /> },
};

/** Root font at 150 %, as with large text in the browser; reset on leaving the story. */
function LargeText({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = '';
    };
  }, []);
  return children;
}

/** 4-digit grams and norms at 320 px with 150 % text: «/ norm» moves under the number (OCT-1034). */
export const LongValues: Story = {
  args: day(
    { kcal: 12400, proteinG: 1068, fatG: 952, carbsG: 1141 },
    { kcal: 21000, proteinG: 1200, fatG: 1700, carbsG: 2400 },
  ),
  globals: { viewport: { value: 'phone320' } },
  decorators: [(Story) => <LargeText>{Story()}</LargeText>],
};
export const LongValuesDark: Story = {
  ...LongValues,
  globals: { ...LongValues.globals, theme: 'dark' },
};
export const LongValuesRu: Story = {
  ...LongValues,
  globals: { ...LongValues.globals, locale: 'ru' },
};
export const LongValuesRuDark: Story = {
  ...LongValues,
  globals: { ...LongValues.globals, locale: 'ru', theme: 'dark' },
};
/** Over the norm at 320 px / 150 %: the warning icon may take its own line. */
export const LongValuesOver: Story = {
  ...LongValues,
  args: day(
    { kcal: 4150, proteinG: 300, fatG: 150, carbsG: 400 },
    { kcal: 2000, proteinG: 120, fatG: 70, carbsG: 250 },
  ),
};
export const LongValuesOverRuDark: Story = {
  ...LongValuesOver,
  globals: { ...LongValues.globals, locale: 'ru', theme: 'dark' },
};

/** OCT-1358: five digits stay inside the card at 320 px with large text. */
const fits: Story['play'] = async ({ canvas, canvasElement }) => {
  await canvas.findByText(/^12[,\s]690$/);
  await expect(pastBox(canvasElement, '.remaining')).toEqual([]);
};
const FIVE = day(
  { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
  { kcal: 12690, proteinG: 120, fatG: 70, carbsG: 240 },
);
export const FiveDigits320: Story = {
  args: FIVE,
  globals: { viewport: { value: 'phone320' } },
  // The usual text size keeps the usual number.
  play: async (context) => {
    await fits(context);
    const number = context.canvasElement.querySelector('.remaining__number')!;
    await expect(getComputedStyle(number).fontSize).toBe('56px');
  },
};
export const FiveDigits320LargeText: Story = {
  args: FIVE,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
  play: fits,
};
export const FiveDigits320LargeTextRussian: Story = {
  ...FiveDigits320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const FiveDigits320LargestText: Story = {
  ...FiveDigits320LargeText,
  decorators: [largestText],
};
export const FiveDigits320LargestTextRussian: Story = {
  ...FiveDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const FiveDigitsNoNorm320LargestText: Story = {
  ...FiveDigits320LargestText,
  args: {
    ...day({ kcal: 12690, proteinG: 68, fatG: 52, carbsG: 141 }, null),
    weekRemainingKcal: undefined,
  },
};
