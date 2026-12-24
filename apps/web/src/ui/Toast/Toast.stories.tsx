import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { largerText, pastBox, pastWindow } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { SaveBar } from '../SaveBar/SaveBar';
import { ToastProvider, useToast, type ToastOptions } from './Toast';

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

const TEXTS = {
  short: 'report.share.copied',
  // 80 characters.
  long: 'Chicken soup with homemade noodles, carrots, parsley and a spoon of sour cream!!',
  // A name of 60 characters.
  name: 'Sent · Alexandria Konstantinopolskaya-Wolfeschlegelstein of Riverso',
  // A word of 40 letters.
  word: 'Donaudampfschifffahrtselektrizitaetenhau',
} as const;

/** One toast that stays, with one or two actions. */
function Fit({ text, two }: { text: keyof typeof TEXTS; two?: boolean }) {
  const { t } = useT();
  const show = useToast();
  useEffect(() => {
    const toast: ToastOptions = {
      text: text === 'short' ? t(TEXTS.short) : TEXTS[text],
      icon: check,
      action: { label: t('copy.undo'), onClick: () => {} },
      secondary: two ? { label: t('copy.open'), onClick: () => {} } : undefined,
      ms: 600_000,
    };
    show(toast);
  }, [show, t, text, two]);
  return null;
}

const toastOf = () =>
  waitFor(() => {
    const el = document.querySelector<HTMLElement>('.toast__inner');
    expect(el).not.toBeNull();
    return el!;
  });

/** 320 px: everything stays inside the toast, the text is not under an action, every action is tappable. */
const fits = async () => {
  const inner = await toastOf();
  await document.fonts.ready;
  expect(pastWindow(document.body, '.toast *')).toEqual([]);
  expect(pastBox(document.body, '.toast__inner')).toEqual([]);
  const text = inner.querySelector('.toast__text')!.getBoundingClientRect();
  for (const button of inner.querySelectorAll('button')) {
    const b = button.getBoundingClientRect();
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.left >= text.right - 0.5 || b.top >= text.bottom - 8.5).toBe(true);
    expect(
      document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
    ).toBe(button);
  }
  return inner;
};

const fit = (
  text: keyof typeof TEXTS,
  two = false,
  large = false,
  globals: Record<string, string> = {},
): Story => ({
  render: () => <Fit text={text} two={two} />,
  globals: { viewport: { value: 'phone320' }, ...globals },
  decorators: large ? [largerText] : [],
  play: async () => {
    await fits();
  },
});

/** OCT-1334: a short toast keeps one line, 44 px. */
export const Short320: Story = {
  ...fit('short'),
  play: async () => {
    const inner = await fits();
    expect(inner.offsetHeight).toBe(44);
  },
};
export const Short320Russian: Story = {
  ...Short320,
  globals: { ...Short320.globals, locale: 'ru' },
};
export const Short320LargeText = fit('short', false, true);
export const Long320 = fit('long');
export const Long320Dark = fit('long', false, false, { theme: 'dark' });
export const Long320LargeText = fit('long', false, true);
export const Long320LargeTextDark = fit('long', false, true, { theme: 'dark' });
export const Name320 = fit('name', false, false, { locale: 'ru' });
export const Name320LargeText = fit('name', false, true, { locale: 'ru' });
export const Word320 = fit('word');
export const Word320LargeText = fit('word', false, true, { locale: 'ru' });
export const LongTwo320 = fit('long', true, false, { locale: 'ru' });
export const LongTwo320Dark = fit('long', true, false, {
  locale: 'ru',
  theme: 'dark',
});
export const LongTwo320LargeText = fit('long', true, true, { locale: 'ru' });
export const LongTwo320LargeTextDark = fit('long', true, true, {
  locale: 'ru',
  theme: 'dark',
});
export const NameTwo320LargeText = fit('name', true, true, { locale: 'ru' });
export const WordTwo320 = fit('word', true);
export const WordTwo320LargeText = fit('word', true, true, { locale: 'ru' });

/** A screen with a bottom block that grows and goes away. */
function WithBar() {
  const [state, setState] = useState<'bar' | 'tall' | 'none'>('bar');
  return (
    <>
      <Fit text="short" />
      <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
        {(['bar', 'tall', 'none'] as const).map((s) => (
          <Button key={s} variant="tonal" onClick={() => setState(s)}>
            {s}
          </Button>
        ))}
      </div>
      {state !== 'none' && (
        <SaveBar
          preview={
            state === 'tall' ? '1 810 kcal '.repeat(12).trim() : '1 810 kcal'
          }
          onSave={() => {}}
        />
      )}
    </>
  );
}

/** OCT-1334: the toast stands on the screen's bottom block, follows its height and comes back down. */
export const AboveBottomBar: Story = {
  render: () => <WithBar />,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await toastOf();
    const bottom = () =>
      document.querySelector('.toast__inner')!.getBoundingClientRect().bottom;
    const above = () =>
      waitFor(() => {
        const bar = document.querySelector('.save-bar')!;
        const gap = bar.getBoundingClientRect().top - bottom();
        expect(Math.abs(gap - 8)).toBeLessThanOrEqual(1);
      });
    await above();
    const low = bottom();
    await userEvent.click(canvas.getByRole('button', { name: 'tall' }));
    await above();
    expect(bottom()).toBeLessThan(low - 20);
    await userEvent.click(canvas.getByRole('button', { name: 'none' }));
    await waitFor(() => expect(bottom()).toBeGreaterThan(low + 20));
    await userEvent.click(canvas.getByRole('button', { name: 'bar' }));
    await above();
  },
};
export const AboveBottomBarDark: Story = {
  ...AboveBottomBar,
  globals: { ...AboveBottomBar.globals, theme: 'dark' },
};
