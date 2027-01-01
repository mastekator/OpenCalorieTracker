import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  brokenWords,
  pastWindow,
  largerText,
  inFirstRow,
  largestText,
  pastBox,
} from '../../../.storybook/largeText';
import type { Macros, Meal } from '@oct/shared';
import { expect, waitFor, fn } from 'storybook/test';
import { entry } from '../water/fixtures';
import { DiaryDay } from './DiaryDay';

const TODAY = '2026-11-14';
const DAY = '2026-11-12';
const NORM: Macros = { kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 };

const meal = (over: Partial<Meal>) =>
  ({
    id: 1,
    clientId: String(over.id),
    eatenAt: `${DAY}T10:24:00Z`,
    tzOffsetMin: 180,
    localDate: DAY,
    mealType: 'lunch',
    photo: null,
    recalcOffer: false,
    items: [],
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    ...over,
  }) as Meal;
const dishes = (...names: string[]) =>
  names.map((name) => ({ name })) as Meal['items'];

// Early to late, as useMeals gives them.
const MEALS = [
  meal({
    id: 1,
    mealType: 'breakfast',
    eatenAt: `${DAY}T05:12:00Z`,
    items: dishes('Oatmeal with milk', 'Coffee with milk'),
    kcal: 523,
    proteinG: 18,
    fatG: 14,
    carbsG: 80,
  }),
  meal({
    id: 2,
    items: dishes('Buckwheat with mushrooms', 'Grilled chicken breast'),
    kcal: 716.6,
    proteinG: 52,
    fatG: 22,
    carbsG: 70,
  }),
  meal({
    id: 3,
    mealType: 'dinner',
    eatenAt: `${DAY}T16:55:00Z`,
    items: dishes('Salmon', 'Rice', 'Salad'),
    kcal: 720.4,
    proteinG: 40,
    fatG: 26,
    carbsG: 76,
  }),
];

const noop = () => {};
const meta = {
  title: 'Diary/DiaryDay',
  component: DiaryDay,
  args: {
    onMacro: noop,
    date: DAY,
    today: TODAY,
    meals: MEALS,
    norm: NORM,
    onDate: noop,
    onOpen: noop,
    onDelete: noop,
    onAdd: noop,
    onCopyDay: fn(),
  },
} satisfies Meta<typeof DiaryDay>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The usual text size: three macros in a row (OCT-1557). */
const threeInRow: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('.day-total__macros')).not.toBeNull(),
  );
  await expect(inFirstRow(canvasElement, '.day-total__macros')).toBe(3);
};

/** 6.1 */
export const PastDay: Story = { play: threeInRow };
export const PastDay320: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: threeInRow,
};
/** 6.2: «›» disabled, the full date under «Today», «Add entry». */
export const Today: Story = {
  args: { date: TODAY, meals: MEALS.map((m) => ({ ...m, localDate: TODAY })) },
};
export const Over: Story = {
  args: {
    meals: [
      ...MEALS,
      meal({
        id: 4,
        mealType: 'snack',
        eatenAt: `${DAY}T19:00:00Z`,
        kcal: 420,
        fatG: 20,
      }),
    ],
  },
};
/** Until OCT-92 brings the norm to the client. */
export const NoNorm: Story = { args: { norm: null } };
/** 6.4 (also after deleting the last meal, E-2.1). */
export const Empty: Story = { args: { meals: [] } };
/** 6.12: skeletons after 300 ms. */
export const Loading: Story = { args: { meals: undefined } };
export const Dark: Story = { globals: { theme: 'dark' } };
export const EmptyDark: Story = {
  args: { meals: [] },
  globals: { theme: 'dark' },
};
export const Russian: Story = { globals: { locale: 'ru' } };
export const Narrow: Story = { globals: { viewport: { value: 'iphoneSE' } } };
/** 320 px, Russian: the macros' «ещё …» wraps instead of running together. */
export const NarrowRussian: Story = {
  globals: { viewport: { value: 'iphoneSE' }, locale: 'ru' },
};
/** D.2: list left, total and «Add» right, trash buttons. */
export const Desktop: Story = {
  globals: { viewport: { value: 'desktop' } },
  play: threeInRow,
};
/** The narrowest side column: the window without the sidebar and the page sides. The stories test opens it at 320 px, as a phone. */
export const Desktop1024: Story = {
  globals: { viewport: { value: 'desktop1024' } },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="desktop-1024">
        <style>{`@media (min-width: 1024px) {
          .desktop-1024 {
            margin-inline-start: var(--sidebar-width);
            padding-inline: var(--desktop-gutter);
          }
        }`}</style>
        {Story()}
      </div>
    ),
  ],
  play: threeInRow,
};
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};

