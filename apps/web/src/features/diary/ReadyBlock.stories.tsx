import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { ApiError } from '../../api/client';
import { PILAF, READY_LEFT } from '../kitchen/fixtures';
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
