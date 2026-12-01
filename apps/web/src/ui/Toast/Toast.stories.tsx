import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { ToastProvider, useToast } from './Toast';

type Props = {
  icon?: boolean;
  action?: boolean;
  long?: boolean;
  /** The toast after copying a meal («Open» and «Undo», OCT-592 4.4) or a day («Undo» only). */
  copy?: 'meal' | 'day';
  ms?: number;
};

// Lucide `check`.
const check = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

// Shows on load; the button shows it again (it hides after 3 s).
function Demo({ icon = false, action = false, long = false, copy, ms }: Props) {
  const { t, locale } = useT();
  const show = useToast();
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date('2026-11-15T00:00:00Z'));
  const toast = () =>
    show({
      text:
        copy === 'meal'
          ? t('copy.meal_done', { meal: t('meal.type.lunch'), date })
          : copy === 'day'
            ? t('copy.day_done', { count: 3, date })
            : long
              ? t('errors.ai_not_configured')
              : t('link_ready.copied'),
      icon: icon ? check : undefined,
      action: copy
        ? { label: t('copy.undo'), onClick: () => {} }
        : action
          ? { label: t('link_ready.share'), onClick: () => {} }
          : undefined,
      secondary:
        copy === 'meal'
          ? { label: t('copy.open'), onClick: () => {} }
          : undefined,
      ms,
    });
  useEffect(toast, []);
  return (
    <Button variant="tonal" onClick={toast}>
      {t('link_ready.copied')}
    </Button>
  );
}

const meta = {
  title: 'UI/Toast',
  component: Demo,
  decorators: [
    (Story) => (
      <ToastProvider>
        <Story />
      </ToastProvider>
    ),
  ],
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Text: Story = {};
export const WithIcon: Story = { args: { icon: true } };
export const WithAction: Story = { args: { icon: true, action: true } };
/** An undo stays 5 s (Diary 6.3). */
export const Undo: Story = { args: { action: true, ms: 5000 } };
/** Wraps on narrow screens (iPhone SE). */
export const LongText: Story = {
  args: { long: true, action: true },
  globals: { viewport: { value: 'iphoneSE' } },
};
export const Dark: Story = {
  args: { icon: true, action: true },
  globals: { theme: 'dark' },
};
export const Russian: Story = {
  args: { icon: true, action: true },
  globals: { locale: 'ru' },
};
export const Desktop: Story = {
  args: { icon: true, action: true },
  globals: { viewport: { value: 'desktop' } },
};
/** After copying a meal: two actions under the text (OCT-592 4.4). */
export const TwoActions: Story = {
  args: { icon: true, copy: 'meal', ms: 5000 },
};
export const TwoActionsDark: Story = {
  args: { icon: true, copy: 'meal', ms: 5000 },
  globals: { theme: 'dark', locale: 'ru' },
};
export const TwoActionsDesktop: Story = {
  args: { icon: true, copy: 'meal', ms: 5000 },
  globals: { viewport: { value: 'desktop' } },
};
/** After copying a day: «Undo» only. */
export const CopyDay: Story = { args: { icon: true, copy: 'day', ms: 5000 } };
export const CopyDayDark: Story = {
  args: { icon: true, copy: 'day', ms: 5000 },
  globals: { theme: 'dark', locale: 'ru' },
};
export const CopyDayDesktop: Story = {
  args: { icon: true, copy: 'day', ms: 5000 },
  globals: { viewport: { value: 'desktop' } },
};
