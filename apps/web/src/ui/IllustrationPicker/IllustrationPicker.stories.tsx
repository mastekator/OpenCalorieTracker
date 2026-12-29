import { useState } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { IllustrationId } from '@oct/shared';
import {
  brokenShortWords,
  checkWords,
  largestText,
  textRect,
} from '../../../.storybook/largeText';
import { Button } from '../Button/Button';
import { IllustrationPicker } from './IllustrationPicker';

type Props = {
  name: string;
  current: IllustrationId;
  manual: boolean;
  photo: boolean;
  photoError?: boolean;
  offline?: boolean;
};

// Opens on load; a pick marks the tile and closes, the button reopens it.
function Demo({ name, current, manual, photo, photoError, offline }: Props) {
  const [open, setOpen] = useState(true);
  const [picked, setPicked] = useState(current);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {name}
      </Button>
      <IllustrationPicker
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        current={picked}
        manual={manual}
        onPick={(id) => {
          setPicked(id);
          setOpen(false);
        }}
        onReset={() => setOpen(false)}
        {...(photo && { onCamera: fn(), onGallery: fn(), photoError })}
        offline={offline}
      />
    </>
  );
}

const meta = {
  title: 'UI/IllustrationPicker',
  component: Demo,
  args: { name: 'Борщ', current: 'soup-borscht', manual: false, photo: true },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 4.1: matched by name, opens scrolled to the current tile. */
export const Automatic: Story = { globals: { locale: 'ru' } };
export const AutomaticDark: Story = {
  globals: { locale: 'ru', theme: 'dark' },
};
/** 4.2: picked by hand — «Restore automatic». */
export const Manual: Story = {
  args: { name: 'Шарлотка', current: 'fruit', manual: true },
  globals: { locale: 'ru' },
};
export const ManualDark: Story = {
  ...Manual,
  globals: { locale: 'ru', theme: 'dark' },
};
/** The meal has a photo: no photo actions (AC-4.3). */
export const WithPhoto: Story = {
  args: { name: 'Rice', current: 'grains', photo: false },
};
/** A saved meal's upload failed: the sheet is back with the error, the items retry (OCT-318). */
export const PhotoError: Story = {
  args: { photoError: true },
  globals: { locale: 'ru' },
};
export const PhotoErrorDark: Story = {
  ...PhotoError,
  globals: { locale: 'ru', theme: 'dark' },
};
/** A saved meal offline: a hint in place of the photo items (OCT-318). */
export const Offline: Story = {
  args: { photo: false, offline: true },
  globals: { locale: 'ru' },
};
export const OfflineDark: Story = {
  ...Offline,
  globals: { locale: 'ru', theme: 'dark' },
};
export const English: Story = {
  args: { name: 'Borscht', current: 'soup-borscht' },
};
export const NarrowManual: Story = {
  ...Manual,
  globals: { locale: 'ru', viewport: { value: 'iphoneSE' } },
};
/** D.1: a dialog with 5 columns and one «Choose file». */
export const Desktop: Story = {
  globals: { locale: 'ru', viewport: { value: 'desktop' } },
};
export const DesktopDark: Story = {
  globals: { locale: 'ru', theme: 'dark', viewport: { value: 'desktop' } },
};
/** OCT-1503: with large text the photo buttons go one under the other. */
export const Actions320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: ({ canvasElement }) =>
    checkWords(
      canvasElement.ownerDocument.body,
      '.illo-picker__actions .button',
      '.illo-picker__actions, .illo-picker__actions .button',
    ),
};
/** OCT-1506: fewer columns with large text, so the names are whole; the arrows move by that number. */
export const Names320LargeText: Story = {
  globals: { viewport: { value: 'phone320' } },
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    const { body } = canvasElement.ownerDocument;
    await waitFor(() =>
      expect(body.querySelector('.illo-picker__tile')).not.toBeNull(),
    );
    const tiles = [...body.querySelectorAll<HTMLElement>('.illo-picker__tile')];
    for (const size of ['100%', '125%', '150%', '200%']) {
      document.documentElement.style.fontSize = size;
      const wrong = tiles.flatMap((tile) => {
        const name = tile.lastElementChild as HTMLElement;
        const { left, right, width } = tile.getBoundingClientRect();
        const text = textRect(name);
        return text.left < left - 0.5 || text.right > right + 0.5
          ? [name.textContent]
          : brokenShortWords(name, width);
      });
      await expect({ size, wrong }).toEqual({ size, wrong: [] });
      const grid = body.querySelector('.illo-picker__grid')!;
      await expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth);
      const cols = tiles.filter(
        (tile) => tile.offsetTop === tiles[0]!.offsetTop,
      ).length;
      if (size === '100%') await expect(cols).toBe(4);
      if (size === '200%') await expect(cols).toBe(2);
      tiles[0]!.focus();
      await userEvent.keyboard('{ArrowDown}');
      await expect(tiles[cols]).toHaveFocus();
      await userEvent.keyboard('{ArrowUp}');
      await expect(tiles[0]).toHaveFocus();
    }
  },
};
