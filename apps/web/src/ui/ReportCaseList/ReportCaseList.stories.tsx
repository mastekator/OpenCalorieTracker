import type { Meta, StoryObj } from '@storybook/react-vite';
import { REPORT_CASES, RUNNING_CASES, STOPPED_CASES } from './fixtures';
import { ReportCaseList } from './ReportCaseList';

/** Per-case results of a report model test, ADR-0059 §5. */
const meta = {
  title: 'UI/ReportCaseList',
  component: ReportCaseList,
  args: { cases: REPORT_CASES },
  decorators: [(Story) => <div style={{ maxWidth: 360 }}>{Story()}</div>],
} satisfies Meta<typeof ReportCaseList>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };

/** ok, failed with one and two problem lines, a provider error. */
export const Results: Story = {};
export const ResultsDark: Story = { ...dark };
/** The current case spins, the rest wait. */
export const Running: Story = { args: { cases: RUNNING_CASES, running: true } };
export const RunningDark: Story = { ...Running, ...dark };
/** Stopped: the rest not run; a 40-char id wraps at 320 px. */
export const Stopped: Story = {
  args: { cases: STOPPED_CASES },
  decorators: [(Story) => <div style={{ maxWidth: 288 }}>{Story()}</div>],
};
export const StoppedDark: Story = { ...Stopped, ...dark };
