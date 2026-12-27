import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, within } from 'storybook/test';
import {
  largerText,
  largestText,
  largeText,
  pastBox,
  pastWindow,
  swipeOpen,
} from '../../../.storybook/largeText';
import { ReadyBlock } from '../diary/ReadyBlock';
import { KitchenView, type FridgeData } from './KitchenScreen';
import {
  CHEESECAKE,
  FRIDGE,
  FRIDGE_COOK,
  LONG_OTHERS,
  MEALS,
  OTHERS,
  PILAF,
  READY_LEFT,
  RECIPES,
} from './fixtures';

const fridge = (p: Partial<FridgeData> = {}): FridgeData => ({
  items: FRIDGE,
  online: true,
  search: async () => [],
  units: 'metric',
  onSave: fn(async () => {}),
  onAddMany: fn(async () => {}),
  onDelete: fn(async () => {}),
  ...p,
});

const meta = {
  title: 'Screens/Kitchen/KitchenScreen',
  component: KitchenView,
  parameters: { layout: 'fullscreen' },
  // The shell's classes, so «mobileOnly» bar buttons hide on desktop as in the app (layout.css).
  decorators: [
    (Story) => (
      <div className="app-shell">
        <div className="app-shell__content">
          <Story />
        </div>
      </div>
    ),
  ],
  args: { recipes: RECIPES, meals: MEALS, fridge: fridge() },
  // The tab and the filter live in history.state: each story starts on «Recipes · All».
  beforeEach: () => history.replaceState(null, ''),
} satisfies Meta<typeof KitchenView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 1.2: photo or illustration, kcal per 100 g and per serving, recently logged first. */
export const List: Story = {};
export const ListDark: Story = { globals: dark };
export const ListRussian: Story = { globals: { locale: 'ru' } };
export const ListDesktop: Story = { globals: desktop };
/** «+» without AI: «Enter manually» only. */
export const Add: Story = {
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /Add a recipe|Добавить рецепт/,
      }),
    );
  },
};
export const AddDark: Story = { ...Add, globals: dark };
/** «+» with AI set up: also «Recipe from text» with the AI sparkle. */
export const AddWithAi: Story = { ...Add, args: { ai: true } };
export const AddWithAiDark: Story = {
  ...Add,
  args: { ai: true },
  globals: dark,
};
/** 1.4: «New recipe» opens the editor. */
export const Empty: Story = { args: { recipes: [] } };
export const EmptyDark: Story = { args: { recipes: [] }, globals: dark };
/** OCT-433: with AI set up the empty list also offers «Recipe from text». */
export const EmptyWithAi: Story = { args: { recipes: [], ai: true } };
export const EmptyWithAiDark: Story = {
  args: { recipes: [], ai: true },
  globals: dark,
};
/** 1.5 → 3.7: «From a meal» — the last meals with dishes; a tap opens the editor. */
const pickMeal: Story = {
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /Add a recipe|Добавить рецепт/,
      }),
    );
    fireEvent.click(
      await within(document.body).findByText(/From a meal|Из приёма пищи/),
    );
  },
};
export const PickMeal: Story = pickMeal;
export const PickMealDark: Story = { ...pickMeal, globals: dark };
export const PickMealDesktop: Story = { ...pickMeal, globals: desktop };

/** OCT-352 2.2: a recipe without ingredients is marked «no ingredients». */
export const WithoutIngredients: Story = {
  args: { recipes: [CHEESECAKE, ...RECIPES] },
};
export const WithoutIngredientsDark: Story = {
  args: { recipes: [CHEESECAKE, ...RECIPES] },
  globals: dark,
};

/** OCT-629 §2: «Cooked» above the recipes, oldest first. */
const COOKED: Story = {
  args: {
    ready: (
      <ReadyBlock
        ready={READY_LEFT}
        title="Cooked"
        recipes={[PILAF]}
        today="2026-11-14"
        now={new Date('2026-11-14T10:00:00')}
        online
        onSave={async () => {}}
        onLog={async () => 'story'}
        onUndoLog={async () => {}}
      />
    ),
  },
};
export const Cooked: Story = COOKED;
export const CookedDark: Story = { ...COOKED, globals: dark };
export const CookedDesktop: Story = { ...COOKED, globals: desktop };
export const CookedDesktopDark: Story = {
  ...COOKED,
  globals: { ...desktop, ...dark },
};

