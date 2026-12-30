import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  largestText,
  overlapping,
  pastBox,
} from '../../../.storybook/largeText';
import { List } from '../../ui/List/List';
import { DrinksMealRow } from './DrinksMealRow';
import { DRINKS, SHOTS } from './fixtures';

const meta = {
  title: 'Screens/Water/DrinksMealRow',
  component: DrinksMealRow,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--content-max-width)' }}>
        <List title="Meals">{Story()}</List>
      </div>
    ),
  ],
  args: { entries: DRINKS, units: 'metric' },
} satisfies Meta<typeof DrinksMealRow>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const open = {
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) =>
    userEvent.click(
      await within(canvasElement).findByRole('button', {
        name: /^(Drinks|Напитки)/,
      }),
    ),
};

export const Closed: Story = {};
export const ClosedDark: Story = { globals: dark };
export const Open: Story = { ...open };
export const OpenDark: Story = { ...open, globals: dark };
export const FluidOunces: Story = { ...open, args: { units: 'us' } };
/** Rows open the edit sheet (OCT-793 AC-1.1). */
export const Editable: Story = { ...open, args: { onEdit: fn() } };
export const EditableDark: Story = {
  ...open,
  args: { onEdit: fn() },
  globals: dark,
};

/** OCT-1409: two lines for every entry, the shot in the column of the group's picture. */
const fits = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await open.play({ canvasElement });
  await waitFor(() =>
    expect(canvasElement.querySelectorAll('.drinks-row__shot')).toHaveLength(3),
  );
  const root = document.documentElement;
  const was = root.style.fontSize;
  for (const size of was ? ['100%', '150%', '200%'] : ['100%']) {
    root.style.fontSize = size;
    const past = pastBox(canvasElement, '.drinks-row__entries');
    // The shot stands left of the entries on purpose.
    await expect({
      size,
      past: past.filter(
        (p) => !/^(drinks-row__shot|drink-thumb|dish-)/.test(p),
      ),
    }).toEqual({ size, past: [] });
    const parts =
      '.drinks-row__shot, .drinks-row__name, .drinks-row__entry-kcal, .drinks-row__sub';
    await expect({ size, over: overlapping(canvasElement, parts) }).toEqual({
      size,
      over: [],
    });
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  }
  root.style.fontSize = was;
};
export const Shots: Story = {
  args: { entries: SHOTS, onEdit: fn() },
  play: fits,
};
export const ShotsDark: Story = { ...Shots, globals: dark };
export const Shots320LargeText: Story = {
  ...Shots,
  decorators: [largestText],
  globals: { locale: 'ru', viewport: { value: 'phone320' } },
};
export const Shots320LargeTextDark: Story = {
  ...Shots320LargeText,
  globals: { ...Shots320LargeText.globals, ...dark },
};
