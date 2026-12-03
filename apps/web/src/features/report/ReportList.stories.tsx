import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { REPORT_LIST } from './fixtures';
import { ReportListView } from './ReportList';

const meta = {
  title: 'Report/ReportList',
  component: ReportListView,
  args: {
    reports: REPORT_LIST,
    cached: new Set([1]),
    online: true,
    today: '2026-11-16',
    onOpen: fn(),
    onDelete: fn(),
    onOpenWeek: fn(),
  },
} satisfies Meta<typeof ReportListView>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** 3.1: writing, stale, plain; swipe left on a touch screen to delete. */
export const List: Story = {};
export const ListDark: Story = { globals: dark };
export const ListRussian: Story = { globals: { locale: 'ru' } };
/** D: the trash shows on the hovered row. */
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, ...dark } };
/** 3.2: the confirmation. */
export const Delete: Story = {
  render: (args) => (
    <>
      <ReportListView {...args} />
      <ConfirmDialog
        open
        title="Delete the report for October 2026?"
        body="Diary entries won’t change."
        confirmLabel="Delete"
        onConfirm={fn()}
        onCancel={fn()}
      />
    </>
  ),
};
export const DeleteDark: Story = { ...Delete, globals: dark };
/** 3.3: no reports yet. */
export const Empty: Story = { args: { reports: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };
/** Offline: only reports opened here open, no delete. */
export const Offline: Story = { args: { online: false } };
export const OfflineDark: Story = { ...Offline, globals: dark };
/** Offline and never loaded here. */
export const OfflineNoCopy: Story = {
  args: { online: false, reports: undefined },
};
export const OfflineNoCopyDark: Story = { ...OfflineNoCopy, globals: dark };
