import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import type { Meal } from '@oct/shared';
import { largestText, pastBox, textRect } from '../../../.storybook/largeText';
import { LONG_NAME, LONG_WORD } from '../../features/meals/parts.fixtures';
import { ConflictSheet } from './ConflictSheet';

const dish = (name: string, grams: number, kcal: number) =>
  ({
    name,
    grams,
    unit: 'g',
    kcal,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  }) as Meal['items'][number];

// OCT-157: dinner on 12 Nov, edited offline on the phone at 19:55 and on the laptop at 20:10.
const meal = (over: Partial<Meal>): Meal => ({
  id: 5,
  clientId: '00000000-0000-4000-8000-000000000005',
  eatenAt: '2026-11-12T19:30:00Z',
  tzOffsetMin: 0,
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: [],
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  editRev: 4,
  editedAt: Date.UTC(2026, 10, 12, 20, 10),
  ...over,
});

const soup = dish('Chicken soup', 300, 240);
const bread = dish('Rye bread', 60, 150);
const MINE = meal({
  items: [
    dish('Chicken soup', 400, 320),
    bread,
    dish('Sour cream sauce', 40, 92),
  ],
  kcal: 562,
});
const THEIRS = meal({
  items: [soup, bread, dish('Tea with lemon', 250, 30)],
  kcal: 420,
});