/** OCT-791 B: the «Fridge» tab — at home, six rows then «N more items», ran out greyed. */
const FRIDGE_TAB: Story = {
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('radio', {
        name: /^(Fridge|Холодильник)$/,
      }),
    );
  },
};
export const Fridge: Story = FRIDGE_TAB;
export const FridgeDark: Story = { ...FRIDGE_TAB, globals: dark };
export const FridgeRussian: Story = {
  ...FRIDGE_TAB,
  globals: { locale: 'ru' },
};
/** OCT-791 Q: «Add an item» right of the title, two columns, «⋯» on hover. */
export const FridgeDesktop: Story = { ...FRIDGE_TAB, globals: desktop };
export const FridgeDesktopDark: Story = {
  ...FRIDGE_TAB,
  globals: { ...desktop, ...dark },
};
/** OCT-791 C: empty — «Add an item» and the note that the diary isn't affected. */
const FRIDGE_EMPTY: Story = {
  ...FRIDGE_TAB,
  args: { fridge: fridge({ items: [] }) },
};
export const FridgeEmpty: Story = FRIDGE_EMPTY;
export const FridgeEmptyDark: Story = { ...FRIDGE_EMPTY, globals: dark };
export const FridgeEmptyDesktop: Story = { ...FRIDGE_EMPTY, globals: desktop };
/** OCT-791 C with AI: tonal «Photograph the groceries» under «Add an item». */
const FRIDGE_EMPTY_AI: Story = {
  ...FRIDGE_EMPTY,
  args: { ai: true, fridge: fridge({ items: [] }) },
};
export const FridgeEmptyWithAi: Story = FRIDGE_EMPTY_AI;
export const FridgeEmptyWithAiDark: Story = {
  ...FRIDGE_EMPTY_AI,
  globals: dark,
};
export const FridgeEmptyWithAiOffline: Story = {
  ...FRIDGE_EMPTY_AI,
  args: { ai: true, fridge: fridge({ items: [], online: false }) },
};
/** OCT-1399: large text — a long word on a button wraps, the page doesn't scroll sideways. */
const FRIDGE_EMPTY_LARGE: Story = {
  ...FRIDGE_EMPTY_AI,
  decorators: [largeText],
  globals: { viewport: { value: 'phone320' } },
  play: async (context) => {
    await FRIDGE_TAB.play!(context);
    const root = context.canvasElement;
    await within(root).findByRole('button', {
      name: /Photograph the groceries|Сфотографировать продукты/,
    });
    await expect(pastWindow(root, '.screen-state *')).toEqual([]);
    await expect(pastBox(root, '.screen-state__action .button')).toEqual([]);
  },
};
export const FridgeEmptyLargeText320: Story = FRIDGE_EMPTY_LARGE;
export const FridgeEmptyLargeText320Russian: Story = {
  ...FRIDGE_EMPTY_LARGE,
  globals: { ...FRIDGE_EMPTY_LARGE.globals, locale: 'ru' },
};
export const FridgeEmptyLargeText320RussianDark: Story = {
  ...FRIDGE_EMPTY_LARGE,
  globals: { ...FRIDGE_EMPTY_LARGE.globals, locale: 'ru', ...dark },
};
export const FridgeEmptyLargestText390: Story = {
  ...FRIDGE_EMPTY_LARGE,
  decorators: [largestText],
  globals: {},
};
export const FridgeEmptyLargestText390Russian: Story = {
  ...FRIDGE_EMPTY_LARGE,
  decorators: [largestText],
  globals: { locale: 'ru' },
};
/** OCT-1399: a swipe uncovers «Delete»: 96 px, wider only when large text needs it. */
const swipe = (check: (width: number) => Promise<void>): Story => ({
  ...FRIDGE_TAB,
  globals: { viewport: { value: 'phone320' } },
  play: async (context) => {
    await FRIDGE_TAB.play!(context);
    const root = context.canvasElement;
    await within(root).findByText('Eggs');
    const row = root.querySelector<HTMLElement>('.fridge-row')!;
    await check(await swipeOpen(row, '.fridge-row__delete'));
  },
});
const FRIDGE_SWIPE = swipe((width) => expect(width).toBe(96));
const FRIDGE_SWIPE_LARGE: Story = {
  ...swipe((width) => expect(width).toBeGreaterThanOrEqual(96)),
  decorators: [largeText],
};
const ru320 = { ...FRIDGE_SWIPE.globals, locale: 'ru' };
export const FridgeSwipeOpen: Story = FRIDGE_SWIPE;
export const FridgeSwipeOpenRussian: Story = {
  ...FRIDGE_SWIPE,
  globals: ru320,
};
export const FridgeSwipeOpenLargeText: Story = FRIDGE_SWIPE_LARGE;
export const FridgeSwipeOpenLargeTextRussian: Story = {
  ...FRIDGE_SWIPE_LARGE,
  globals: ru320,
};
export const FridgeSwipeOpenLargeTextRussianDark: Story = {
  ...FRIDGE_SWIPE_LARGE,
  globals: { ...ru320, ...dark },
};
/** OCT-791 D: offline — from the cache, «+» and rows greyed, the reason on top. */
const FRIDGE_OFFLINE: Story = {
  ...FRIDGE_TAB,
  args: {
    fridge: fridge({
      online: false,
      syncedAt: new Date(new Date().setHours(12, 40)).getTime(),
    }),
  },
};
export const FridgeOffline: Story = FRIDGE_OFFLINE;
export const FridgeOfflineDark: Story = { ...FRIDGE_OFFLINE, globals: dark };
export const FridgeOfflineDesktop: Story = {
  ...FRIDGE_OFFLINE,
  globals: desktop,
};
export const FridgeOfflineDesktopDark: Story = {
  ...FRIDGE_OFFLINE,
  globals: { ...desktop, ...dark },
};

