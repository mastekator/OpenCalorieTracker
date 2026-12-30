import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import type { AiTestRun } from '@oct/shared';
import {
  brokenShortWords,
  checkWords,
  clippedTexts,
  largestText,
  providerText,
  screenSides,
} from '../../../.storybook/largeText';
import {
  ANSWER_PHOTOS,
  RUNNING_PHOTOS,
  STOPPED_PHOTOS,
  TEST_PHOTOS,
} from '../TestPhotoList/fixtures';
import {
  REPORT_CASES,
  RUNNING_CASES,
  STOPPED_CASES,
} from '../ReportCaseList/fixtures';
import { useT } from '../../i18n';
import { Segment } from '../Segment/Segment';
import { ModelTestCard } from './ModelTestCard';

const ROW =
  '| google | gemini-3.5-flash-lite | 5/6 | 2026-11-18 | 3.5 s/photo; OCT v0.2.0, prompt 3 |';
const done: AiTestRun = {
  id: 1,
  provider: 'google',
  model: 'gemini-3.5-flash-lite',
  status: 'done',
  stopReason: null,
  appVersion: '0.2.0',
  promptVersion: 3,
  kind: 'photos',
  testSet: 2,
  currentSet: 2,
  startedAt: Date.UTC(2026, 10, 18),
  finishedAt: Date.UTC(2026, 10, 18),
  inputTokens: 12000,
  outputTokens: 1200,
  costUsd: null,
  passed: 4,
  total: 6,
  msPerPhoto: 3500,
  photos: TEST_PHOTOS,
  modelsMdRow: ROW,
  report: ROW,
};

/** «Model test» block on «AI provider», OCT-248 §4. */
const meta = {
  title: 'UI/ModelTestCard',
  component: ModelTestCard,
  args: {
    run: null,
    photoCount: 17,
    targetProvider: 'Google',
    target: 'gemini-3.5-flash-lite',
    onStart: fn(),
    onStop: fn(),
    onCopy: fn(),
  },
  decorators: [(Story) => <div style={{ maxWidth: 400 }}>{Story()}</div>],
} satisfies Meta<typeof ModelTestCard>;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };

/** Before the first run: what will be tested and the button. */
export const Idle: Story = {};
export const IdleDark: Story = { ...dark };
/** The form changed: the draft is tested as it is. */
export const Unsaved: Story = { args: { targetNote: 'not saved' } };
export const UnsavedDark: Story = { ...Unsaved, ...dark };
/** 3.3 Settings from .env: the target row opens «Another model for the test». */
export const Env: Story = {
  args: { targetNote: 'current, from .env', onTarget: fn() },
};
export const EnvDark: Story = { ...Env, ...dark };
/** 4.2 Photo 4 of 6 with «Stop». */
export const Running: Story = {
  args: {
    run: {
      ...done,
      status: 'running',
      finishedAt: null,
      photos: RUNNING_PHOTOS,
    },
  },
};
export const RunningDark: Story = { ...Running, ...dark };
/** 4.3 Result with both copy buttons. */
export const Done: Story = { args: { run: done } };
export const DoneDark: Story = { ...Done, ...dark };
/** ADR-0089 §3: how many photos the provider failed; a bad answer is not one of them. */
export const ProviderFailures: Story = {
  args: { run: { ...done, passed: 2, total: 4, photos: ANSWER_PHOTOS } },
};
export const ProviderFailuresDark: Story = { ...ProviderFailures, ...dark };
export const ProviderFailuresRu: Story = {
  ...ProviderFailures,
  globals: { locale: 'ru' },
};
/** OpenRouter: the cost instead of a dash. */
export const WithCost: Story = {
  args: { run: { ...done, provider: 'openrouter', costUsd: 0.011 } },
};
export const WithCostDark: Story = { ...WithCost, ...dark };
/** 4.5 Stopped by a bad key: no copy buttons. */
export const Stopped: Story = {
  args: {
    run: {
      ...done,
      status: 'stopped',
      stopReason: 'auth_error',
      passed: 0,
      photos: STOPPED_PHOTOS,
      modelsMdRow: undefined,
      report: undefined,
    },
  },
};
export const StoppedDark: Story = { ...Stopped, ...dark };
/** 4.6 Interrupted by a restart: «Run again». */
export const Interrupted: Story = {
  args: {
    run: {
      ...done,
      status: 'interrupted',
      modelsMdRow: undefined,
      report: undefined,
    },
  },
};
export const InterruptedDark: Story = { ...Interrupted, ...dark };
/** The start request is on its way. */
export const Starting: Story = { args: { starting: true } };
export const StartingDark: Story = { ...Starting, ...dark };

/** OCT-779 2.4: with a saved fallback, «Testing» gets Main / Fallback / Other. */
function TargetPicker() {
  const { t } = useT();
  return (
    <Segment
      label={t('ai.test.target')}
      options={[
        { value: 'primary', label: t('ai.test.target_main') },
        { value: 'fallback', label: t('ai.test.target_fallback') },
        { value: 'other', label: t('ai.test.target_other') },
      ]}
      value="fallback"
      onChange={fn()}
    />
  );
}
export const FallbackTarget: Story = {
  args: {
    targetProvider: 'OpenAI',
    target: 'gpt-4.1-mini',
    picker: <TargetPicker />,
  },
};
export const FallbackTargetDark: Story = { ...FallbackTarget, ...dark };

