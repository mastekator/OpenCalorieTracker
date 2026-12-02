import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, fn, within } from 'storybook/test';
import type { FoodHit, Product } from '@oct/shared';
import { ApiError } from '../../api/client';
import type { HistoryDish } from '../../data/DataContext';
import { ReadyBlock } from '../../features/diary/ReadyBlock';
import { PILAF, READY_LEFT, RECIPES } from '../../features/kitchen/fixtures';
import { useT } from '../../i18n';
import { ManualDishSheet } from './ManualDishSheet';
import type { SearchFoods, SearchOff } from './FoodSearch';

const food = (id: number, name: string, kcal100: number): FoodHit => ({
  id: `usda:${id}`,
  name,
  kcal100,
  protein100: 4,
  fat100: 1,
  carbs100: 21,
  per: 'g',
  portions: [],
  last: null,
});
const FOODS = [
  food(1, 'Buckwheat, boiled', 110),
  food(2, 'Buckwheat, dry', 343),
  food(3, 'Buckwheat porridge with milk', 138),
  food(4, 'Buckwheat flakes', 330),
];
const HISTORY: HistoryDish[] = [
  {
    name: 'Buckwheat with chicken',
    grams: 200,
    kcal: 290,
    proteinG: 20,
    fatG: 8,
    carbsG: 34,
    eatenAt: '2026-11-29T12:00:00Z',
  },
];

const found: SearchFoods = async (_q, offset) =>
  offset
    ? { foods: [food(5, 'Buckwheat noodles', 348)], more: false }
    : { foods: FOODS, more: true };
const none: SearchFoods = async () => ({ foods: [], more: false });
const offline: SearchFoods = async () => {
  throw new ApiError(0, 'network');
};
const broken: SearchFoods = async () => {
  throw new ApiError(500, 'internal');
};
// Never answers: the database is still searching.
const slow: SearchFoods = () => new Promise(() => {});

const offProduct = (
  code: string,
  name: string,
  brand: string | null,
  kcal100: number,
): Product => ({
  code,
  name,
  brand,
  kcal100,
  protein100: 12,
  fat100: 3,
  carbs100: 62,
  per: 'g',
  servingG: null,
  servingText: null,
  packG: 900,
  pieces: null,
  last: null,
});
const offFound: SearchOff = async () => ({
  products: [
    offProduct('4600000000014', 'Buckwheat groats', 'Green Field', 313),
    offProduct('4600000000021', 'Buckwheat bread', null, 245),
  ],
  off: 'found',
});
const offDown: SearchOff = async () => ({ products: [], off: 'down' });
const offSlow: SearchOff = () => new Promise(() => {});

const meta = {
  title: 'UI/ManualDishSheet/FoodSearch',
  component: ManualDishSheet,
  args: {
    units: 'metric',
    onAdd: fn(),
    onClose: fn(),
    foods: found,
    history: async () => HISTORY,
    recipes: RECIPES,
    onRecipe: fn(),
    lookup: async () => ({
      product: null,
      from: null,
      off: 'offline' as const,
    }),
  },
} satisfies Meta<typeof ManualDishSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Types into the search; the sheet is a modal dialog outside the canvas. */
const type =
  (value: string, then?: (body: HTMLElement) => Promise<void>) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const body = canvasElement.ownerDocument.body;
    fireEvent.change(await within(body).findByRole('searchbox'), {
      target: { value },
    });
    await then?.(body);
  };
const tap = (name: RegExp) => async (body: HTMLElement) =>
  (await within(body).findByRole('button', { name })).click();

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 1.1: open, focused, recent recipes and the hint. */
export const Start: Story = {};
export const StartDark: Story = { globals: dark };

/** OCT-629 2.3: «Cooked at home» first, above «Earlier»; filtered with the search. */
function CookedGroup({ name }: { name: string }) {
  const { t } = useT();
  return (
    <ReadyBlock
      ready={READY_LEFT.filter((r) =>
        r.dish.name
          .toLocaleLowerCase()
          .includes(name.trim().toLocaleLowerCase()),
      )}
      title={t('ready.block_today')}
      recipes={[PILAF]}
      today="2026-11-14"
      now={new Date('2026-11-14T10:00:00')}
      online
      onSave={async () => {}}
      onOpen={fn()}
    />
  );
}
const cooked = {
  args: { cooked: (name: string) => <CookedGroup name={name} /> },
} satisfies Story;
export const Cooked: Story = cooked;
export const CookedDark: Story = { ...cooked, globals: dark };
export const CookedRussian: Story = { ...cooked, globals: { locale: 'ru' } };
export const CookedRussianDark: Story = {
  ...cooked,
  globals: { locale: 'ru', ...dark },
};
/** Typed «pil»: only the pilaf row is left in the group. */
export const CookedFiltered: Story = { ...cooked, play: type('pil') };

