import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, within } from 'storybook/test';
import { largeText, swipeOpen } from '../../../.storybook/largeText';
import { ApiError } from '../../api/client';
import { OTHER_PILAF, PILAF, READY_LEFT } from '../kitchen/fixtures';
import { LargeText } from '../kitchen/LargeText';
import { ReadyBlock } from './ReadyBlock';

const meta = {
  title: 'Features/Diary/ReadyBlock',
  component: ReadyBlock,
  args: {
    ready: READY_LEFT,
    title: 'Cooked',
    recipes: [PILAF],
    today: '2026-11-14',
    now: new Date('2026-11-14T10:00:00'),
    online: true,
    onSave: async () => {},
    onLog: async () => 'story',
    onUndoLog: async () => {},
  },
} satisfies Meta<typeof ReadyBlock>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 2.2: «⋯» on every row; older than 3 days — «Standing for 4 days — check it». */
export const Rows: Story = {};
export const RowsDark: Story = { globals: dark };
export const RowsDesktop: Story = { globals: desktop };
export const RowsDesktopDark: Story = { globals: { ...desktop, ...dark } };

const menu =
  (name: RegExp): Story['play'] =>
  async ({ canvasElement }) => {
    fireEvent.click(await within(canvasElement).findByRole('button', { name }));
  };

/** 4.1: the row's actions; with a recipe — «Open recipe». */
const ACTIONS: Story = { play: menu(/(Actions|Действия): Homemade pilaf/) };
export const Actions: Story = ACTIONS;
export const ActionsDark: Story = { ...ACTIONS, globals: dark };
export const ActionsDesktop: Story = { ...ACTIONS, globals: desktop };

/** 4.1: recipe deleted — no «Open recipe». */
export const ActionsNoRecipe: Story = {
  play: menu(/(Actions|Действия): Borscht/),
};

/** Offline: «Change» and «Throw out» are disabled with the reason; logging works. */
const OFFLINE: Story = { ...ACTIONS, args: { online: false } };
export const ActionsOffline: Story = OFFLINE;
export const ActionsOfflineDark: Story = { ...OFFLINE, globals: dark };

/** 4.2: «How much is left»: grams, servings under them; not logged to the diary. */
const CHANGE: Story = {
  play: async (ctx) => {
    await menu(/(Actions|Действия): Homemade pilaf/)!(ctx);
    fireEvent.click(
      await within(document.body).findByText(
        /^(Change leftovers|Изменить остаток)$/,
      ),
    );
  },
};
export const ChangeLeft: Story = CHANGE;
export const ChangeLeftDark: Story = { ...CHANGE, globals: dark };
export const ChangeLeftDesktop: Story = { ...CHANGE, globals: desktop };

/** OCT-1281: someone else changed the leftovers meanwhile — what is left now or the typed value. */
const CONFLICT: Story = {
  args: {
    onSave: async () => {
      const { dish } = READY_LEFT.find((r) => r.dish.recipeId === PILAF.id)!;
      throw new ApiError(409, 'fridge_conflict', {
        ...dish,
        poolG: dish.poolG / 2,
      });
    },
  },
  play: async (ctx) => {
    await CHANGE.play!(ctx);
    const body = within(document.body);
    fireEvent.click(
      await body.findByRole('button', { name: /^(Save|Сохранить)$/ }),
    );
    await body.findByText(/^(In the fridge now|Сейчас в холодильнике)/);
  },
};
export const ChangeLeftConflict: Story = CONFLICT;
export const ChangeLeftConflictDark: Story = { ...CONFLICT, globals: dark };
export const ChangeLeftConflictRussian: Story = {
  ...CONFLICT,
  globals: { locale: 'ru' },
};

/** OCT-1372: another person's fridge: its name in the title, who cooked, what is left is shared. */
const inFridge = (whose: string, names: [string, string]): Story => ({
  args: {
    ready: READY_LEFT.map((r, i) => ({
      ...r,
      dish: { ...r.dish, name: names[i]! },
      person: 1,
      whose,
      shared: true,
      by: i ? undefined : whose,
    })),
  },
});
const SHARED = inFridge('Anna', ['Borscht', 'Homemade pilaf']);
export const Shared: Story = SHARED;
export const SharedDark: Story = { ...SHARED, globals: dark };
export const SharedRussian: Story = { ...SHARED, globals: { locale: 'ru' } };
export const SharedDesktop: Story = { ...SHARED, globals: desktop };