/** ADR-0059 §5: «Photos | Reports» above everything; locked while a run goes on. */
function KindPicker({ disabled = false }: { disabled?: boolean }) {
  const { t } = useT();
  return (
    <Segment
      label={t('ai.test.kind')}
      options={[
        { value: 'photos', label: t('ai.test.kind_photo') },
        { value: 'report', label: t('ai.test.kind_report') },
      ]}
      value="report"
      onChange={fn()}
      disabled={disabled}
    />
  );
}
const reportDone: AiTestRun = {
  ...done,
  kind: 'report',
  model: 'gemini-3.8-pro',
  passed: 4,
  total: 7,
  msPerPhoto: 14000,
  photos: REPORT_CASES,
  modelsMdRow: undefined,
};
const reports = {
  kind: 'report' as const,
  photoCount: 7,
  kindPicker: <KindPicker />,
  targetProvider: undefined,
  target: 'gemini-3.8-pro',
};
/** Reports, idle: the draft's model for reports. */
export const ReportIdle: Story = { args: reports };
export const ReportIdleDark: Story = { ...ReportIdle, ...dark };
export const ReportIdleRu: Story = { ...ReportIdle, globals: { locale: 'ru' } };
/** The server could not read the report cases: only the switch back to photos. */
export const NoCases: Story = { args: { ...reports, photoCount: 0 } };
export const NoCasesDark: Story = { ...NoCases, ...dark };
/** «Same as photos» and not saved. */
export const ReportSame: Story = {
  args: {
    ...reports,
    target: 'gemini-3.5-flash-lite',
    targetNote: 'same as photos\u00a0· not saved',
  },
};
export const ReportSameDark: Story = { ...ReportSame, ...dark };
/** «Report 3 of 7», the switch locked. */
export const ReportRunning: Story = {
  args: {
    ...reports,
    kindPicker: <KindPicker disabled />,
    run: {
      ...reportDone,
      status: 'running',
      photos: RUNNING_CASES,
      report: undefined,
    },
  },
};
export const ReportRunningDark: Story = { ...ReportRunning, ...dark };
/** Cases with the server's problem lines; «Copy full report» without the MODELS.md row. */
export const ReportDone: Story = { args: { ...reports, run: reportDone } };
export const ReportDoneDark: Story = { ...ReportDone, ...dark };
export const ReportDoneRu: Story = { ...ReportDone, globals: { locale: 'ru' } };
/** Stopped on the quota; a 40-character case id wraps at 320 px. */
export const ReportStopped: Story = {
  args: {
    ...reports,
    run: {
      ...reportDone,
      status: 'stopped',
      stopReason: 'quota_exceeded',
      passed: 1,
      photos: STOPPED_CASES,
      report: undefined,
    },
  },
  decorators: [(Story) => <div style={{ maxWidth: 320 }}>{Story()}</div>],
};
export const ReportStoppedDark: Story = { ...ReportStopped, ...dark };

/** OCT-1504: «Stop» goes under the count, the copy buttons stay inside; e2e/stories.spec.ts runs both in RU and EN. */
export const Running320LargeText: Story = {
  args: {
    run: {
      ...Running.args!.run!,
      // «Фото 26 из 26», the longest count.
      photos: Array.from({ length: 26 }, (_, i) => ({
        ...TEST_PHOTOS[0]!,
        file: `photo-${i + 1}.jpg`,
        result: i < 25 ? 'ok' : 'pending',
      })),
    },
  },
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, screenSides, largestText],
  play: () =>
    checkWords(
      document.body,
      '.model-test__count, .model-test .button',
      '.model-test, .model-test .button',
    ),
};
export const Done320LargeText: Story = {
  ...Running320LargeText,
  args: Done.args,
  play: () =>
    checkWords(
      document.body,
      `.model-test__actions .button, .test-photos__name,
       .test-photos__name + .test-photos__line, .test-photos__got > b, .test-photos__why > span`,
      '.model-test, .model-test .button',
    ),
};

/** OCT-1521: names of 80 characters and a word of 40 are cut, the calories and the accuracy never. */
export const Answers320LargeText: Story = {
  ...Running320LargeText,
  args: ProviderFailures.args,
  play: () =>
    checkWords(document.body, '.test-photos__kcal', '.model-test', () =>
      expect(clippedTexts(document.body, '.test-photos__kcal')).toEqual([]),
    ),
};
export const Answers320LargeTextDark: Story = {
  ...Answers320LargeText,
  ...dark,
};

/** The start button on phones from 320 to 390 px: its words are whole, and only a card narrower than
    «Протестировать» may break them. */
const checkStart = async () => {
  await waitFor(() =>
    expect(document.querySelector('.model-test')).not.toBeNull(),
  );
  const card = document.querySelector<HTMLElement>('.model-test')!;
  const button = card.querySelector<HTMLElement>(':scope > .button')!;
  for (const phone of [320, 344, 360, 375, 390]) {
    card.style.maxWidth = `${phone - 40}px`;
    await checkWords(
      document.body,
      '.model-test__head h2',
      '.model-test, .model-test > .button',
      async (size) => {
        if (size === '200%' && card.offsetWidth < 304) return;
        await expect({
          phone,
          size,
          broken: brokenShortWords(
            button,
            button.getBoundingClientRect().width,
          ),
        }).toEqual({
          phone,
          size,
          broken: [],
        });
        // WebKit hyphenates a word that fits on the next line.
        await expect(getComputedStyle(button).hyphens).toBe('manual');
      },
    );
  }
};
export const Start320LargeText: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [providerText, screenSides, largestText],
  play: checkStart,
};
export const ReportStart320LargeText: Story = {
  ...Start320LargeText,
  args: reports,
};
