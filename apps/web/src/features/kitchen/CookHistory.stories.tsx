import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { CookHistory } from './CookHistory';
import { LargeText, undoUnderText } from './LargeText';
import { COOKS } from './fixtures';

const meta = {
  title: 'Screens/Kitchen/CookHistory',
  component: CookHistory,
  args: {
    open: true,
    onClose: fn(),
    load: fn(async () => COOKS),
    onUndo: fn(async (id: number) => ({
      ...COOKS.find((c) => c.id === id)!,
      undoneAt: new Date().toISOString(),
    })),
  },
} satisfies Meta<typeof CookHistory>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** OCT-791 M: a live cook with «Undo», an undone one greyed. */
export const List: Story = {};
export const ListDark: Story = { globals: dark };
export const ListRussian: Story = { globals: { locale: 'ru' } };
export const ListDesktop: Story = { globals: desktop };
export const ListDesktopDark: Story = { globals: { ...desktop, ...dark } };
/** Someone else cooked a recipe the user cannot see: no name (ADR-0075 §4). */
export const Unnamed: Story = {
  args: { load: fn(async () => COOKS.map((c) => ({ ...c, name: null }))) },
};
export const UnnamedDark: Story = { ...Unnamed, globals: dark };
export const Empty: Story = { args: { load: fn(async () => []) } };
export const EmptyDark: Story = { ...Empty, globals: dark };
export const Loading: Story = {
  args: { load: fn(() => new Promise<never>(() => {})) },
};
export const LoadingDark: Story = { ...Loading, globals: dark };
export const Failed: Story = {
  args: { load: fn(async () => Promise.reject(new Error('offline'))) },
};
export const FailedDark: Story = { ...Failed, globals: dark };

/** OCT-1369: another person's fridge: who cooked, what was used up, «Undo» only for the own ones. */
const products = [
  { name: 'Long-grain rice', qty: 400, unit: 'g' as const },
  { name: 'Onion', qty: 2, unit: 'pcs' as const },
  { name: 'Sunflower oil', qty: 60, unit: 'ml' as const },
];
const shared = {
  args: {
    whose: 'Anna',
    names: new Map([[1, 'Anna']]),
    load: fn(async () => [
      { ...COOKS[0]!, writeoffs: 3, products },
      { ...COOKS[0]!, id: 13, by: 1, writeoffs: 3, products },
      { ...COOKS[0]!, id: 14, by: 1, name: null, writeoffs: 3, products },
      { ...COOKS[0]!, id: 15, by: null, name: null, writeoffs: 3, products },
      { ...COOKS[1]!, products },
    ]),
  },
};
export const Shared: Story = shared;
export const SharedDark: Story = { ...shared, globals: dark };
export const SharedRussian: Story = { ...shared, globals: { locale: 'ru' } };
export const SharedDesktop: Story = { ...shared, globals: desktop };

/** 320 px: a name of 80 characters, a word of 40, a long list of items wraps. */
const LONG = `Unterwasserkameragehaeuseversicherungsab ${'x'.repeat(39)}`;
export const LongPhone320: Story = {
  args: {
    whose: LONG,
    names: new Map([[1, LONG]]),
    load: fn(async () =>
      [1, 'me' as const].map((by, id) => ({
        ...COOKS[0]!,
        id: id + 1,
        name: LONG,
        by,
        writeoffs: 12,
        products: Array.from({ length: 12 }, () => ({
          ...products[0]!,
          name: LONG,
        })),
      })),
    ),
  },
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  play: async ({ canvasElement }) => {
    const { body, documentElement } = canvasElement.ownerDocument;
    await within(body).findByRole('button', { name: /^(Отменить|Undo)$/ });
    await waitFor(async () => {
      const sheet = body.querySelector('dialog[open]')!;
      const { right } = sheet.getBoundingClientRect();
      await expect(documentElement.scrollWidth).toBeLessThanOrEqual(
        documentElement.clientWidth,
      );
      for (const el of sheet.querySelectorAll('.sheet__body *'))
        if (!el.classList.contains('sr-only'))
          await expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(
            right,
          );
    });
  },
};

/** 320 px with large text: «Undo» goes under the text, which takes the whole width. */
const large = (size: '150%' | '175%', globals: object = {}): Story => ({
  ...shared,
  globals: { viewport: { value: 'phone320' }, ...globals },
  decorators: [(S) => <LargeText size={size}>{S()}</LargeText>],
  play: async ({ canvasElement }) => {
    const { body, documentElement } = canvasElement.ownerDocument;
    const undo = await within(body).findByRole('button', {
      name: /^(Отменить|Undo)$/,
    });
    await waitFor(() => undoUnderText(undo));
    await expect(documentElement.scrollWidth).toBeLessThanOrEqual(
      documentElement.clientWidth,
    );
  },
});
export const LargeText150 = large('150%');
export const LargeText150Russian = large('150%', { locale: 'ru' });
export const LargeText175 = large('175%');
export const LargeText175Russian = large('175%', {
  locale: 'ru',
  theme: 'dark',
});