/** The user's own fridge that others use: no name, the same warnings. */
export const SharedMine: Story = {
  args: {
    ready: SHARED.args!.ready!.map((r) => ({
      ...r,
      person: undefined,
      whose: undefined,
    })),
  },
};

/** «Changes for everyone», «Disappears for everyone»; no «Open recipe» for a recipe that isn't one's own. */
const SHARED_MENU: Story = {
  ...SHARED,
  play: async (ctx) => {
    await menu(/(Actions|Действия): Borscht/)!(ctx);
    const body = within(document.body);
    await body.findByText(/^(Changes for everyone|Изменится у всех)$/);
    await expect(body.queryByText(/^(Open recipe|Открыть рецепт)$/)).toBeNull();
  },
};
export const SharedActions: Story = SHARED_MENU;
export const SharedActionsDark: Story = { ...SHARED_MENU, globals: dark };
export const SharedActionsRussian: Story = {
  ...SHARED_MENU,
  globals: { locale: 'ru' },
};

/** Cooked by another person's recipe that is open to the user: «Open recipe» leads to it (AC-C.31). */
export const SharedActionsTheirRecipe: Story = {
  args: {
    ready: SHARED.args!.ready!.map((r) => ({
      ...r,
      dish: { ...r.dish, recipeId: OTHER_PILAF.id },
    })),
    others: [OTHER_PILAF],
  },
  play: async (ctx) => {
    await menu(/(Actions|Действия): Borscht/)!(ctx);
    await within(document.body).findByText(/^(Open recipe|Открыть рецепт)$/);
  },
};

/** Offline a serving is logged, the shared leftovers come later (AC-C.35). */
const SERVING_OFFLINE: Story = {
  args: { ...SHARED.args, online: false },
  play: async ({ canvasElement }) => {
    fireEvent.click(
      await within(canvasElement).findByRole('button', { name: /^Borscht, / }),
    );
    await within(document.body).findByText(
      /^(You’re offline\. The serving|Нет сети\. Порция)/,
    );
  },
};
export const SharedServingOffline: Story = SERVING_OFFLINE;
export const SharedServingOfflineDark: Story = {
  ...SERVING_OFFLINE,
  globals: dark,
};
export const SharedServingOfflineRussian: Story = {
  ...SERVING_OFFLINE,
  globals: { locale: 'ru' },
};

/** 80 characters, a word of 40, a long name, 320 px. */
const LONG: Story = {
  ...inFridge('Alexandrina-Konstantina Wolfeschlegelsteinhausenberger', [
    'Slow-cooked vegetable stew with aubergine, courgette, sweet pepper and basil, 80',
    'Superlongnamewithoutanyspacesatallforty0',
  ]),
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone320' } },
};
export const SharedLong320: Story = LONG;
export const SharedLong320LargeText: Story = {
  ...LONG,
  render: (args) => (
    <LargeText size="175%">
      <ReadyBlock {...args} />
    </LargeText>
  ),
};

/** OCT-1399: a swipe uncovers «Throw out»: 96 px, wider only when large text needs it. */
const swipe = (check: (width: number) => Promise<void>): Story => ({
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText('Borscht');
    const row = canvasElement.querySelector<HTMLElement>('.ready-row')!;
    await check(await swipeOpen(row, '.ready-row__discard'));
  },
});
const SWIPE = swipe((width) => expect(width).toBe(96));
const SWIPE_LARGE: Story = {
  ...swipe((width) => expect(width).toBeGreaterThanOrEqual(96)),
  decorators: [largeText],
};
const ru320 = { ...SWIPE.globals, locale: 'ru' };
export const SwipeOpen: Story = SWIPE;
export const SwipeOpenRussian: Story = { ...SWIPE, globals: ru320 };
export const SwipeOpenLargeText: Story = SWIPE_LARGE;
export const SwipeOpenLargeTextRussian: Story = {
  ...SWIPE_LARGE,
  globals: ru320,
};
export const SwipeOpenLargeTextRussianDark: Story = {
  ...SWIPE_LARGE,
  globals: { ...ru320, ...dark },
};
