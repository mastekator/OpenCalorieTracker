import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText, pastBox } from '../../../.storybook/largeText';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  tone?: 'danger' | 'primary';
  body?: boolean;
  close?: boolean;
  leave?: boolean;
  switchUser?: boolean;
  stack?: boolean;
  /** «Refine first?»: neutral third action, the field's text quoted (OCT-776). */
  refine?: boolean;
  /** Deep link to another server: long address without spaces (OCT-733). */
  connect?: boolean;
  /** Recalculating a split meal from its photo (OCT-1257). */
  whole?: boolean;
};

function Demo({
  tone = 'danger',
  body = true,
  close = false,
  leave = false,
  switchUser = false,
  stack = false,
  refine = false,
  connect = false,
  whole = false,
}: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(true);
  if (refine)
    return (
      <ConfirmDialog
        open={open}
        tone="primary"
        title={t('edit.refine.unsent.title')}
        quote="there is chicken in it, about 150 g, and the sauce is sour cream rather than mayonnaise, no bread"
        body={t('edit.refine.unsent.body')}
        confirmLabel={t('edit.refine.refine')}
        secondaryLabel={t('edit.refine.unsent.save')}
        secondaryVariant="tonal"
        onConfirm={() => setOpen(false)}
        onSecondary={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    );
  if (connect)
    return (
      <ConfirmDialog
        open={open}
        title={t('connect.switch.title')}
        body={t('connect.switch.body', {
          current: 'https://calories.example.com',
          next: 'https://my-very-long-home-server-name.family-network.example.org:8443/calories/app',
        })}
        confirmLabel={t('connect.switch.ok')}
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    );
  if (whole)
    return (
      <ConfirmDialog
        open={open}
        tone="primary"
        title={t('recalc.whole.title')}
        body={t('recalc.whole.body')}
        confirmLabel={t('recalc.action')}
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    );
  if (switchUser)
    return (
      <ConfirmDialog
        open={open}
        title={t('switch_user.title')}
        body={t('switch_user.body', { count: 3, email: 'anna@example.com' })}
        confirmLabel={t('switch_user.ok')}
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    );
  if (leave)
    return (
      <>
        <Button variant="tonal" onClick={() => setOpen(true)}>
          {t('nav.today')}
        </Button>
        <ConfirmDialog
          open={open}
          tone="primary"
          title={t('leave.title')}
          body={t('leave.body')}
          confirmLabel={t('leave.save')}
          secondaryLabel={t('leave.discard')}
          cancelLabel={t('leave.stay')}
          onConfirm={() => setOpen(false)}
          onSecondary={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </>
    );
  return (
    <>
      <Button variant="danger-plain" onClick={() => setOpen(true)}>
        {t('settings.logout')}
      </Button>
      <ConfirmDialog
        open={open}
        tone={tone}
        title={t('logout.confirm.title')}
        body={body ? t('logout.confirm.body_unsaved') : undefined}
        confirmLabel={t('settings.logout')}
        cancelLabel={close ? t('common.close') : undefined}
        stack={stack}
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

const meta = { title: 'UI/ConfirmDialog', component: Demo } satisfies Meta<
  typeof Demo
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Danger: Story = {};
export const Primary: Story = { args: { tone: 'primary' } };
export const CloseLabel: Story = { args: { tone: 'primary', close: true } };
export const TitleOnly: Story = { args: { body: false } };
/** Three buttons: leave with edits (OCT-22 8.16); focus on «Stay». */
export const LeaveWithEdits: Story = { args: { leave: true } };
export const LeaveWithEditsDark: Story = {
  args: { leave: true },
  globals: { theme: 'dark' },
};
export const LeaveWithEditsRussian: Story = {
  args: { leave: true },
  globals: { locale: 'ru' },
};
export const Stacked: Story = { args: { tone: 'primary', stack: true } };
export const StackedDark: Story = {
  args: { tone: 'primary', stack: true },
  globals: { theme: 'dark' },
};
export const Dark: Story = { globals: { theme: 'dark' } };
export const Russian: Story = { globals: { locale: 'ru' } };
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } };
export const DesktopDark: Story = {
  globals: { viewport: { value: 'desktop' }, theme: 'dark' },
};
/** Another account signs in while the previous one has unsent changes (OCT-25 3.8). */
export const SwitchUser: Story = { args: { switchUser: true } };
export const SwitchUserDark: Story = {
  args: { switchUser: true },
  globals: { theme: 'dark' },
};
export const SwitchUserRussian: Story = {
  args: { switchUser: true },
  globals: { locale: 'ru' },
};
export const RefineFirst: Story = { args: { refine: true } };
export const RefineFirstDark: Story = {
  args: { refine: true },
  globals: { theme: 'dark' },
};
export const RefineFirstRussian: Story = {
  args: { refine: true },
  globals: { locale: 'ru' },
};
export const ConnectLongAddress: Story = { args: { connect: true } };
export const ConnectLongAddressDark: Story = {
  args: { connect: true },
  globals: { theme: 'dark' },
};
export const ConnectLongAddressRussian: Story = {
  args: { connect: true },
  globals: { locale: 'ru' },
};

export const RecalculateWhole: Story = { args: { whole: true } };
export const RecalculateWholeDark: Story = {
  args: { whole: true },
  globals: { theme: 'dark' },
};
export const RecalculateWholeRussian: Story = {
  args: { whole: true },
  globals: { locale: 'ru' },
};
/** 320 px with text at 175 %: the buttons move one under the other, nothing is cut. */
export const RecalculateWhole320LargeText: Story = {
  args: { whole: true },
  globals: { viewport: { value: 'phone320' } },
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.confirm .button')).toHaveLength(
        2,
      ),
    );
    await expect(pastBox(canvasElement, '.confirm')).toEqual([]);
  },
};
export const RecalculateWhole320LargeTextRussian: Story = {
  ...RecalculateWhole320LargeText,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