/** OCT-791 B: with AI, «Ideas from what I have» above the list; offline (D) it is greyed with the reason. */
const FRIDGE_IDEAS: Story = {
  ...FRIDGE_TAB,
  args: { ai: true, ideas: { card: { onOpen: fn(), offline: false } } },
};
export const FridgeIdeas: Story = FRIDGE_IDEAS;
export const FridgeIdeasDark: Story = { ...FRIDGE_IDEAS, globals: dark };
export const FridgeIdeasDesktop: Story = { ...FRIDGE_IDEAS, globals: desktop };
const FRIDGE_IDEAS_OFFLINE: Story = {
  ...FRIDGE_TAB,
  args: {
    ai: true,
    fridge: fridge({ online: false }),
    ideas: { card: { onOpen: fn(), offline: true } },
  },
};
export const FridgeIdeasOffline: Story = FRIDGE_IDEAS_OFFLINE;
export const FridgeIdeasOfflineDark: Story = {
  ...FRIDGE_IDEAS_OFFLINE,
  globals: dark,
};

/** OCT-791 N (OCT-830): «Can cook» — everything at home first, then «almost» with what is missing. */
const CAN_COOK: Story = {
  args: { fridge: fridge({ items: FRIDGE_COOK }) },
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('radio', {
        name: /^(Can cook|Можно приготовить)\s· /,
      }),
    );
  },
};
export const CanCook: Story = CAN_COOK;
export const CanCookDark: Story = { ...CAN_COOK, globals: dark };
export const CanCookRussian: Story = { ...CAN_COOK, globals: { locale: 'ru' } };
export const CanCookDesktop: Story = { ...CAN_COOK, globals: desktop };

/** Nothing cookable (K = 0): no chips at all, the plain list (OCT-830 design review). */
export const CanCookNone: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(PILAF.name);
    if (
      within(canvasElement).queryByRole('radiogroup', { name: 'Show recipes' })
    )
      throw new Error('chips with nothing to cook');
  },
};
export const CanCookNoneDark: Story = { ...CanCookNone, globals: dark };

/** OCT-1233 B2: another person's fridge — the choice, and who added what the user did not. */
const NAME_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';
const PEOPLE = [
  { id: 1, name: 'Anna' },
  { id: 2, name: 'Sasha' },
];
const names = (people: { id: number; name: string }[]) =>
  new Map(people.map((p) => [p.id, p.name]));
const THEIRS = FRIDGE.map((item, i) => ({
  ...item,
  addedBy: i % 2 ? ('me' as const) : 1,
}));
const shared = (p: Partial<FridgeData> = {}) =>
  fridge({
    items: THEIRS,
    person: 1,
    others: PEOPLE,
    names: names(PEOPLE),
    onChoose: fn(),
    onRetry: fn(),
    ...p,
  });
