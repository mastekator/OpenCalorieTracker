import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { largestText, pastBox, textRect } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { CopyDaySheet } from './CopyDaySheet';

type Props = Omit<
  ComponentProps<typeof CopyDaySheet>,
  'open' | 'onClose' | 'date' | 'onDate' | 'dayKcal'
> & {
  /** The day picked at first. */
  date?: string;
  /** Kcal on every day but `from`; 0 shows «same meals». */
  there?: number;
};

// Saturday, Nov 28 is copied; today is Sunday, Nov 29 (OCT-592 §5).
const TODAY = '2026-11-29';

// Opens on load; the button reopens it so focus return is visible.
function Demo({ date: first = TODAY, there = 640, ...props }: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  const [date, setDate] = useState(first);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {t('diary.copy_day')}
      </Button>
      <CopyDaySheet
        {...props}
        open={open}
        date={date}
        onDate={setDate}
        dayKcal={date === props.from ? undefined : there}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const meta = {
  title: 'UI/CopyDaySheet',
  component: Demo,
  args: {
    from: '2026-11-28',
    count: 4,
    kcal: 1850,
    today: TODAY,
    onCopy: fn(async () => {}),
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 5.2: today already has food — «already 640 kcal, will be 2 490 kcal». */
export const Default: Story = {};
/** The target day is empty: the dishes go into the same meals. */
export const EmptyDay: Story = { args: { there: 0 } };
/** Today is copied: no «Today» tile, yesterday is picked. */
export const FromToday: Story = {
  args: { from: TODAY, date: '2026-11-28', count: 1, kcal: 520 },
};
/** After the tap: the button keeps a spinner until the copy is queued. */
export const Copying: Story = {
  args: { onCopy: fn(() => new Promise<void>(() => {})) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^Copy 4 meals/ }),
    );
  },
};
export const Dark: Story = { globals: dark };
export const EmptyDayDark: Story = { args: { there: 0 }, globals: dark };
export const Russian: Story = { globals: { locale: 'ru' } };
export const RussianDark: Story = { globals: { ...dark, locale: 'ru' } };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** iPhone SE: the summary and the tiles still fit. */
export const Narrow: Story = {
  globals: { viewport: { value: 'iphoneSE' }, locale: 'ru' },
};

const phone320 = { viewport: { value: 'phone320' } };

/** OCT-1465: at 200 % text the sheet does not scroll sideways, and the day stays off its kcal. */
export const LargeText320: Story = {
  args: { from: '2026-11-25' },
  globals: phone320,
  decorators: [largestText],
  play: async ({ canvasElement }) => {
    const page = canvasElement.ownerDocument.body;
    await waitFor(() =>
      expect(page.querySelector('.copy-meal__what')).not.toBeNull(),
    );
    await document.fonts.ready;
    const body = page.querySelector('.sheet__body')!;
    await expect(body.scrollWidth).toBe(body.clientWidth);
    await expect(pastBox(page, '.copy-meal')).toEqual([]);
    const day = textRect(page.querySelector('.copy-meal__meal')!);
    const kcal = textRect(page.querySelector('.copy-meal__what b')!);
    await expect(day.right <= kcal.left || day.bottom <= kcal.top + 0.5).toBe(
      true,
    );
  },
};
/** Sunday: «воскресенье» is the longest weekday. */
export const LargeText320Russian: Story = {
  ...LargeText320,
  args: { from: TODAY, date: '2026-11-28' },
  globals: { ...phone320, locale: 'ru' },
};
