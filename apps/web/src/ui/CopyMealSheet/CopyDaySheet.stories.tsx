import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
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
/** «Other day» picked the day itself: nothing to copy, the button is off. */
export const SameDay: Story = { args: { date: '2026-11-28' } };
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