/** 1.2: «Earlier», «Product database» with «Show more», «Fill in yourself». */
export const Results: Story = { play: type('buckw') };
export const ResultsDark: Story = { play: type('buckw'), globals: dark };
export const ResultsDesktop: Story = { play: type('buckw'), globals: desktop };
export const ResultsRussian: Story = {
  play: type('греч'),
  globals: { locale: 'ru' },
};
/** «Show more» tapped: the next page below. */
export const More: Story = {
  play: type('buckw', tap(/^(Show more|Показать ещё)$/)),
};

/** The database still searching: «Earlier» and «Fill in yourself» only. */
export const Searching: Story = { args: { foods: slow }, play: type('buckw') };

/** 3.1: nothing anywhere. */
export const NothingFound: Story = {
  args: { foods: none, history: async () => [], recipes: [] },
  play: type('kgpr'),
};
export const NothingFoundDark: Story = {
  args: { foods: none, history: async () => [], recipes: [] },
  play: type('kgpr'),
  globals: dark,
};

/** 3.2: offline — «Earlier» and a note instead of the database. */
export const Offline: Story = { args: { foods: offline }, play: type('buckw') };
export const OfflineDark: Story = {
  args: { foods: offline },
  play: type('buckw'),
  globals: dark,
};

/** The server answered with an error: the general note, manual entry stays. */
export const ServerError: Story = {
  args: { foods: broken },
  play: type('buckw'),
};
export const ServerErrorDark: Story = {
  args: { foods: broken },
  play: type('buckw'),
  globals: dark,
};

/** 3.4: 8–14 digits offer the barcode lookup. */
export const Digits: Story = { play: type('4006381333931') };
export const DigitsDark: Story = {
  play: type('4006381333931'),
  globals: dark,
};

const APPLE: FoodHit = {
  ...food(6, 'Apple', 52),
  protein100: 0.3,
  fat100: 0.2,
  carbs100: 14,
  portions: [
    { kind: 'piece', g: 180 },
    { kind: 'slice', g: 25 },
    { kind: 'tbsp', g: 15 },
  ],
};
const MILK: FoodHit = {
  ...food(7, 'Milk 2.5%', 52),
  protein100: 2.8,
  fat100: 2.5,
  carbs100: 4.7,
  per: 'ml',
  portions: [{ kind: 'cup', g: 240 }],
};
const only =
  (hit: FoodHit): SearchFoods =>
  async () => ({ foods: [hit], more: false });

/** 2.1: a food with portions, 1 piece; up to 3 kinds and grams in the switch. */
export const PickedPortion: Story = {
  args: { foods: only(APPLE) },
  play: type('appl', tap(/^Apple/)),
};
export const PickedPortionDark: Story = {
  args: { foods: only(APPLE) },
  play: type('appl', tap(/^Apple/)),
  globals: dark,
};
export const PickedPortionRussian: Story = {
  args: { foods: only(APPLE) },
  play: type('appl', tap(/^Apple/)),
  globals: { locale: 'ru' },
};

/** 2.2: no portions, grams only, as last time. */
export const Picked: Story = {
  args: { foods: only({ ...FOODS[0]!, last: 200 }) },
  play: type('buckw', tap(/^Buckwheat, boiled/)),
};
export const PickedDark: Story = {
  args: { foods: only({ ...FOODS[0]!, last: 200 }) },
  play: type('buckw', tap(/^Buckwheat, boiled/)),
  globals: dark,
};

/** 2.3: a liquid per 100 ml, a cup. */
export const PickedLiquid: Story = {
  args: { foods: only(MILK) },
  play: type('milk', tap(/^Milk/)),
};
export const PickedLiquidDark: Story = {
  args: { foods: only(MILK) },
  play: type('milk', tap(/^Milk/)),
  globals: dark,
};
export const PickedLiquidUs: Story = {
  args: { foods: only(MILK), units: 'us' },
  play: type('milk', tap(/^Milk/)),
};

/** OCT-603: Open Food Facts under the database, with the brand. */
export const OpenFoodFacts: Story = {
  args: { off: offFound },
  play: type('buckw'),
};
export const OpenFoodFactsDark: Story = {
  args: { off: offFound },
  play: type('buckw'),
  globals: dark,
};
export const OpenFoodFactsWaiting: Story = {
  args: { off: offSlow },
  play: type('buckw'),
};
export const OpenFoodFactsWaitingDark: Story = {
  args: { off: offSlow },
  play: type('buckw'),
  globals: dark,
};
/** No answer in 2.5 s: a quiet note, the database stays. */
export const OpenFoodFactsDown: Story = {
  args: { off: offDown },
  play: type('buckw'),
};
export const OpenFoodFactsDownDark: Story = {
  args: { off: offDown },
  play: type('buckw'),
  globals: dark,
};
