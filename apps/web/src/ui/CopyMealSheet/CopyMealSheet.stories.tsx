import { useState, type ComponentProps } from 'react';
import { focusPicker } from '../storyFocus';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
import { MEALS } from '../../features/kitchen/fixtures';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { CopyMealSheet } from './CopyMealSheet';

type Props = Omit<
  ComponentProps<typeof CopyMealSheet>,
  'open' | 'onClose' | 'date' | 'onDate' | 'dayMeals'
> & {
  /** The day picked at first. */
  date?: string;
  /** Meals of every day but `today`: a dinner on each, so a past day shows «will be added». */
  dinnerBefore?: boolean;
};

// Friday's dinner; today is Sunday, Nov 29 (OCT-592 §4).
const DINNER = { ...MEALS[2]!, localDate: '2026-11-27' };
const TODAY = '2026-11-29';

// Opens on load; the button reopens it so focus return is visible.
function Demo({ date: first = TODAY, dinnerBefore = false, ...props }: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  const [date, setDate] = useState(first);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {t('meal.copy_to')}
      </Button>
      <CopyMealSheet
        {...props}
        open={open}
        date={date}
        onDate={setDate}
        dayMeals={dinnerBefore && date !== TODAY ? [DINNER] : []}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const meta = {
  title: 'UI/CopyMealSheet',
  component: Demo,
  args: {
    meal: DINNER,
    today: TODAY,
    dinnerBefore: true,
    onCopy: fn(async () => {}),
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 4.2: today and the same type; no dinner today, so a new meal. */
export const Default: Story = {};
/** 4.3: yesterday already has dinner, the dishes join it. */
export const Merge: Story = { args: { date: '2026-11-28' } };
/** A day picked in «Other day». */
export const OtherDay: Story = { args: { date: '2026-11-12' } };
/** After the tap: the button keeps a spinner until the copy is queued. */
export const Copying: Story = {
  args: { onCopy: fn(() => new Promise<void>(() => {})) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^Copy to / }),
    );
  },
};
export const Dark: Story = { args: { date: '2026-11-28' }, globals: dark };
export const Russian: Story = {
  args: { date: '2026-11-28' },
  globals: { locale: 'ru' },
};
export const RussianDark: Story = {
  args: { date: '2026-11-28' },
  globals: { ...dark, locale: 'ru' },
};
export const Desktop: Story = {
  args: { date: '2026-11-28' },
  globals: desktop,
};
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** iPhone SE: the tiles and the type segment still fit. */
export const Narrow: Story = {
  args: { date: '2026-11-28' },
  globals: { viewport: { value: 'iphoneSE' }, locale: 'ru' },
};
/** Reached with Tab: the ring is seen on the date or time. */
export const KeyboardFocus: Story = {
  play: ({ canvasElement }) => focusPicker(canvasElement),
};
export const KeyboardFocusDark: Story = {
  ...KeyboardFocus,
  globals: dark,
};
