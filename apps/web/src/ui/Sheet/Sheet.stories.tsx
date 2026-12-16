import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';
import { ToastProvider, useToast } from '../Toast/Toast';
import { Sheet } from './Sheet';

type Props = {
  footer?: boolean;
  long?: boolean;
  unsaved?: boolean;
  toast?: boolean;
  full?: boolean;
  fit?: boolean;
  wide?: boolean;
  action?: boolean;
  back?: boolean;
  longTitle?: boolean;
};

// 80 characters with a 40-character word: wraps between «Back» and × at 320 px (OCT-1047).
const LONG_TITLE =
  'Vitamin B12 Cyanocobalamin Methylcobalaminhydroxocobalaminadenosylc intake today';

// Opens on load; «Open» reopens it, so focus return is visible after closing.
function Demo({
  footer = true,
  long = false,
  unsaved = false,
  toast = false,
  full = false,
  fit = false,
  wide = false,
  action = false,
  back = false,
  longTitle = false,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [open, setOpen] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const body = <p>{t('auth.forgot_sheet.body')}</p>;
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        {t('auth.forgot_sheet.title')}
      </Button>
      <Sheet
        open={open}
        full={full}
        fit={fit}
        wide={wide}
        action={
          action
            ? { label: t('chat.more'), icon: Ellipsis, onClick: () => {} }
            : undefined
        }
        back={back ? { label: t('micros.back'), onClick: () => {} } : undefined}
        title={longTitle ? LONG_TITLE : t('auth.forgot_sheet.title')}
        onClose={() => (unsaved ? setConfirm(true) : setOpen(false))}
        footer={
          footer && (
            <Button
              onClick={() =>
                toast
                  ? showToast({ text: t('link_ready.copied') })
                  : setOpen(false)
              }
            >
              {toast ? t('link_ready.copied') : t('common.got_it')}
            </Button>
          )
        }
      >
        {long
          ? Array.from({ length: 12 }, (_, i) => <div key={i}>{body}</div>)
          : body}
        <ConfirmDialog
          open={confirm}
          title={t('logout.confirm.title')}
          body={t('logout.confirm.body_unsaved')}
          confirmLabel={t('settings.logout')}
          onConfirm={() => {
            setConfirm(false);
            setOpen(false);
          }}
          onCancel={() => setConfirm(false)}
        />
      </Sheet>
    </>
  );
}

const meta = {
  title: 'UI/Sheet',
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

export const Default: Story = {};
export const WithoutFooter: Story = { args: { footer: false } };
/** Content scrolls, the header and the footer stay. */
export const LongContent: Story = { args: { long: true } };
/** Close (×, Esc, scrim, swipe) asks for confirmation first. */
export const UnsavedConfirm: Story = { args: { unsaved: true } };
/** The footer button shows a toast above the open sheet. */
export const ToastOverSheet: Story = { args: { toast: true } };
export const Dark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
/** ≥ 1024px: centred dialog, no handle. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopLongDark: Story = {
  args: { long: true },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** Full screen on the phone, 88 % high on desktop (chat, OCT-22 §3, D.2). */
export const Full: Story = { args: { full: true } };
export const FullDesktopDark: Story = {
  args: { full: true, long: true },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** `fit`: on desktop as high as the content, capped at the full height. */
export const FitDesktop: Story = {
  args: { full: true, fit: true },
  globals: { viewport: { value: 'desktop' } },
};
export const FitDesktopLongDark: Story = {
  args: { full: true, fit: true, long: true },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** `wide`: on desktop as wide as the main area, for multi-column content. */
export const WideDesktop: Story = {
  args: { full: true, fit: true, wide: true },
  globals: { viewport: { value: 'desktop' } },
};
export const WideDesktopDark: Story = {
  args: { full: true, fit: true, wide: true, long: true },
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** «More» left of × (chat menu, OCT-22 9.13). */
export const WithAction: Story = { args: { full: true, action: true } };
export const WithActionDark: Story = {
  args: { full: true, action: true },
  globals: { theme: 'dark' },
};
/** «Back» left of the title, × on the right (steps in a sheet, mockup OCT-929). */
export const WithBack: Story = { args: { back: true } };
export const WithBackDark: Story = {
  args: { back: true },
  globals: { theme: 'dark' },
};
export const WithBackLongTitle320: Story = {
  args: { back: true, longTitle: true },
  globals: { viewport: { value: 'phone320' } },
};
export const WithBackLongTitle320Dark: Story = {
  args: { back: true, longTitle: true },
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
