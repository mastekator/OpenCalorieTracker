import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, waitFor, within } from 'storybook/test';
import { FinishSheet } from './FinishSheet';
import { FRIDGE_PILAF, PILAF, PILAF_READY, SHAKE } from './fixtures';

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
    fridge: FRIDGE_PILAF,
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