/** OCT-1372: the cooked dishes come first; whose they are, the choice above says. */
const sharedReady = (
  <ReadyBlock
    ready={READY_LEFT.map((r, i) => ({
      ...r,
      person: 1,
      whose: 'Anna',
      shared: true,
      by: i ? undefined : 'Anna',
    }))}
    title="Cooked"
    unnamed
    recipes={[PILAF]}
    today="2026-11-14"
    now={new Date('2026-11-14T10:00:00')}
    online
    onSave={async () => {}}
    onLog={async () => 'story'}
    onUndoLog={async () => {}}
  />
);
const SHARED: Story = {
  ...FRIDGE_TAB,
  args: { fridge: shared(), fridgeReady: sharedReady },
};
export const SharedFridge: Story = SHARED;
export const SharedFridgeDark: Story = { ...SHARED, globals: dark };
export const SharedFridgeRussian: Story = {
  ...SHARED,
  globals: { locale: 'ru' },
};
export const SharedFridgeDesktop: Story = { ...SHARED, globals: desktop };

/** The owner sees who else runs the fridge; the row leads to «People» (AC-C.4). */
const OWNER: Story = {
  ...FRIDGE_TAB,
  args: {
    fridge: fridge({
      items: THEIRS,
      together: [
        { id: 1, name: 'Anna' },
        { id: 2, name: 'Sasha' },
      ],
      names: names(PEOPLE),
      cooks: async () => [],
    }),
  },
};
export const SharedFridgeOwner: Story = OWNER;
export const SharedFridgeOwnerDark: Story = { ...OWNER, globals: dark };
export const SharedFridgeOwnerRussian: Story = {
  ...OWNER,
  globals: { locale: 'ru' },
};

const sharedState = (p: Partial<FridgeData>): Story => ({
  ...FRIDGE_TAB,
  args: { fridge: shared(p) },
});
export const SharedFridgeEmpty = sharedState({ items: [] });
/** «Move mine here»: only with something of the user's own to move (AC-C.10). */
const move = { items: 6, dishes: 1, onOpen: fn(), run: fn(async () => {}) };
export const SharedFridgeMove = sharedState({ move });
export const SharedFridgeMoveDark: Story = {
  ...SharedFridgeMove,
  globals: dark,
};
export const SharedFridgeMoveRussian: Story = {
  ...SharedFridgeMove,
  globals: { locale: 'ru' },
};
export const SharedFridgeMoveDesktop: Story = {
  ...SharedFridgeMove,
  globals: desktop,
};
export const SharedFridgeMoveOffline = sharedState({ move, online: false });
export const SharedFridgeMoveEmpty = sharedState({ move, items: [] });
export const SharedFridgeMoveEmptyRussian: Story = {
  ...SharedFridgeMoveEmpty,
  globals: { locale: 'ru' },
};
/** Opened to each other: the hint in «Mine» until «Got it» (E-1). */
const mutual = {
  person: undefined,
  mutual: true,
  together: [{ id: 1, name: 'Anna' }],
};
export const SharedFridgeMutual = sharedState(mutual);
export const SharedFridgeMutualDark: Story = {
  ...SharedFridgeMutual,
  globals: dark,
};
export const SharedFridgeMutualRussian: Story = {
  ...SharedFridgeMutual,
  globals: { locale: 'ru' },
};
/** Someone's fridge closed to the user: the message in «Mine» until «Got it» (OCT-1362). */
const ended = {
  person: undefined,
  others: [],
  items: FRIDGE,
  ended: { items: 4, dishes: 1 },
};
export const SharedFridgeEnded = sharedState(ended);
export const SharedFridgeEndedDark: Story = {
  ...SharedFridgeEnded,
  globals: dark,
};
export const SharedFridgeEndedRussian: Story = {
  ...SharedFridgeEnded,
  globals: { locale: 'ru' },
};
/** Only items were copied: nothing to look for on the Recipes tab. */
export const SharedFridgeEndedItems = sharedState({
  ...ended,
  ended: { items: 4, dishes: 0 },
});
export const SharedFridgeEndedItemsRussian: Story = {
  ...SharedFridgeEndedItems,
  globals: { locale: 'ru' },
};
export const SharedFridgeEndedNothing = sharedState({
  ...ended,
  items: [],
  ended: { items: 0, dishes: 0 },
});
export const SharedFridgeEndedLargeText: Story = {
  ...sharedState({ ...ended, ended: { items: 1000, dishes: 24 } }),
  decorators: [largerText],
  globals: { viewport: { value: 'phone320' } },
};
export const SharedFridgeLoading = sharedState({ items: undefined });
export const SharedFridgeLoadingDark: Story = {
  ...SharedFridgeLoading,
  globals: dark,
};
export const SharedFridgeError = sharedState({
  items: undefined,
  failed: true,
});
export const SharedFridgeErrorDark: Story = {
  ...SharedFridgeError,
  globals: dark,
};
export const SharedFridgeErrorRussian: Story = {
  ...SharedFridgeError,
  globals: { locale: 'ru' },
};
/** Never loaded and no network: the reason, «Try again» greyed. */
export const SharedFridgeErrorOffline = sharedState({
  items: undefined,
  online: false,
});
export const SharedFridgeOffline = sharedState({
  online: false,
  syncedAt: new Date(new Date().setHours(14, 20)).getTime(),
});

