import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DishesCard } from './DishesCard';
import { dishesOf, dishMealsOf, MONTH_DISH_MEALS } from './fixtures';

const WEEK_MEALS = dishMealsOf([
  ['Oatmeal with milk', 2, 290, 250, 'breakfast'],
  ['Borscht', 2, 240, 500, 'lunch'],
  ['Latte', 2, 60, 250, 'snack'],
]);
const RARE_MEALS = dishMealsOf([
  ['Pasta carbonara', 2, 780, 370, 'dinner'],
  ['Caesar salad', 1, 420, 230, 'dinner'],
  ['Cottage cheese pancakes', 1, 380, 165, 'breakfast'],
]);
const NO_GRAMS_MEALS = dishMealsOf([
  ['Oatmeal with milk', 18, 290, 250, 'breakfast'],
  ['Canteen lunch', 6, 650, null, 'lunch'],
]);

const meta = {
  title: 'Report/DishesCard',
  component: DishesCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    dishes: dishesOf(MONTH_DISH_MEALS),
    meals: MONTH_DISH_MEALS,
    mode: 'month',
    onOpenDay: fn(),
  },
} satisfies Meta<typeof DishesCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const desktop = { viewport: { value: 'desktop' } };

/** 2.9: favorite, frequent with «Show all · 10», most kcal. */
export const Month: Story = {};
export const MonthDark: Story = { globals: dark };
export const MonthRu: Story = { globals: ru };
export const MonthDesktop: Story = { globals: desktop };

/** «Show all» opens the list in place. */
export const AllFrequent: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(
      await c.findByRole('button', { name: /Show all\s· 10/ }),
    );
    await expect(
      c.queryByRole('button', { name: /Show all\s· 10/ }),
    ).toBeNull();
  },
};

/** 2D: a week, no dish eaten 3 times — no «Favorite». */
export const NoFavorite: Story = {
  args: {
    dishes: dishesOf(WEEK_MEALS),
    meals: WEEK_MEALS,
    mode: 'week',
  },
};

/** E-2.4: fewer than 2 repeated dishes — only «Frequent». */
export const OnlyFrequent: Story = {
  args: { dishes: dishesOf(RARE_MEALS), meals: RARE_MEALS },
};

/** A dish logged without grams has no density. */
export const NoGrams: Story = {
  args: { dishes: dishesOf(NO_GRAMS_MEALS), meals: NO_GRAMS_MEALS },
};
export const NoGramsDarkRu: Story = {
  args: NoGrams.args,
  globals: { ...dark, ...ru },
};

/** 2.10: the dish sheet with its days; a dialog on desktop. */
export const Sheet: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const rows = await c.findAllByRole('button', {
      name: /Pasta carbonara|Паста карбонара/,
    });
    await userEvent.click(rows[0]!);
  },
};
export const SheetDarkRu: Story = { ...Sheet, globals: { ...dark, ...ru } };
export const SheetDesktop: Story = { ...Sheet, globals: desktop };
