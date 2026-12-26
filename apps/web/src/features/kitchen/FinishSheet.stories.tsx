import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { LargeText, undoUnderText } from './LargeText';
import { ApiError } from '../../api/client';
import { FinishSheet } from './FinishSheet';
import type { FridgeItem } from '@oct/shared';
import {
  OTHER_PILAF,
  FRIDGE_PILAF,
  PILAF,
  PILAF_READY,
  SHAKE,
} from './fixtures';

const meta = {
  title: 'Screens/Kitchen/FinishSheet',
  component: FinishSheet,
  args: {
    open: true,
    recipe: PILAF,
    online: true,
    onClose: fn(),
    onExit: fn(),
    onSave: fn(async () => {}),
    onLog: fn(),
    onKeep: fn(async () => PILAF_READY),
    onDiscard: fn(async () => {}),
  },
} satisfies Meta<typeof FinishSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };

/** OCT-629 1.1: «Done!» in cooking mode, «Keep leftovers» on: Log a serving / Save and close. */
export const Keep: Story = {};
export const KeepDark: Story = { globals: dark };
export const KeepRussian: Story = { globals: { locale: 'ru' } };
/** Switched off: the buttons as before (Log a serving / Just close). */
export const KeepOff: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    // By role alone: with RU picked in the toolbar the English name never matches.
    await userEvent.click(await body.findByRole('switch'));
  },
};
export const KeepOffDark: Story = { ...KeepOff, globals: dark };
export const KeepOffRussian: Story = {
  ...KeepOff,
  globals: { locale: 'ru' },
};
/** On with no cooked weight yet: the line says what happens, without a number. */
export const KeepNoWeight: Story = {
  args: { recipe: { ...PILAF, cookedG: null } },
};
export const KeepNoWeightDark: Story = { ...KeepNoWeight, globals: dark };
/** 1.2: «Cooked» on the recipe card, with leftovers from yesterday. */
export const Cooked: Story = {
  args: { cooked: true, ready: [{ dish: PILAF_READY, leftG: 420 }] },
};
export const CookedDark: Story = { ...Cooked, globals: dark };
/** A drink recipe: «Final volume», kcal per 100 ml and the leftovers in ml. */
const drinkCooked = {
  args: {
    cooked: true,
    recipe: { ...SHAKE, isDrink: true },
    ready: [{ dish: { ...PILAF_READY, recipeId: SHAKE.id }, leftG: 700 }],
  },
};
export const DrinkCooked: Story = drinkCooked;
export const DrinkCookedDark: Story = { ...drinkCooked, globals: dark };
export const DrinkCookedRussian: Story = {
  ...drinkCooked,
  globals: { locale: 'ru' },
};
/** 1.3: offline the switch is off and disabled, the reason under it; a serving still logs. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };

/** OCT-791 H: a fridge at home: the «Fridge» group with «Use up ingredients». */
const fridge = {
  args: {
    fridge: { list: [{ items: FRIDGE_PILAF }] },
    onCook: fn(async () => ({
      id: 1,
      recipeId: PILAF.id,
      name: PILAF.name,
      times: 1,
      cookedAt: '2026-12-07T08:00:00.000Z',
      undoneAt: null,
      writeoffs: 3,
      by: 'me' as const,
      products: [],
    })),
    onUndoCook: fn(async () => {}),
  },
};
export const Fridge: Story = fridge;
export const FridgeDark: Story = { ...fridge, globals: dark };
export const FridgeRussian: Story = { ...fridge, globals: { locale: 'ru' } };
/** L: offline the row is disabled with the reason. */
export const FridgeOffline: Story = {
  args: { ...fridge.args, online: false },
};
export const FridgeOfflineDark: Story = { ...FridgeOffline, globals: dark };

/** OCT-992: only water, salt and spices to use up: no «Fridge» group; 80-char name with a 40-char word. */
const onlyStaples = {
  args: {
    ...fridge.args,
    recipe: {
      ...PILAF,
      name: 'Supercalifragilisticexpialidociousnessly hot drink of boiled tap water, sea salt',
      ingredients: [
        { ...PILAF.ingredients[0]!, name: 'Tap water', grams: 500, kcal: 0 },
        { ...PILAF.ingredients[0]!, name: 'Salt, table', grams: 3, kcal: 0 },
        {
          ...PILAF.ingredients[0]!,
          name: 'Pepper, black',
          grams: 1,
          kcal: 3,
        },
      ],
    },
  },
};
export const OnlyStaples: Story = onlyStaples;
export const OnlyStaplesDark: Story = { ...onlyStaples, globals: dark };
export const OnlyStaplesRussian: Story = {
  ...onlyStaples,
  globals: { locale: 'ru' },
};
export const OnlyStaplesPhone320: Story = {
  ...onlyStaples,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await waitFor(() => {
      if (root.scrollWidth > root.clientWidth)
        throw new Error(`horizontal scroll: ${root.scrollWidth}px`);
    });
  },
};

