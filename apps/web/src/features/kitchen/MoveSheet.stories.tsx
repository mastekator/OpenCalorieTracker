import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { largerText, pastBox } from '../../../.storybook/largeText';
import { ApiError } from '../../api/client';
import { UnsentPortions } from '../../data/DataContext';
import { MoveSheet } from './MoveSheet';

const meta = {
  title: 'Screens/Kitchen/MoveSheet',
  component: MoveSheet,
  args: {
    name: 'Anna',
    losing: [],
    counts: { items: 6, dishes: 1 },
    free: 900,
    online: true,
    onMove: fn(async () => {}),
    onMine: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof MoveSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const NAME_80 =
  'Maximiliana Konstantinopolskaya-Rozhdestvenskaya and her sister from the seaside';
const WORD_40 = 'Superlongnamewithoutanyspacesatallforty0';

/** OCT-1233 B: what goes and what changes. */
export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Russian: Story = { globals: ru };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const ItemsOnly: Story = { args: { counts: { items: 6, dishes: 0 } } };
export const Offline: Story = { args: { online: false } };

/** Someone else uses the own fridge: what is moved goes from them too (OCT-1396). */
export const Losing: Story = { args: { losing: ['Carl'] } };
export const LosingDark: Story = { ...Losing, globals: dark };
export const LosingRussian: Story = { ...Losing, globals: ru };
export const LosingMany: Story = { args: { losing: ['Carl', 'Mom', 'Sasha'] } };
export const LosingManyRussian: Story = { ...LosingMany, globals: ru };

/** All or nothing: how many places are left there. */
export const Full: Story = { args: { free: 4 } };
export const FullDark: Story = { ...Full, globals: dark };
export const FullRussian: Story = { ...Full, globals: ru };

const failing = (err: Error): Story => ({
  args: {
    onMove: fn(async () => {
      throw err;
    }),
  },
  play: async ({ userEvent }) => {
    const body = within(document.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Move|Перенести)$/ }),
    );
    await body.findByRole('alert');
    await expect(pastBox(document.body, '.sheet__panel')).toEqual([]);
  },
});
export const Failed = failing(new ApiError(500, 'internal'));
export const FailedDark: Story = { ...Failed, globals: dark };
export const FailedRussian: Story = { ...Failed, globals: ru };
/** No answer: it may have been moved. */
export const Lost = failing(new ApiError(0, 'network'));
export const LostRussian: Story = { ...Lost, globals: ru };
export const Unsent = failing(new UnsentPortions());
export const UnsentRussian: Story = { ...Unsent, globals: ru };
export const Closed = failing(new ApiError(404, 'not_found'));
export const ClosedRussian: Story = { ...Closed, globals: ru };

/** A name of 80 characters and a 40-letter one at 320 px. */
const long = (name: string): Story => ({
  args: { name, counts: { items: 1000, dishes: 25 }, free: 1000 },
  globals: { viewport: { value: 'phone320' } },
  play: async () => {
    await within(document.body).findByRole('dialog');
    await expect(pastBox(document.body, '.sheet__panel')).toEqual([]);
  },
});
export const Long320 = long(NAME_80);
export const Long320LargeText: Story = {
  ...long(WORD_40),
  decorators: [largerText],
};
const LOSING_LONG: Story = {
  ...long('Anna'),
  args: { losing: [NAME_80, WORD_40, 'Mom'] },
};
export const LosingLong320: Story = LOSING_LONG;
export const LosingLong320LargeText: Story = {
  ...LOSING_LONG,
  globals: { ...LOSING_LONG.globals, ...ru },
  decorators: [largerText],
};
export const Unsent320LargeText: Story = {
  ...Unsent,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
  decorators: [largerText],
};
