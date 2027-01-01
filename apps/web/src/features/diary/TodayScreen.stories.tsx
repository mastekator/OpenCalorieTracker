import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  brokenWords,
  inFirstRow,
  largestText,
  pastWindow,
  largerText,
} from '../../../.storybook/largeText';
import { dayProgress, type Macros, type Meal } from '@oct/shared';
import { expect, waitFor, fn } from 'storybook/test';
import { useT } from '../../i18n';
import { NavBar } from '../../ui/NavBar/NavBar';
import { atPath } from '../../ui/navStory';
import { EMPTY_PROFILE } from '../../data/DataContext';
import { WeightCard } from '../weight/WeightCard';
import { DRINKS, entry, useRow } from '../water/fixtures';
import { WaterCard } from '../water/WaterCard';
import { PILAF, PILAF_READY } from '../kitchen/fixtures';
import { SupplementsCard } from '../supplements/SupplementsCard';
import { LONG, LONG_NAME, LONG_WORD, SUPPS } from '../supplements/fixtures';
import { ReadyBlock } from './ReadyBlock';
import { TodayView } from './TodayScreen';

const NORM: Macros = { kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 };

const meal = (over: Partial<Meal>) =>
  ({
    id: 1,
    clientId: 'm1',
    eatenAt: '2026-11-14T05:12:00Z',
    tzOffsetMin: 180,
    localDate: '2026-11-14',
    mealType: 'breakfast',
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

const MEALS = [
  meal({
    clientId: 'm1',
    items: dishes('Oatmeal with milk', 'Coffee with milk'),
    kcal: 523,
    proteinG: 18,
    fatG: 14,
    carbsG: 80,
  }),
  meal({
    clientId: 'm2',
    mealType: 'lunch',
    eatenAt: '2026-11-14T10:24:00Z',
    photo: { id: 'demo', full: true },
    items: dishes('Buckwheat with mushrooms', 'Grilled chicken breast'),
    kcal: 716.6,
    proteinG: 50,
    fatG: 38,
    carbsG: 61,
  }),
];
const OVER = [
  ...MEALS,
  meal({
    clientId: 'm3',
    mealType: 'dinner',
    eatenAt: '2026-11-14T16:40:00Z',
    items: dishes('Pasta carbonara', 'Tiramisu'),
    kcal: 1000,
    proteinG: 28,
    fatG: 30,
    carbsG: 91,
  }),
];

/** The app screen around the view: large «Today» navbar and the content column. */
function InScreen({ children }: { children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="screen screen--wide">
      <NavBar large title={t('nav.today')} />
      <main className="screen__body">{children}</main>
    </div>
  );
}

/** OCT-189 §1: last on the phone, above the drop zone on desktop. */
const WEIGHT = (
  <WeightCard
    today="2026-11-14"
    units="metric"
    weighings={[
      { date: '2026-11-10', weightKg: 80.6, status: 'synced' },
      { date: '2026-11-14', weightKg: 80.2, status: 'synced' },
    ]}
    profile={EMPTY_PROFILE}
    online
    onAdd={() => {}}
    onOpen={() => {}}
    onSetGoal={() => {}}
    onRetry={() => {}}
  />
);

const meta = {
  title: 'Diary/TodayScreen',
  component: TodayView,
  decorators: [(Story) => <InScreen>{Story()}</InScreen>, atPath],
  parameters: { layout: 'fullscreen' },
  args: {
    onMacro: () => {},
    today: '2026-11-14',
    meals: MEALS,
    norm: NORM,
    weekRemainingKcal: 7270,
    onOpen: () => {},
    onSetNorm: () => {},
    onCopyDay: fn(),
    weight: WEIGHT,
  },
} satisfies Meta<typeof TodayView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** The usual text size: three macros and three tiles in a row (OCT-1557). */
const threeInRow: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('.remaining__macros')).not.toBeNull(),
  );
  for (const grid of ['.remaining__macros', '.today__capture'])
    await expect(inFirstRow(canvasElement, grid)).toBe(3);
};

/** 2.1 */
export const Normal: Story = { play: threeInRow };
export const Normal320: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: threeInRow,
};
export const NormalDark: Story = { globals: dark };
/** 2.2 */
export const Over: Story = { args: { meals: OVER, weekRemainingKcal: -350 } };
export const OverDark: Story = { ...Over, globals: dark };
/** 2.3 */
export const NoNorm: Story = { args: { norm: null } };
export const NoNormDark: Story = { ...NoNorm, globals: dark };
/** 2.4 */
export const EmptyDay: Story = { args: { meals: [] } };
export const EmptyDayDark: Story = { ...EmptyDay, globals: dark };
/** 2.5: no norm and no meals, no onboarding. */
export const FirstRun: Story = { args: { meals: [], norm: null } };
export const FirstRunDark: Story = { ...FirstRun, globals: dark };
/** 2.6: skeletons after 300 ms. */
export const Loading: Story = { args: { meals: undefined, norm: undefined } };
export const LoadingDark: Story = { ...Loading, globals: dark };
/** A meal just saved flashes accent-soft (OCT-16 A.6). */
export const JustSaved: Story = { args: { highlight: 'm2' } };
export const Russian: Story = { globals: { locale: 'ru' } };
/** D.1: 3 : 2, drop zone and «Enter manually» on the right. */
export const Desktop: Story = { globals: desktop, play: threeInRow };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
export const DesktopEmpty: Story = { ...EmptyDay, globals: desktop };

