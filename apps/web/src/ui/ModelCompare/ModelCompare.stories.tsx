import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { AiTestRunSummary } from '@oct/shared';
import {
  checkWords,
  clippedTexts,
  largestText,
  pastBox,
  pastWindow,
  providerText,
  screenSides,
} from '../../../.storybook/largeText';
import { ANSWER_CASES, REPORT_CASES } from '../ReportCaseList/fixtures';
import { ANSWER_PHOTOS, TEST_PHOTOS } from '../TestPhotoList/fixtures';
import { ModelCompare } from './ModelCompare';

const at = (day: number) => Date.UTC(2026, 10, day);
const run = (
  id: number,
  patch: Partial<AiTestRunSummary>,
): AiTestRunSummary => ({
  id,
  provider: 'google',
  model: 'gemini-3.5-flash-lite',
  status: 'done',
  stopReason: null,
  appVersion: '0.2.0',
  promptVersion: 3,
  kind: 'photos',
  testSet: 2,
  currentSet: 2,
  startedAt: at(18),
  finishedAt: at(18),
  inputTokens: 12000,
  outputTokens: 1200,
  costUsd: null,
  passed: 8,
  total: 9,
  msPerPhoto: 3800,
  ...patch,
});

/** OCT-248 6.2: tokens, cost, the best, a local model, a stopped and an interrupted run. */
const RUNS: AiTestRunSummary[] = [
  run(6, {}),
  run(5, {
    provider: 'openrouter',
    model: 'qwen/qwen3-vl-235b-a22b-instruct',
    passed: 7,
    msPerPhoto: 6100,
    costUsd: 0.011,
  }),
  run(4, {
    provider: 'openrouter',
    model: 'google/gemini-3.8-flash',
    passed: 9,
    msPerPhoto: 4900,
    costUsd: 0.006,
    startedAt: at(17),
  }),
  run(3, {
    provider: 'openai-compatible',
    model: 'llava-next:13b',
    passed: 4,
    msPerPhoto: 21400,
    inputTokens: 10000,
    outputTokens: 1800,
    startedAt: at(17),
  }),
  run(2, {
    model: 'gemini-3.8-pro',
    status: 'stopped',
    stopReason: 'auth_error',
    passed: 0,
    msPerPhoto: null,
    inputTokens: null,
    outputTokens: null,
    startedAt: at(16),
  }),
  run(1, {
    model: 'gemini-3.5-flash',
    status: 'interrupted',
    passed: 3,
    msPerPhoto: 3200,
    startedAt: at(16),
  }),
];
const opened = {
  ...RUNS[0]!,
  photos: TEST_PHOTOS,
  modelsMdRow: '|',
  report: '|',
};

/** «Model comparison» on «AI provider», OCT-248 4.6 and 6.2. No runs, no block, so no story. */
const meta = {
  title: 'UI/ModelCompare',
  component: ModelCompare,
  args: {
    runs: RUNS,
    openId: null,
    openRun: null,
    onToggle: fn(),
    onCopy: fn(),
    onDelete: fn(),
    onClear: fn(),
  },
} satisfies Meta<typeof ModelCompare>;
export default meta;
type Story = StoryObj<typeof meta>;
const desktop = { viewport: { value: 'desktop' } };