// OCT-147 4.3–4.4: the water module on; juice by noon goes between lunch and dinner.
const DRINKS = [
  entry({ clientId: 'd1', date: DAY, takenAt: `${DAY}T09:30:00Z` }),
  entry({
    clientId: 'd2',
    date: DAY,
    takenAt: `${DAY}T12:05:00Z`,
    drinkKey: 'water',
    illustration: 'drinks-water',
    ml: 500,
    kcal: 0,
    proteinG: 0,
    carbsG: 0,
  }),
];
const WATER = { goalMl: 2500, onOpen: noop };
export const Water: Story = { args: { drinks: DRINKS, water: WATER } };
export const WaterDark: Story = { ...Water, globals: { theme: 'dark' } };
export const WaterRussian: Story = { ...Water, globals: { locale: 'ru' } };
export const WaterUs: Story = { args: { ...Water.args, units: 'us' } };
export const WaterDesktop: Story = {
  ...Water,
  globals: { viewport: { value: 'desktop' } },
};
export const WaterDesktopDark: Story = {
  ...Water,
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
// OCT-144 5.4: «Supplements: N of M» under water, or alone under the total.
const SUPPLEMENTS = { done: 3, planned: 4, onOpen: noop };
export const Supplements: Story = {
  args: { drinks: DRINKS, water: WATER, supplements: SUPPLEMENTS },
};
export const SupplementsDark: Story = {
  ...Supplements,
  globals: { theme: 'dark' },
};
export const SupplementsRussian: Story = {
  ...Supplements,
  globals: { locale: 'ru' },
};
export const SupplementsWithoutWater: Story = {
  args: { supplements: SUPPLEMENTS },
};

/** Only drinks that day: the list instead of the empty state. */
export const OnlyDrinks: Story = {
  args: { meals: [], drinks: DRINKS, water: WATER },
};
export const OnlyDrinksDark: Story = {
  ...OnlyDrinks,
  globals: { theme: 'dark' },
};
export const OnlyDrinksRussian: Story = {
  ...OnlyDrinks,
  globals: { locale: 'ru' },
};
/** Module off: no rows, the juice kcal stay in the total. */
export const WaterOff: Story = { args: { drinks: DRINKS } };

/** «Copy day» at 320 px with text at 175 %: it wraps under the title instead of squeezing it (OCT-1181). */
export const PastDay320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.list__head')).not.toBeNull(),
    );
    await expect(pastWindow(canvasElement, '.list__head *')).toEqual([]);
    // Not squeezed beside the button, where the title broke letter by letter.
    await expect(
      brokenWords(canvasElement.querySelector('.list__head .list__title')!),
    ).toEqual([]);
  },
};
export const PastDay320LargeTextRussian: Story = {
  ...PastDay320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1557: 200 % text at 320 px — the macros go one under another, their names stay whole. */
export const PastDay320LargestText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.day-total__macros')).not.toBeNull(),
    );
    await expect(inFirstRow(canvasElement, '.day-total__macros')).toBe(1);
    await expect(pastBox(canvasElement, '.day-total')).toEqual([]);
    for (const el of canvasElement.querySelectorAll('.macro__name'))
      await expect(brokenWords(el)).toEqual([]);
  },
};
export const PastDay320LargestTextDark: Story = {
  ...PastDay320LargestText,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
export const PastDay320LargestTextRussian: Story = {
  ...PastDay320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