const openWriteOff = async (canvasElement: HTMLElement) =>
  within(canvasElement.ownerDocument.body).findByRole('button', {
    name: /Use up ingredients|Списать продукты/,
  });
/** I: the second step: ok, «you had less» (carrots), pieces (onion) and «skip» rows. */
export const WriteOff: Story = {
  ...fridge,
  play: async ({ canvasElement, userEvent }) => {
    await userEvent.click(await openWriteOff(canvasElement));
  },
};
export const WriteOffDark: Story = { ...WriteOff, globals: dark };
export const WriteOffRussian: Story = {
  ...WriteOff,
  globals: { locale: 'ru' },
};
/** Typed amounts (OCT-875): rice 350 g and carrots 250 g are ok, 8 onions of 6 warn. */
const typeAmounts =
  (values: string[]): Story['play'] =>
  async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await openWriteOff(canvasElement));
    // Rice, carrots, onion; by role, the labels follow the toolbar locale.
    const fields = await body.findAllByRole('textbox');
    for (const [i, v] of values.entries()) {
      await userEvent.clear(fields[i]!);
      if (v) await userEvent.type(fields[i]!, v);
    }
    await userEvent.tab();
  };
export const WriteOffEdited: Story = {
  ...fridge,
  play: typeAmounts(['350', '250', '8']),
};
export const WriteOffEditedDark: Story = { ...WriteOffEdited, globals: dark };
export const WriteOffEditedRussian: Story = {
  ...WriteOffEdited,
  globals: { locale: 'ru' },
};
/** An empty amount: the error under the row, «Use up» disabled. */
export const WriteOffEmpty: Story = { ...fridge, play: typeAmounts(['']) };
export const WriteOffEmptyDark: Story = { ...WriteOffEmpty, globals: dark };
/** J: a tap on «Pork shoulder»: similar items, all items, «Don't use up». */
export const Match: Story = {
  ...fridge,
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await openWriteOff(canvasElement));
    await userEvent.click(
      await body.findByRole('button', { name: /^Pork shoulder/ }),
    );
  },
};
export const MatchDark: Story = { ...Match, globals: dark };
/** K: used up: «Used up N items · Undo» and the 6 s toast. */
export const UsedUp: Story = {
  ...fridge,
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await openWriteOff(canvasElement));
    await userEvent.click(
      await body.findByRole('button', { name: /^(Use up|Списать) \d/ }),
    );
  },
};
export const UsedUpDark: Story = { ...UsedUp, globals: dark };
/** OCT-1281: one item was gone by then — the rest is used up, the row says so. */
export const UsedUpPart: Story = {
  ...UsedUp,
  args: {
    ...fridge.args,
    onCook: fn(async () => ({
      id: 1,
      recipeId: PILAF.id,
      name: PILAF.name,
      times: 1,
      cookedAt: '2026-12-07T08:00:00.000Z',
      undoneAt: null,
      writeoffs: 1,
      by: 'me' as const,
      products: [],
      items: [
        { fridgeItemId: 1, status: 'done' as const, qty: 400 },
        { fridgeItemId: 2, status: 'gone' as const, qty: 0 },
      ],
    })),
  },
};
export const UsedUpPartDark: Story = { ...UsedUpPart, globals: dark };
export const UsedUpPartRussian: Story = {
  ...UsedUpPart,
  globals: { locale: 'ru' },
};

/** OCT-1369: another person's fridge is chosen; its row leads to the choice. */
const shared = {
  args: {
    ...fridge.args,
    fridge: {
      list: [
        { items: FRIDGE_PILAF.slice(0, 2) },
        { person: 1, name: 'Anna', items: FRIDGE_PILAF },
      ],
      person: 1,
      names: new Map([[1, 'Anna']]),
      onChoose: fn(),
    },
  },
};
const ru = { locale: 'ru' };
const phone320 = { viewport: { value: 'phone320' } };
export const SharedWriteOff: Story = { ...shared, play: WriteOff.play };
export const SharedWriteOffDark: Story = { ...SharedWriteOff, globals: dark };
export const SharedWriteOffRussian: Story = { ...SharedWriteOff, globals: ru };

const openChoice: Story['play'] = async ({ canvasElement, userEvent }) => {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await openWriteOff(canvasElement));
  await userEvent.click(
    await body.findByRole('button', { name: /^(Fridge|Холодильник)/ }),
  );
  await body.findAllByRole('radio');
};
export const WhichFridge: Story = { ...shared, play: openChoice };
export const WhichFridgeDark: Story = { ...WhichFridge, globals: dark };
export const WhichFridgeRussian: Story = { ...WhichFridge, globals: ru };

