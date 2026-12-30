import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  largestText,
  pastBox,
  pastWindow,
  providerText,
  screenSides,
} from '../../../.storybook/largeText';
import {
  ANSWER_CASES,
  REPORT_CASES,
  RUNNING_CASES,
  STOPPED_CASES,
} from './fixtures';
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

/** Every answer open, the first by keyboard: long words and raw JSON wrap at 320 px. */
export const Answers: Story = {
  args: { cases: ANSWER_CASES },
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, screenSides],
  play: async ({ canvasElement }) => {
    const rows = await within(canvasElement).findAllByRole('button');
    // An empty answer and a provider error have nothing to open.
    await expect(rows).toHaveLength(3);
    await userEvent.tab();
    await expect(rows[0]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    for (const row of rows.slice(1)) await userEvent.click(row);
    for (const row of rows) {
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      await expect(
        document.getElementById(row.getAttribute('aria-controls')!),
      ).toBeVisible();
    }
    await expect(pastWindow(document.body, '.report-cases *')).toEqual([]);
    await expect(pastBox(document.body, '.report-cases__answer')).toEqual([]);
  },
};
export const AnswersDark: Story = { ...Answers, ...dark };
export const AnswersRu: Story = { ...Answers, globals: { locale: 'ru' } };
export const AnswersLargeText: Story = {
  ...Answers,
  decorators: [providerText, screenSides, largestText],
};