/** An 80-character and a 40-letter name of people and items at 320 px: names are cut, numbers stay. */
const LONG_PEOPLE = [
  { id: 1, name: NAME_80 },
  { id: 2, name: WORD_40 },
  { id: 3, name: 'Mom' },
];
const LONG_ITEMS = [
  'Slow-cooked vegetable stew with aubergine, courgette, sweet pepper and basil, 80',
  WORD_40,
  'Milk',
].map((name, i) => ({
  ...FRIDGE[0]!,
  id: i + 1,
  name,
  qty: 9999,
  addedBy: i + 1,
}));
const LONG: Story = {
  args: {
    fridge: shared({
      items: LONG_ITEMS,
      others: LONG_PEOPLE,
      names: names(LONG_PEOPLE),
    }),
  },
  globals: { viewport: { value: 'phone320' } },
  play: async (context) => {
    await FRIDGE_TAB.play!(context);
    const root = context.canvasElement;
    await within(root).findByRole('radio', { name: NAME_80 });
    await expect(
      pastWindow(root, '.choice-chips__chip, .fridge-row *, .list-row *'),
    ).toEqual([]);
  },
};
export const SharedFridgeLong320: Story = LONG;
export const SharedFridgeLong320LargeText: Story = {
  ...LONG,
  decorators: [largerText],
};
export const SharedFridgeLong320LargeTextDark: Story = {
  ...SharedFridgeLong320LargeText,
  globals: { ...LONG.globals, ...dark },
};
const LONG_OWNER: Story = {
  ...LONG,
  args: {
    fridge: fridge({
      items: LONG_ITEMS,
      together: LONG_PEOPLE,
      names: names(LONG_PEOPLE),
    }),
  },
  play: async (context) => {
    await FRIDGE_TAB.play!(context);
    await within(context.canvasElement).findByText(
      /You run it together|Ведёте вместе/,
    );
    await expect(
      pastWindow(context.canvasElement, '.fridge-row *, .list-row *'),
    ).toEqual([]);
  },
};
export const SharedFridgeOwnerLong320: Story = LONG_OWNER;

const NAME_57 = 'Maximiliana Konstantinopolskaya-Rozhdestvenskaya-Orlovska';
/** OCT-1398: «Can cook» from another person's fridge — both titles say whose; a long name and a 40-letter word wrap. */
const CAN_COOK_THEIRS: Story = {
  ...CAN_COOK,
  args: { fridge: shared({ items: FRIDGE_COOK }) },
};
export const CanCookTheirs: Story = CAN_COOK_THEIRS;
export const CanCookTheirsDark: Story = { ...CAN_COOK_THEIRS, globals: dark };
export const CanCookTheirsRussian: Story = {
  ...CAN_COOK_THEIRS,
  globals: { locale: 'ru' },
};
export const CanCookTheirsLong320: Story = {
  args: {
    recipes: [
      ...RECIPES,
      {
        ...PILAF,
        id: 50,
        name: 'Pilaf with a secret',
        ingredients: [
          ...PILAF.ingredients,
          { ...PILAF.ingredients[0]!, name: WORD_40 },
        ],
      },
    ],
    fridge: shared({
      items: FRIDGE_COOK,
      others: [{ id: 1, name: NAME_57 }],
    }),
  },
  globals: { viewport: { value: 'phone320' } },
  play: async (context) => {
    await CAN_COOK.play!(context);
    const root = context.canvasElement;
    await within(root).findByText(new RegExp(WORD_40));
    await expect(root.querySelectorAll('.kitchen__cook-title')).toHaveLength(2);
    await expect([
      ...pastWindow(root, '.kitchen__cook-title'),
      ...pastBox(root, '.list__title'),
      ...pastBox(root, '.recipe-row__main'),
    ]).toEqual([]);
  },
};
export const CanCookTheirsLong320Dark: Story = {
  ...CanCookTheirsLong320,
  globals: { ...CanCookTheirsLong320.globals, ...dark },
};
export const CanCookTheirsLong320Russian: Story = {
  ...CanCookTheirsLong320,
  globals: { ...CanCookTheirsLong320.globals, locale: 'ru' },
};

