import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, waitFor } from 'storybook/test';
import { largeText } from '../../../.storybook/largeText';
import { SHAKE } from '../kitchen/fixtures';
import { useRow } from './fixtures';
import { WaterCard } from './WaterCard';

const meta = {
  title: 'Screens/Water/WaterCard',
  component: WaterCard,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>{Story()}</div>
    ),
  ],
  args: {
    // A fixed past day: the goal sparks play once in a story, not every load.
    today: '2026-11-14',
    ml: 750,
    goalMl: 2000,
    units: 'metric',
    drinks: [],
    hint: false,
    onLog: () => {},
    onOther: () => {},
    onHide: () => {},
    onEdit: () => {},
    onAdd: () => {},
    onOpenDay: () => {},
    onFavorite: () => {},
    favoritesFull: false,
  },
  // Names follow the story locale; `drinks` adds own ones after the built-ins.
  render: function Render(args) {
    return <WaterCard {...args} drinks={[...useRow(), ...args.drinks]} />;
  },
} satisfies Meta<typeof WaterCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** 1.1 */
export const Partial: Story = {};
export const PartialDark: Story = { globals: dark };
/** 1.4 */
export const GoalReached: Story = { args: { ml: 2000 } };
export const GoalReachedDark: Story = { ...GoalReached, globals: dark };
/** E-3.2: past the goal the glass stays full. */
export const OverGoal: Story = { args: { ml: 2600 } };
/** 1.6 */
export const Empty: Story = { args: { ml: 0, hint: true } };
export const EmptyDark: Story = { ...Empty, globals: dark };
export const FluidOunces: Story = { args: { units: 'us' } };
export const Russian: Story = { globals: { locale: 'ru' } };

/** D.1: the right column on desktop — the wheel scrolls the row, its right edge fades while more is left. */
const column = {
  decorators: [
    (Story: () => React.JSX.Element) => (
      <div style={{ maxWidth: 360 }}>{Story()}</div>
    ),
  ],
  globals: { viewport: { value: 'desktop' } },
};
export const DesktopColumn: Story = column;
export const DesktopColumnDark: Story = {
  ...column,
  globals: { ...column.globals, ...dark },
};

/** 1.2: held «Coffee with milk» — the amount menu with kcal, «Hide from the row». */
const menuOf = (at: number) => ({
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const tile = await waitFor(() => {
      const el = canvasElement.querySelectorAll('.drink-tile')[at];
      if (!el) throw new Error('no tiles yet');
      return el;
    });
    // A person holds a tile they see: one past the row's edge is scrolled in first.
    tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    fireEvent.contextMenu(tile);
  },
});
const menu = menuOf(1);
export const Menu: Story = menu;
export const MenuDark: Story = { ...menu, globals: dark };
export const MenuRussian: Story = { ...menu, globals: { locale: 'ru' } };

/** 1.2: an own drink — «Edit drink» under the line instead of «Hide from the row». */
const own = {
  args: {
    drinks: [
      {
        key: 'custom:1',
        name: 'Oat latte',
        illustration: 'coffee' as const,
        countsWater: true,
        per100: { kcal: 48, proteinG: 1.5, fatG: 2, carbsG: 6 },
      },
    ],
  },
  ...menuOf(8),
};
export const MenuOwn: Story = own;
export const MenuOwnDark: Story = { ...own, globals: dark };
/** OCT-627 4a: an own drink with a photo, a favourite — the photo on the tile and the lifted tile, right after water. */
const ownPhoto = {
  args: {
    drinks: [
      {
        ...own.args.drinks[0]!,
        photoId: 'banana.jpg',
        favorite: true,
        tapMl: 330,
      },
    ],
  },
  render: function Render(args: React.ComponentProps<typeof WaterCard>) {
    const [water, ...rest] = useRow();
    return <WaterCard {...args} drinks={[water!, ...args.drinks, ...rest]} />;
  },
};
export const OwnPhoto: Story = ownPhoto;
export const OwnPhotoDark: Story = { ...ownPhoto, globals: dark };
export const MenuOwnPhoto: Story = { ...ownPhoto, ...menuOf(1) };
export const MenuOwnPhotoDark: Story = {
  ...ownPhoto,
  ...menuOf(1),
  globals: dark,
};