/** The recipe was used up from this fridge an hour ago (AC-C.18). */
const alreadyArgs = {
  ...shared.args,
  fridge: {
    ...shared.args.fridge,
    cooks: fn(async () => [
      {
        ...(await fridge.args.onCook()),
        cookedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        by: 1,
      },
    ]),
  },
};
export const AlreadyUsed: Story = { args: alreadyArgs, play: WriteOff.play };
export const AlreadyUsedDark: Story = { ...AlreadyUsed, globals: dark };
export const AlreadyUsedRussian: Story = { ...AlreadyUsed, globals: ru };

/** The fridge changed meanwhile: less rice, no carrots, the onion in grams (AC-C.16, C.19, E-9). */
const changedItems = (items: FridgeItem[]) => [
  { ...items[0]!, qty: 200 },
  { ...items[2]!, unit: 'g' as const, qty: 500 },
];
const pressUseUp: Story['play'] = async ({ canvasElement, userEvent }) => {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await openWriteOff(canvasElement));
  await userEvent.click(
    await body.findByRole('button', { name: /^(Use up|Списать) \d/ }),
  );
};
export const Changed: Story = {
  args: {
    ...shared.args,
    fridge: {
      ...shared.args.fridge,
      refresh: fn(async () => changedItems(FRIDGE_PILAF)),
    },
  },
  play: async (context) => {
    await pressUseUp(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await body.findByText(/The fridge has changed|Холодильник изменился/);
  },
};
export const ChangedDark: Story = { ...Changed, globals: dark };
export const ChangedRussian: Story = { ...Changed, globals: ru };

/** Changed between the reading and the request: what came out, item by item. */
export const PartResult: Story = {
  args: {
    ...shared.args,
    onCook: fn(async () => ({
      ...(await fridge.args.onCook()),
      items: [
        { fridgeItemId: 1, status: 'done' as const, qty: 150 },
        { fridgeItemId: 2, status: 'gone' as const, qty: 0 },
        { fridgeItemId: 3, status: 'unit_changed' as const, qty: 0 },
      ],
    })),
  },
  play: pressUseUp,
};
export const PartResultDark: Story = { ...PartResult, globals: dark };
export const PartResultRussian: Story = { ...PartResult, globals: ru };

/** Closed while cooking: the message, the list stays. */
export const Closed: Story = {
  args: {
    ...shared.args,
    onCook: fn(async () => Promise.reject(new ApiError(404, 'not_found'))),
  },
  play: pressUseUp,
};
export const ClosedDark: Story = { ...Closed, globals: dark };

/** Another person's fridge is not on the device yet; the first load failed. */
export const NotLoaded: Story = {
  args: {
    ...shared.args,
    fridge: {
      ...shared.args.fridge,
      list: [{ items: [] }, { person: 1, name: 'Anna', failed: true }],
    },
  },
  play: WriteOff.play,
};
export const NotLoadedDark: Story = { ...NotLoaded, globals: dark };

/** 320 px: names of 80 characters and words of 40, everywhere at once. */
const WORD40 = 'Unterwasserkameragehaeuseversicherungsab';
const LONG80 = `${WORD40} ${'x'.repeat(39)}`;
const longItems = FRIDGE_PILAF.map((i) => ({ ...i, name: `${LONG80}${i.id}` }));
const longRecipe = {
  ...PILAF,
  name: LONG80,
  ingredients: PILAF.ingredients.map((i, k) => ({
    ...i,
    name: longItems[k]?.name ?? i.name,
  })),
};
const longArgs = {
  ...alreadyArgs,
  recipe: longRecipe,
  fridge: {
    ...alreadyArgs.fridge,
    list: [{ items: [] }, { person: 1, name: LONG80, items: longItems }],
    names: new Map([[1, LONG80]]),
    refresh: fn(async () => changedItems(longItems)),
  },
};
const noSideScroll = (canvasElement: HTMLElement) =>
  waitFor(async () => {
    const { documentElement, body } = canvasElement.ownerDocument;
    const sheet = body.querySelector('dialog[open]')!;
    const box = sheet.getBoundingClientRect();
    await expect(documentElement.scrollWidth).toBeLessThanOrEqual(
      documentElement.clientWidth,
    );
    const texts = sheet.querySelectorAll(
      '.sheet__body span, .sheet__body p, .sheet__body input',
    );
    for (const el of texts)
      if (!el.classList.contains('sr-only'))
        await expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(
          box.right,
        );
  });
export const LongPhone320: Story = {
  args: longArgs,
  globals: { ...phone320, ...ru },
  play: async (context) => {
    await pressUseUp(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await body.findByText(/Холодильник изменился|The fridge has changed/);
    await noSideScroll(context.canvasElement);
  },
};
export const LongChoicePhone320: Story = {
  args: longArgs,
  globals: { ...phone320, ...ru },
  play: async (context) => {
    await openChoice(context);
    await noSideScroll(context.canvasElement);
  },
};
export const LongResultPhone320: Story = {
  args: {
    ...longArgs,
    fridge: { ...longArgs.fridge, refresh: undefined },
    onCook: PartResult.args!.onCook,
  },
  globals: { ...phone320, ...ru },
  play: async (context) => {
    await pressUseUp(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await body.findByText(/продукт убрали|it was removed/);
    await noSideScroll(context.canvasElement);
  },
};

/** 320 px with large text: «Undo» goes under the result, which takes the whole width. */
const largeResult = (size: '150%' | '175%', globals: object = {}): Story => ({
  args: PartResult.args,
  globals: { ...phone320, ...globals },
  decorators: [(S) => <LargeText size={size}>{S()}</LargeText>],
  play: async (context) => {
    await pressUseUp(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await body.findByText(/продукт убрали|it was removed/);
    await waitFor(() =>
      undoUnderText(
        context.canvasElement.ownerDocument.querySelector<HTMLElement>(
          'dialog[open] .list-row__under',
        )!,
      ),
    );
    await noSideScroll(context.canvasElement);
  },
});
export const ResultLargeText150 = largeResult('150%');
export const ResultLargeText150Russian = largeResult('150%', ru);
export const ResultLargeText175 = largeResult('175%');
export const ResultLargeText175Russian = largeResult('175%', {
  ...ru,
  ...dark,
});

/** The onion's amount in the new unit was not entered: the rest is used up, the result names it. */
export const NoAmountResult: Story = {
  ...Changed,
  play: async (context) => {
    await Changed.play!(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await context.userEvent.click(
      await body.findByRole('button', { name: /^(Use up|Списать) 1 / }),
    );
    await body.findByText(/no amount entered|количество не указано/);
  },
};
export const NoAmountResultDark: Story = { ...NoAmountResult, globals: dark };
export const NoAmountResultRussian: Story = { ...NoAmountResult, globals: ru };

/** OCT-1372: «Fridge» on the first step, for the products and the leftovers; who will see the dish. */
const sharedKeep = (whose: string, args: Story['args'] = {}): Story => ({
  args: {
    ...fridge.args,
    cooked: true,
    fridge: {
      list: [
        { items: FRIDGE_PILAF },
        { person: 1, name: whose, items: FRIDGE_PILAF, shared: true },
      ],
      person: 1,
    },
    ...args,
  },
});
const KEEP_SHARED = sharedKeep('Anna');
export const KeepShared: Story = KEEP_SHARED;
export const KeepSharedDark: Story = { ...KEEP_SHARED, globals: dark };
export const KeepSharedRussian: Story = {
  ...KEEP_SHARED,
  globals: { locale: 'ru' },
};
/** A hidden recipe: off until the user decides, with the reason (AC-C.31). */
const KEEP_HIDDEN = sharedKeep('Anna', { recipe: { ...PILAF, hidden: true } });
export const KeepSharedHidden: Story = KEEP_HIDDEN;
export const KeepSharedHiddenDark: Story = { ...KEEP_HIDDEN, globals: dark };
export const KeepSharedHiddenRussian: Story = {
  ...KEEP_HIDDEN,
  globals: { locale: 'ru' },
};
export const KeepSharedLong320: Story = {
  ...sharedKeep('Alexandrina-Konstantina Wolfeschlegelsteinhausenberger', {
    recipe: { ...PILAF, hidden: true },
  }),
  globals: { viewport: { value: 'phone320' } },
  render: (args) => (
    <LargeText size="175%">
      <FinishSheet {...args} />
    </LargeText>
  ),
};

/** OCT-1360: by another person's recipe — the weight counts for this cooking only. */
const theirs: Story = {
  args: { cooked: true, recipe: OTHER_PILAF, onSave: undefined },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const weight = await body.findByRole('textbox', {
      name: /^(Cooked weight|Вес готового)$/,
    });
    await userEvent.clear(weight);
    await userEvent.type(weight, '1000');
    await body.findByText(/^(For this cooking only|Только для этой готовки)/);
  },
};
export const Theirs: Story = theirs;
export const TheirsDark: Story = { ...theirs, globals: dark };
export const TheirsRussian: Story = { ...theirs, globals: { locale: 'ru' } };
/** AC-B.10: the recipe is gone meanwhile — only the serving is left, what was typed stays. */
export const TheirsGone: Story = { args: { ...theirs.args, gone: true } };
export const TheirsGoneDark: Story = { ...TheirsGone, globals: dark };
export const TheirsGoneRussian: Story = {
  ...TheirsGone,
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