/** 4.5: «AI on this device» off, a line under the date (OCT-178). */
export const AiOff: Story = { args: { aiOff: true } };
export const AiOffDark: Story = { ...AiOff, globals: dark };
export const AiOffRussian: Story = { ...AiOff, globals: { locale: 'ru' } };
export const AiOffDesktop: Story = { ...AiOff, globals: desktop };
export const AiOffDesktopDark: Story = {
  ...AiOff,
  globals: { ...desktop, ...dark },
};

function StoryWater() {
  return (
    <WaterCard
      today="2026-11-14"
      ml={750}
      goalMl={2000}
      units="metric"
      hint={false}
      onLog={() => {}}
      onOther={() => {}}
      onHide={() => {}}
      onEdit={() => {}}
      onAdd={() => {}}
      onOpenDay={() => {}}
      onFavorite={() => {}}
      favoritesFull={false}
      drinks={useRow()}
    />
  );
}

/** OCT-147 1.1, 4.3: the water module on — the card and the drinks row among the meals. */
const WATER = {
  args: {
    waterOn: true,
    drinks: DRINKS,
    water: <StoryWater />,
  },
};
export const Water: Story = WATER;
export const WaterDark: Story = { ...WATER, globals: dark };
export const WaterDesktop: Story = { ...WATER, globals: desktop };
export const WaterDesktopDark: Story = {
  ...WATER,
  globals: { ...desktop, ...dark },
};

/** OCT-629 2.1: «Cooked at home» between the tiles and the meals, oldest first; a tap opens the serving sheet. */
const READY: Story = {
  args: {
    ready: (
      <ReadyBlock
        title="Cooked at home"
        online
        onSave={async () => {}}
        today="2026-11-14"
        recipes={[PILAF]}
        ready={[
          {
            dish: {
              ...PILAF_READY,
              id: 5,
              recipeId: null,
              name: 'Borscht',
              servingG: null,
              cookedAt: '2026-11-10T15:00:00.000Z',
            },
            leftG: 1400,
          },
          {
            dish: { ...PILAF_READY, cookedAt: '2026-11-14T08:00:00.000Z' },
            leftG: 1750,
          },
        ]}
        now={new Date('2026-11-14T10:00:00')}
        onLog={async () => 'story'}
        onUndoLog={async () => {}}
      />
    ),
  },
};
export const Ready: Story = READY;
export const ReadyDark: Story = { ...READY, globals: dark };
export const ReadyDesktop: Story = { ...READY, globals: desktop };
export const ReadyDesktopDark: Story = {
  ...READY,
  globals: { ...desktop, ...dark },
};

const LONG_SUPPS = [...LONG, ...SUPPS];

/** OCT-932: 80-character dish, drink and supplement names end with an ellipsis; the screen never scrolls sideways. */
const LONG_NAMES: Story = {
  args: {
    ...WATER.args,
    meals: [
      meal({
        clientId: 'm1',
        items: dishes(LONG_NAME, LONG_WORD),
        kcal: 523,
        proteinG: 18,
        fatG: 14,
        carbsG: 80,
      }),
    ],
    drinks: [entry({ drinkKey: undefined, name: LONG_WORD })],
    supplements: (
      <SupplementsCard
        supplements={LONG_SUPPS}
        doses={[]}
        progress={dayProgress(LONG_SUPPS, [], '2026-11-14')}
        online
        onMark={() => {}}
        onOpenDay={() => {}}
        onList={() => {}}
        onAdd={() => {}}
      />
    ),
  },
};
export const LongNames: Story = LONG_NAMES;
export const LongNamesDark: Story = { ...LONG_NAMES, globals: dark };
export const LongNamesDesktop: Story = { ...LONG_NAMES, globals: desktop };
export const LongNamesDesktopDark: Story = {
  ...LONG_NAMES,
  globals: { ...desktop, ...dark },
};

/** «Copy day» at 320 px with text at 175 %: it wraps under the title instead of squeezing it (OCT-1181). */
export const Normal320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.list__head')).not.toBeNull(),
    );
    await expect(pastWindow(canvasElement, '.screen *')).toEqual([]);
    // Not squeezed beside the button, where the title broke letter by letter.
    await expect(
      brokenWords(canvasElement.querySelector('.list__head .list__title')!),
    ).toEqual([]);
  },
};
export const Normal320LargeTextRussian: Story = {
  ...Normal320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** OCT-1358: 200 % text, five digits: the page never scrolls sideways.
    OCT-1557: macros and tiles go one under another, their words stay whole. */
const BIG_NORM = { ...NORM, kcal: 13930 };
const firstWeight = (
  <WeightCard
    today="2026-11-14"
    units="metric"
    weighings={[]}
    profile={EMPTY_PROFILE}
    online
    onAdd={() => {}}
    onOpen={() => {}}
    onSetGoal={() => {}}
    onRetry={() => {}}
  />
);
export const FiveDigits320LargestText: Story = {
  args: { norm: BIG_NORM },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('.remaining')).not.toBeNull(),
    );
    await expect(pastWindow(canvasElement, '.screen *')).toEqual([]);
    for (const grid of ['.remaining__macros', '.today__capture'])
      await expect(inFirstRow(canvasElement, grid)).toBe(1);
    for (const el of canvasElement.querySelectorAll(
      '.remaining .macro__name, .today__tile',
    ))
      await expect(brokenWords(el)).toEqual([]);
  },
};
export const FiveDigits320LargestTextDark: Story = {
  ...FiveDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, ...dark },
};
export const FiveDigits320LargestTextRussian: Story = {
  ...FiveDigits320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** No norm, no weighings: the invite strip and «Log your weight». */
export const FirstDays320LargestText: Story = {
  ...FiveDigits320LargestText,
  args: { norm: null, weight: firstWeight },
};
export const FirstDays320LargestTextRussian: Story = {
  ...FirstDays320LargestText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