/** OCT-627 4a: starred drinks right after water, a star at top left. */
const favorites = {
  render: function Render(args: React.ComponentProps<typeof WaterCard>) {
    const all = useRow();
    const fav = new Set(['juice', 'tea']);
    const drinks = [
      all[0]!,
      ...all
        .filter((d) => fav.has(d.key))
        .map((d) => ({ ...d, favorite: true })),
      ...all.filter((d) => d.key !== 'water' && !fav.has(d.key)),
    ];
    return <WaterCard {...args} drinks={drinks} />;
  },
};
export const Favorites: Story = favorites;
export const FavoritesDark: Story = { ...favorites, globals: dark };
export const FavoritesRussian: Story = {
  ...favorites,
  globals: { locale: 'ru' },
};
/** OCT-627 4b: held starred «Juice» — «Remove from favorites». */
export const MenuFavorite: Story = { ...favorites, ...menuOf(1) };
export const MenuFavoriteDark: Story = {
  ...favorites,
  ...menuOf(1),
  globals: dark,
};
/** 20 favourites: no «Add to favorites», only the other items. */
export const MenuFavoritesFull: Story = {
  args: { favoritesFull: true },
  ...menuOf(1),
};

/** OCT-627 5a: a photo drink logged 3 times — «Save to my drinks?» under the card. */
const tip = {
  args: {
    tip: { name: 'Coconut latte', onSave: () => {}, onClose: () => {} },
  },
};
export const Tip: Story = tip;
export const TipDark: Story = { ...tip, globals: dark };
/** OCT-627 5a: the tip with the shot of the drink's last meal. */
const tipPhoto = {
  args: {
    tip: {
      name: 'Coconut latte',
      photoId: 'banana.jpg',
      onSave: () => {},
      onClose: () => {},
    },
  },
};
export const TipPhoto: Story = tipPhoto;
export const TipPhotoDark: Story = { ...tipPhoto, globals: dark };
export const TipRussian: Story = {
  args: {
    tip: { name: 'Кокосовый латте', onSave: () => {}, onClose: () => {} },
  },
  globals: { locale: 'ru' },
};

/** OCT-627 4c: drink recipes in the row — the recipe photo, or its illustration without one. */
const recipeTile = (id: number, name: string, photoId: string | null) => ({
  key: `recipe:${id}`,
  name,
  illustration: 'drinks' as const,
  countsWater: true,
  per100: { kcal: 87, proteinG: 8.7, fatG: 1.6, carbsG: 9.4 },
  recipe: { ...SHAKE, id, name, photoId, isDrink: true },
  tapMl: 350,
});
const recipes = {
  args: {
    drinks: [
      recipeTile(4, 'Protein shake', 'banana.jpg'),
      recipeTile(5, 'Berry smoothie', null),
    ],
  },
};
export const Recipes: Story = recipes;
export const RecipesDark: Story = { ...recipes, globals: dark };
/** A recipe tile's menu: «Open recipe», no «Hide from the row». */
export const MenuRecipe: Story = { ...recipes, ...menuOf(8) };
export const MenuRecipeDark: Story = {
  ...recipes,
  ...menuOf(8),
  globals: dark,
};

/** 320 px, large text: long names wrap and end in an ellipsis, the chevron stays by the unit (OCT-1169). */
const longNames = {
  decorators: [largeText],
  args: {
    ml: 1750,
    drinks: [
      {
        key: 'custom:2',
        name: 'Coffee with oat milk, cinnamon, vanilla syrup and a small pinch of sea salt, hot',
        illustration: 'coffee' as const,
        countsWater: true,
        per100: { kcal: 48, proteinG: 1.5, fatG: 2, carbsG: 6 },
      },
      {
        key: 'custom:3',
        name: 'Superlongcoconutalmondoatcashewmilkshake',
        illustration: 'coffee' as const,
        countsWater: true,
        per100: { kcal: 48, proteinG: 1.5, fatG: 2, carbsG: 6 },
      },
    ],
  },
};
export const NarrowLargeTextLongNames: Story = {
  ...longNames,
  globals: { viewport: { value: 'phone320' } },
};
export const NarrowLargeTextLongNamesRuDark: Story = {
  ...longNames,
  globals: { viewport: { value: 'phone320' }, locale: 'ru', theme: 'dark' },
};
export const NarrowLargeText10000: Story = {
  ...longNames,
  args: { ...longNames.args, ml: 10000 },
  globals: { viewport: { value: 'phone320' } },
};
export const NarrowLargeText10000RuDark: Story = {
  ...longNames,
  args: { ...longNames.args, ml: 10000 },
  globals: { viewport: { value: 'phone320' }, locale: 'ru', theme: 'dark' },
};
