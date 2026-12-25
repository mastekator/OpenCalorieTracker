import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ApiError } from '../../api/client';
import { FridgeItemSheet } from './FridgeItemSheet';
import { FRIDGE } from './fixtures';

const meta = {
  title: 'Screens/Kitchen/FridgeItemSheet',
  component: FridgeItemSheet,
  args: {
    online: true,
    draft: { name: 'Kefir 1%', source: 'manual' },
    onSave: fn(async () => {}),
    onDelete: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof FridgeItemSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** OCT-791 F: a new item entered by hand — how much is at home, per 100 g folded. */
export const New: Story = {};
export const NewDark: Story = { globals: dark };
export const NewRussian: Story = { globals: { locale: 'ru' } };
export const NewDesktop: Story = { globals: desktop };
/** From history: per 100 g worked out from the dish. */
export const FromHistory: Story = {
  args: {
    draft: {
      name: 'Rice',
      source: 'history',
      per100: { kcal: 130, proteinG: 2.5, fatG: 0.5, carbsG: 28.5 },
    },
  },
};
const fromDb = {
  draft: {
    name: 'Oat flakes',
    source: 'food',
    foodId: 'usda:173904',
    unit: 'g',
    per100: { kcal: 379, proteinG: 13.2, fatG: 6.5, carbsG: 67.7 },
  },
} as const;
const scanned = {
  draft: {
    name: 'Greek yogurt 2%',
    source: 'barcode',
    barcode: '4607001234567',
    unit: 'g',
    per100: { kcal: 73, proteinG: 8, fatG: 2, carbsG: 4.5 },
  },
} as const;
/** OCT-837: picked from the food database — the source row «Food database · … kcal/100 g». */
export const FromDatabase: Story = { args: fromDb };
export const FromDatabaseDark: Story = { args: fromDb, globals: dark };
/** OCT-837: found by its barcode — «Barcode · … kcal/100 g». */
export const FromBarcode: Story = { args: scanned };
export const FromBarcodeDark: Story = { args: scanned, globals: dark };
/** Editing: the source row and «Delete item». */
export const Edit: Story = { args: { item: FRIDGE[0] } };
export const EditDark: Story = { args: { item: FRIDGE[0] }, globals: dark };
/** OCT-791 F2: pieces — «Weight of one piece, g — optional». */
export const Pieces: Story = { args: { item: FRIDGE[1] } };
export const PiecesDark: Story = { args: { item: FRIDGE[1] }, globals: dark };
/** Offline: Save greyed, the reason on top. */
export const Offline: Story = { args: { item: FRIDGE[0], online: false } };
export const OfflineDark: Story = {
  args: { item: FRIDGE[0], online: false },
  globals: dark,
};

/** OCT-889: the server keeps at most 1000 live items; a new one past it shows why. */
const limit: Story = {
  args: {
    item: FRIDGE[0],
    onSave: fn(async () => {
      throw new ApiError(409, 'limit_reached');
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: /^(Save|Сохранить)$/ }),
    );
    await canvas.findByText(/1000/);
  },
};
export const Limit: Story = limit;
export const LimitDark: Story = { ...limit, globals: dark };

/** OCT-1281: changed elsewhere while the sheet was open — the new value or the typed one. */
const conflict: Story = {
  args: {
    item: FRIDGE[0],
    onSave: fn(async () => {
      throw new ApiError(409, 'fridge_conflict', {
        ...FRIDGE[0]!,
        qty: 300,
        fridgeRev: 2,
      });
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const field = await canvas.findByLabelText(/^(How much you|Сколько дома)/);
    await userEvent.clear(field);
    await userEvent.type(field, '450');
    await userEvent.click(
      await canvas.findByRole('button', { name: /^(Save|Сохранить)$/ }),
    );
    await canvas.findByText(/300/);
  },
};
export const Conflict: Story = conflict;
export const ConflictDark: Story = { ...conflict, globals: dark };
export const ConflictRussian: Story = {
  ...conflict,
  globals: { locale: 'ru' },
};

/** Both changed the nutrition: the numbers say that they are per 100 g. */
const conflictNutrition: Story = {
  args: {
    item: FRIDGE[0],
    onSave: fn(async () => {
      throw new ApiError(409, 'fridge_conflict', {
        ...FRIDGE[0]!,
        per100: { kcal: 899, proteinG: 89, fatG: 78, carbsG: 67 },
        fridgeRev: 2,
      });
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByText(/^(Kcal and macros|Ккал и БЖУ)/),
    );
    const field = await canvas.findByLabelText(/^(Calories|Калории)/);
    await userEvent.clear(field);
    await userEvent.type(field, '120');
    await userEvent.click(
      await canvas.findByRole('button', { name: /^(Save|Сохранить)$/ }),
    );
    await canvas.findByText(/899/);
  },
};
export const ConflictNutrition: Story = conflictNutrition;
export const ConflictNutritionDark: Story = {
  ...conflictNutrition,
  globals: dark,
};
export const ConflictNutritionRussian: Story = {
  ...conflictNutrition,
  globals: { locale: 'ru' },
};

/** Both renamed it: a name of 80 characters with a 40-character word wraps in the choice at 320 px. */
const LONG_NAME =
  'Supercalifragilisticexpialidociousnessly thick yogurt from the farmers’ market 2';
export const ConflictLongName: Story = {
  args: {
    item: FRIDGE[0],
    onSave: fn(async () => {
      throw new ApiError(409, 'fridge_conflict', {
        ...FRIDGE[0]!,
        name: LONG_NAME,
        fridgeRev: 2,
      });
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByLabelText('Name'), ' 2');
    await userEvent.click(await canvas.findByRole('button', { name: 'Save' }));
    await canvas.findByRole('radio', { name: /now Supercali/ });
  },
  globals: { viewport: { value: 'phone320' } },
};

/** OCT-1233 B2: who added it, under the amount; a long name wraps in full. */
const addedBy = { item: FRIDGE[2]!, draft: undefined, theirs: true };
export const AddedBy: Story = { args: { ...addedBy, addedBy: 'Anna' } };
export const AddedByDark: Story = { ...AddedBy, globals: dark };
export const AddedByRussian: Story = { ...AddedBy, globals: { locale: 'ru' } };
export const AddedByLong320: Story = {
  args: {
    ...addedBy,
    addedBy: 'Superlongnamewithoutanyspacesatallforty0 '.repeat(2).trim(),
  },
  globals: { viewport: { value: 'phone320' } },
};