/** 4.6 Phone: a card per run; a tap opens its photos. */
export const Several: Story = {};
export const SeveralDark: Story = { globals: { theme: 'dark' } };
/** 6.2 Desktop: a table, the best row tinted; a click anywhere on a row opens it (OCT-300). */
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, theme: 'dark' } };
/** One complete run: it is the best; a stopped one never is. */
export const OneBest: Story = { args: { runs: [RUNS[0]!, RUNS[4]!] } };
export const OneBestDark: Story = { ...OneBest, globals: { theme: 'dark' } };
/** Stopped and interrupted only: no best, no copy. */
export const StoppedInterrupted: Story = {
  args: { runs: RUNS.slice(4) },
  globals: desktop,
};
export const StoppedInterruptedDark: Story = {
  ...StoppedInterrupted,
  globals: { ...desktop, theme: 'dark' },
};
/** OCT-1559: complete runs with nothing passed have no best. */
export const NonePassed: Story = {
  args: {
    runs: [
      run(12, { model: 'llava-next:13b', passed: 0, total: 26 }),
      run(11, { passed: 0, total: 26, msPerPhoto: 2900 }),
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findAllByText('0/26'),
    ).toHaveLength(2);
    await expect(
      canvasElement.querySelector('.compare__item--best, .badge'),
    ).toBeNull();
  },
};
export const NonePassedDark: Story = {
  ...NonePassed,
  globals: { theme: 'dark' },
};
export const NonePassedDesktop: Story = { ...NonePassed, globals: desktop };
export const NonePassedDesktopDark: Story = {
  ...NonePassed,
  globals: { ...desktop, theme: 'dark' },
};
/** A row opened: copy and delete buttons, then the photos with the dishes the model returned (6.2, OCT-300). */
export const Opened: Story = { args: { openId: 6, openRun: opened } };
export const OpenedDark: Story = { ...Opened, globals: { theme: 'dark' } };
export const OpenedDesktop: Story = { ...Opened, globals: desktop };
export const OpenedDesktopDark: Story = {
  ...Opened,
  globals: { ...desktop, theme: 'dark' },
};
/** Set 1 runs: «old set», a grey score and never the best, even 9/9 (ADR-0033 §4). */
const OLD_SET = [
  run(8, { passed: 14, total: 17, msPerPhoto: 4100 }),
  run(7, {
    provider: 'openrouter',
    model: 'google/gemini-3.8-flash',
    kind: 'photos',
    testSet: 1,
    passed: 9,
    msPerPhoto: 2900,
  }),
  { ...RUNS[4]!, testSet: 1 },
];
export const OldSet: Story = { args: { runs: OLD_SET } };
export const OldSetDark: Story = { ...OldSet, globals: { theme: 'dark' } };
export const OldSetDesktop: Story = { ...OldSet, globals: desktop };
export const OldSetDesktopDark: Story = {
  ...OldSet,
  globals: { ...desktop, theme: 'dark' },
};
/** Report runs: «time per report», the cases in an opened row, the report to copy but no MODELS.md row; 320 px. */
const REPORT_RUNS = [
  run(10, { kind: 'report', passed: 5, total: 7, msPerPhoto: 14000 }),
  run(9, {
    kind: 'report',
    provider: 'openrouter',
    model: 'qwen/qwen3-vl-235b-a22b-instruct-reports',
    passed: 4,
    total: 7,
    msPerPhoto: 9200,
    costUsd: 0.011,
  }),
];
export const Reports: Story = {
  args: {
    kind: 'report',
    runs: REPORT_RUNS,
    openId: 10,
    openRun: { ...REPORT_RUNS[0]!, photos: REPORT_CASES, report: '|' },
  },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const ReportsDark: Story = { ...Reports, globals: { theme: 'dark' } };
export const ReportsRu: Story = { ...Reports, globals: { locale: 'ru' } };
export const ReportsDesktop: Story = {
  args: Reports.args,
  globals: desktop,
};
export const ReportsDesktopDark: Story = {
  args: Reports.args,
  globals: { ...desktop, theme: 'dark' },
};
/** A case opened inside an opened run (ADR-0092 §1). */
export const ReportAnswer: Story = {
  ...Reports,
  args: {
    ...Reports.args,
    openRun: { ...REPORT_RUNS[0]!, photos: ANSWER_CASES, report: '|' },
  },
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByRole('button', {
      name: /^checkin:wait-spike-ru/,
    });
    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  },
};
export const ReportAnswerDark: Story = {
  ...ReportAnswer,
  globals: { theme: 'dark' },
};
/** A tight row puts its badge and chevron under the name, which is not squeezed letter by letter. */
export const ReportAnswer320LargeText: Story = {
  ...ReportAnswer,
  globals: { locale: 'ru' },
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, screenSides, largestText],
  play: async (context) => {
    await ReportAnswer.play!(context);
    for (const id of document.querySelectorAll('.report-cases__id')) {
      const line = id.parentElement!.getBoundingClientRect().width;
      const room = Math.min(
        line,
        8 * parseFloat(getComputedStyle(id).fontSize),
      );
      await expect(id.getBoundingClientRect().width).toBeGreaterThanOrEqual(
        room - 0.5,
      );
    }
    await expect(pastBox(document.body, '.report-cases__head')).toEqual([]);
    await expect(pastWindow(document.body, '.report-cases *')).toEqual([]);
    // «Очистить всё» beside the title keeps its words whole (OCT-1560).
    await checkWords(
      document.body,
      '.compare__head > *, .compare .button',
      '.compare, .compare__card, .compare .button',
    );
  },
};
/** The photos are on their way. */
export const Loading: Story = { args: { openId: 6, openRun: null } };
export const LoadingDark: Story = { ...Loading, globals: { theme: 'dark' } };