/** OCT-1233 A2: other people's recipes after the own ones, with the author; one filter for all. */
export const Others: Story = { args: { others: OTHERS } };
export const OthersDark: Story = { ...Others, globals: dark };
export const OthersRussian: Story = { ...Others, globals: { locale: 'ru' } };
export const OthersDesktop: Story = { ...Others, globals: desktop };
/** One person's; the arrow keys move along the filter. */
export const OthersByPerson: Story = {
  ...Others,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    (await canvas.findByRole('radio', { name: /^(Mine|Мои)/ })).focus();
    await userEvent.click(canvas.getByRole('radio', { name: /^(Mine|Мои)/ }));
    await userEvent.keyboard('{ArrowRight}');
    const anna = canvas.getByRole('radio', { name: /^Anna/ });
    await expect(anna).toHaveFocus();
    await expect(anna).toBeChecked();
    await expect(
      canvasElement.querySelectorAll('.recipe-row__name'),
    ).toHaveLength(2);
  },
};
export const OthersByPersonDark: Story = { ...OthersByPerson, globals: dark };
/** 80 characters, a 40-letter word and a long author at 320 px with text at 175 %. */
export const OthersLong320LargeText: Story = {
  args: { others: LONG_OTHERS },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('radio', { name: /^Maximiliana/ });
    await expect(
      pastWindow(
        canvasElement,
        '.recipe-row__main, .recipe-row__author, .choice-chips *',
      ),
    ).toEqual([]);
  },
};
export const OthersLong320LargeTextRussian: Story = {
  ...OthersLong320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};

/** The recipes were opened before they could be checked: asked once, until answered (OCT-1305). */
const ASK: Story = {
  args: {
    checks: {
      people: [
        { id: 1, name: 'Sasha' },
        { id: 2, name: 'Mom' },
      ],
      onAnswer: fn(async () => true),
    },
  },
};
const LEARN = /^(Learn more|Подробнее)$/;
const openAsk: Story['play'] = async ({ canvas, canvasElement }) => {
  fireEvent.click(await canvas.findByRole('button', { name: LEARN }));
  const root = canvasElement.ownerDocument.body;
  await within(root).findByRole('dialog');
  await expect(pastWindow(root, 'dialog[open] *')).toEqual([]);
};
export const ChecksAsk: Story = ASK;
export const ChecksAskDark: Story = { ...ASK, globals: dark };
export const ChecksAskRussian: Story = { ...ASK, globals: { locale: 'ru' } };
export const ChecksAskDesktop: Story = { ...ASK, globals: desktop };
export const ChecksAskLargeTextRussian: Story = {
  ...ASK,
  decorators: [largerText],
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('button', { name: LEARN });
    await expect(pastWindow(canvasElement, '.banner *')).toEqual([]);
    await expect(pastBox(canvasElement, '.banner')).toEqual([]);
  },
};
export const ChecksAllow: Story = { ...ASK, play: openAsk };
export const ChecksAllowRussianDark: Story = {
  ...ChecksAllow,
  globals: { locale: 'ru', ...dark },
};
/** An 80-character name and a 40-character word at 320 px and 175 %. */
export const ChecksAllowLongNames: Story = {
  ...ChecksAllow,
  args: {
    checks: {
      ...ASK.args!.checks!,
      people: [
        {
          id: 1,
          name: 'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside',
        },
        { id: 2, name: 'Superlongnamewithoutanyspacesatallforty0' },
      ],
    },
  },
  decorators: [largerText],
  globals: { viewport: { value: 'phone320' } },
};
export const ChecksAllowFailed: Story = {
  args: {
    checks: {
      ...ASK.args!.checks!,
      onAnswer: fn(() => Promise.reject(new Error('no'))),
    },
  },
  play: async (context) => {
    await openAsk(context);
    const page = within(context.canvasElement.ownerDocument.body);
    fireEvent.click(
      await page.findByRole('button', {
        name: /^(Allow checks|Разрешить проверку)$/,
      }),
    );
    await page.findByRole('alert');
  },
};