const meta = {
  title: 'Sync/ConflictSheet',
  component: ConflictSheet,
  args: {
    mine: MINE,
    editedAt: Date.UTC(2026, 10, 12, 19, 55),
    theirs: THEIRS,
    units: 'metric',
    onKeep: fn(),
    onClose: fn(),
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ConflictSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

const desktop = { viewport: { value: 'desktop' } };

/** 2.1: dishes differ, one only in each version, the same one folded as unchanged. */
export const Dishes: Story = {};
export const DishesDark: Story = { globals: { theme: 'dark' } };
export const DishesDesktop: Story = {
  args: { desktop: true },
  globals: desktop,
};
/** OCT-451: short names keep their badge on its own line, so rows face each other. */
export const DishesDesktopRu: Story = {
  args: { desktop: true },
  globals: { ...desktop, locale: 'ru' },
};
export const DishesDesktopDark: Story = {
  args: { desktop: true },
  globals: { ...desktop, theme: 'dark' },
};

/** 2.2: meal type, date and time, photo. */
export const Fields: Story = {
  args: {
    mine: meal({
      items: [soup],
      kcal: 240,
      mealType: 'snack',
      eatenAt: '2026-11-13T09:00:00Z',
      localDate: '2026-11-13',
    }),
    theirs: meal({ items: [soup], kcal: 240, photo: { id: 'p1', full: true } }),
  },
};
export const FieldsDark: Story = { ...Fields, globals: { theme: 'dark' } };

/** 2.3: the first of three meals waiting. */
export const Several: Story = { args: { progress: { i: 1, n: 3 } } };
export const SeveralDesktop: Story = {
  args: { progress: { i: 2, n: 3 }, desktop: true },
  globals: desktop,
};

/** 2.4: theirs changed while open; a tap on the old one would not apply. */
export const Updated: Story = { args: { updated: true } };
export const UpdatedDark: Story = {
  args: { updated: true },
  globals: { theme: 'dark' },
};
export const UpdatedDesktop: Story = {
  args: { updated: true, desktop: true },
  globals: desktop,
};

/** 3.1: deleted on the other device; mine whole, «Restore» and «Delete» of one size. */
const deleted = {
  theirs: undefined,
  deletedAt: Date.UTC(2026, 10, 12, 20, 10),
};
export const Deleted: Story = { args: deleted };
export const DeletedDark: Story = {
  args: deleted,
  globals: { theme: 'dark' },
};
export const DeletedDesktop: Story = {
  args: { ...deleted, desktop: true },
  globals: desktop,
};
export const DeletedDesktopDark: Story = {
  args: { ...deleted, desktop: true },
  globals: { ...desktop, theme: 'dark' },
};
/** A long entry: the dialog stops at its max height and scrolls inside. */
export const LongDesktop: Story = {
  args: {
    desktop: true,
    mine: meal({
      items: Array.from({ length: 14 }, (_, i) =>
        dish(`Dish ${i + 1}`, 100, 100),
      ),
      kcal: 1400,
    }),
    theirs: meal({
      items: Array.from({ length: 14 }, (_, i) =>
        dish(`Dish ${i + 1}`, 120, 120),
      ),
      kcal: 1680,
    }),
  },
  globals: desktop,
};

/** OCT-1423: a dish with parts is in both versions; only its changed part is listed. */
const inBowl = (items: Meal['items'], name = 'Rice with chicken') =>
  items.map((i) => ({
    ...i,
    partOf: {
      id: 'bowl',
      name,
      illustration: 'poultry' as const,
      illustrationManual: false,
    },
  }));
const chicken = dish('Fried chicken', 100, 280);
const egg = dish('Fried egg', 55, 115);
const rice = (grams: number) => dish('Steamed rice', grams, grams * 1.3);
const partChanged = {
  mine: meal({
    items: [...inBowl([rice(250), chicken, egg]), bread],
    kcal: 870,
  }),
  theirs: meal({
    items: [...inBowl([rice(180), chicken, egg]), bread],
    kcal: 779,
  }),
};
export const DishPart: Story = { args: partChanged };
export const DishPartDark: Story = {
  args: partChanged,
  globals: { theme: 'dark' },
};
export const DishPartRu: Story = {
  args: partChanged,
  globals: { locale: 'ru' },
};
export const DishPartDesktop: Story = {
  args: { ...partChanged, desktop: true },
  globals: desktop,
};
/** Taken apart on the other device: the food is there, as rows of its own. */
const takenApart = {
  mine: meal({ items: inBowl([rice(250), chicken, egg]), kcal: 720 }),
  theirs: meal({ items: [rice(180), chicken, egg], kcal: 629 }),
};
export const DishApart: Story = { args: takenApart };
export const DishApartDark: Story = {
  args: takenApart,
  globals: { theme: 'dark' },
};
export const DishApartRu: Story = {
  args: takenApart,
  globals: { locale: 'ru' },
};
export const DishDeleted: Story = {
  args: { ...deleted, mine: partChanged.mine },
};
/** Nothing leaves its card, and the total does not lie on the device name. */
const cardsFit: Story['play'] = async ({ canvasElement }) => {
  const { body } = canvasElement.ownerDocument;
  await waitFor(() =>
    expect(body.querySelectorAll('.version-card')).toHaveLength(2),
  );
  await expect(pastBox(body, '.version-card')).toEqual([]);
  for (const head of body.querySelectorAll('.version-card__head')) {
    const titles = textRect(head.querySelector('.version-card__titles')!);
    const kcal = textRect(head.querySelector('.version-card__kcal')!);
    await expect(titles.right <= kcal.left || titles.bottom <= kcal.top).toBe(
      true,
    );
  }
};
/** 80 characters and a word of 40 at 320 px. */
export const DishLong320: Story = {
  args: {
    mine: meal({
      items: inBowl([dish(LONG_WORD, 1180, 11234), rice(100)], LONG_NAME),
      kcal: 11364,
    }),
    theirs: meal({
      items: [dish(LONG_WORD, 1000, 9520), rice(100)],
      kcal: 9650,
    }),
  },
  globals: { viewport: { value: 'phone320' } },
  play: cardsFit,
};
/** 200 %: weight and kcal wrap in the card, the total goes under the device name. */
export const DishPart320LargestText: Story = {
  args: partChanged,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: cardsFit,
};
export const DishPart320LargestTextRu: Story = {
  ...DishPart320LargestText,
  globals: { ...DishPart320LargestText.globals, locale: 'ru' },
};
export const DishLong320LargestText: Story = {
  ...DishLong320,
  decorators: [largestText],
};
export const DishLong320LargestTextRu: Story = {
  ...DishLong320LargestText,
  globals: { ...DishLong320.globals, locale: 'ru' },
};