/** OCT-1504: «Clear all» goes under the title, time and tokens wrap inside the card. */
export const Opened320LargeText: Story = {
  ...Opened,
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, screenSides, largestText],
  play: () =>
    checkWords(
      document.body,
      '.compare__head > *, .compare__num, .compare .button',
      '.compare, .compare__card, .compare .button',
    ),
};
/** OCT-1521: long names are cut, the calories and the accuracy never. */
export const Answers320LargeText: Story = {
  ...Opened320LargeText,
  args: { openId: 6, openRun: { ...opened, photos: ANSWER_PHOTOS } },
  play: () =>
    checkWords(
      document.body,
      '.test-photos__kcal',
      '.compare, .compare__card',
      () =>
        expect(clippedTexts(document.body, '.test-photos__kcal')).toEqual([]),
    ),
};
export const Answers320LargeTextDark: Story = {
  ...Answers320LargeText,
  globals: { theme: 'dark' },
};

/** OCT-1560: the block in a 1024 px window beside the menu. */
const beside = (Story: () => ReactNode) => (
  <div style={{ maxWidth: 696 }}>{Story()}</div>
);
/** 80 characters, and a word of 40 without a break. */
const LONG_NAMES = [
  'qwen/qwen3-vl-235b-a22b-instruct-2026-12-31-preview-extended-context-quantized-8',
  'visionlanguagemodelwithoutanybreakpoints',
];
const longNames = (runs: AiTestRunSummary[]) =>
  runs.map((r, i) => ({ ...r, model: LONG_NAMES[i] ?? r.model }));
/** On a desktop the table with the default text size, cards with a larger one; nothing past the card. */
const checkBeside = () =>
  checkWords(
    document.body,
    '.compare__num, .compare .button',
    '.compare, .compare__card, .compare .button',
    async (size) => {
      const head = document.querySelector('.compare__row--head')!;
      await expect({ size, head: getComputedStyle(head).display }).toEqual({
        size,
        head: size === '100%' && innerWidth >= 1024 ? 'grid' : 'none',
      });
    },
  );
export const DesktopLargeText: Story = {
  args: {
    runs: longNames(RUNS),
    openId: 6,
    openRun: { ...opened, photos: ANSWER_PHOTOS },
  },
  globals: desktop,
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, beside, screenSides, largestText],
  play: checkBeside,
};
export const DesktopLargeTextDark: Story = {
  ...DesktopLargeText,
  globals: { ...desktop, theme: 'dark' },
};
export const ReportsDesktopLargeText: Story = {
  ...DesktopLargeText,
  args: { ...ReportAnswer.args, runs: longNames(REPORT_RUNS) },
  play: async (context) => {
    await ReportAnswer.play!(context);
    await checkBeside();
  },
};
export const ReportsDesktopLargeTextDark: Story = {
  ...ReportsDesktopLargeText,
  globals: { ...desktop, theme: 'dark' },
};
