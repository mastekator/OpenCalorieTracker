import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, within } from 'storybook/test';
import { FinishSheet } from './FinishSheet';
import { PILAF, PILAF_READY, SHAKE } from './fixtures';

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
