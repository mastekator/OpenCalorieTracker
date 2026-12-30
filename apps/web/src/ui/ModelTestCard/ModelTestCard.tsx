import type { ReactNode } from 'react';
import {
  ChevronRight,
  Copy,
  FlaskConical,
  History,
  Square,
} from 'lucide-react';
import {
  AI_PROVIDERS,
  type AiProviderId,
  type AiTestKind,
  type AiTestRun,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import { ReportCaseList } from '../ReportCaseList/ReportCaseList';
import {
  isProviderFailure,
  TestPhotoList,
} from '../TestPhotoList/TestPhotoList';
import './ModelTestCard.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** The run to show: the one going on, else the latest; null before the first. */
  run: AiTestRun | null;
  /** Photos in the current test set, or report cases for kind report; 0 leaves only the title and the switch. */
  photoCount: number;
  /** What the card tests: photos, or the report cases on the model for reports (ADR-0059 §5). */
  kind?: AiTestKind;
  /** Under the title in every state: the «Photos | Reports» switch. */
  kindPicker?: ReactNode;
  /** Above the target: «Main / Fallback / Other» when a fallback is saved (ADR-0052 §6). */
  picker?: ReactNode;
  /** Before the target: «Google»; none for reports. */
  targetProvider?: string;
  /** The model id a new run tests. */
  target: string;
  /** After the target: «not saved» or «current, from .env». */
  targetNote?: string;
  /** Settings from .env: the target row opens «Another model for the test» (OCT-248 3.3). */
  onTarget?: () => void;
  /** No model in the form yet. */
  disabled?: boolean;
  starting?: boolean;
  onStart: () => void;
  onStop: () => void;
  onCopy: (kind: 'row' | 'report') => void;
};

/** «Model test» on «AI provider» (OCT-248 §4): idle, running, result, stopped, interrupted. */
export function ModelTestCard({
  run,
  photoCount,
  kind = 'photos',
  kindPicker,
  picker,
  targetProvider,
  target,
  targetNote,
  onTarget,
  disabled = false,
  starting = false,
  onStart,
  onStop,
  onCopy,
}: Props) {
  const { t, locale } = useT();
  const providerName = (id: AiProviderId) =>
    AI_PROVIDERS[id].name ?? t('ai.compatible');
  const status = run?.status;
  const report = kind === 'report';
  const targetLabel = t(report ? 'ai.test.report_target' : 'ai.test.target');
  const list = (running = false) =>
    report ? (
      <ReportCaseList key={run!.id} cases={run!.photos} running={running} />
    ) : (
      <TestPhotoList photos={run!.photos} running={running} />
    );

  const targetText = (
    <>
      {targetProvider}
      {targetProvider && target && SEP}
      <span className="model-test__mono">{target}</span>
      {targetNote && `\u00a0· ${targetNote}`}
    </>
  );
  const targetLine = onTarget ? (
    <button
      type="button"
      className="model-test__target model-test__target--button"
      onClick={onTarget}
    >
      <span>
        {t('ai.test.target')}
        <span className="model-test__sub">{targetText}</span>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  ) : report ? (
    <p className="model-test__target">
      {targetLabel}
      <br />
      {targetText}
    </p>
  ) : (
    <p className="model-test__target">
      {targetLabel}: {targetText}
    </p>
  );
  const startButton = (
    variant: 'tonal' | 'plain',
    label = t(report ? 'ai.test.report_start' : 'ai.test.start'),
  ) => (
    <Button
      variant={variant}
      loading={starting}
      disabled={disabled}
      onClick={onStart}
    >
      {!starting && <FlaskConical aria-hidden="true" />}
      {label}
    </Button>
  );

  // The server could not read this set: nothing to run, but the other kind stays in reach.
  if (!photoCount)
    return (
      <section className="model-test">
        <div className="model-test__head">
          <h2>{t('ai.test.title')}</h2>
        </div>
        {kindPicker}
      </section>
    );

  const head = (
    <div className="model-test__head">
      <h2>{t('ai.test.title')}</h2>
      <p>
        {t(report ? 'ai.test.report_body' : 'ai.test.body', {
          count: photoCount,
        })}
      </p>
    </div>
  );

  if (!run || status === 'interrupted')
    return (
      <section className="model-test">
        {head}
        {kindPicker}
        {run && (
          <Banner
            tone="notice"
            icon={<History />}
            title={t('ai.test.interrupted')}
          >
            {t('ai.test.interrupted_body')}
          </Banner>
        )}
        {picker}
        {targetLine}
        {startButton('tonal', run ? t('ai.test.again') : undefined)}
      </section>
    );

  const total = run.photos.length;
  const done = run.photos.filter(
    (p) => p.result !== 'pending' && p.result !== 'not_run',
  ).length;
  const notRun = total - done;

  if (status === 'running') {
    const current = Math.min(done + 1, total);
    return (
      <section className="model-test">
        {head}
        {kindPicker}
        <div className="model-test__progress">
          <span className="model-test__count" aria-live="polite">
            {t(report ? 'ai.test.report_progress' : 'ai.test.progress', {
              current,
              total,
            })}
          </span>
          <Button variant="danger-plain" small onClick={onStop}>
            <Square aria-hidden="true" />
            {t('ai.test.stop')}
          </Button>
        </div>
        <ProgressBar
          value={done}
          max={total}
          label={t(
            report ? 'ai.test.report_progress_label' : 'ai.test.progress_label',
          )}
        />
        <p className="model-test__target">
          {targetLabel}
          {report ? <br /> : ': '}
          {providerName(run.provider)}
          {SEP}
          <span className="model-test__mono">{run.model}</span>
        </p>
        {list(true)}
      </section>
    );
  }

  const tokens = (run.inputTokens ?? 0) + (run.outputTokens ?? 0);
  const metrics = [
    run.msPerPhoto !== null &&
      t(report ? 'ai.test.per_report' : 'ai.test.per_photo', {
        sec: (run.msPerPhoto / 1000).toLocaleString(locale, {
          maximumFractionDigits: 1,
        }),
      }),
    run.costUsd !== null &&
      `≈\u00a0${run.costUsd.toLocaleString(locale, { style: 'currency', currency: 'USD', maximumSignificantDigits: 2 })}`,
    tokens > 0 &&
      t('ai.test.tokens', {
        count: tokens.toLocaleString(locale, {
          notation: 'compact',
          maximumFractionDigits: 1,
        }),
      }),
  ].filter(Boolean);
  if (run.costUsd === null && tokens === 0) metrics.push('—');
  const meta = [
    notRun > 0 && t('ai.test.not_run_count', { count: notRun }),
    providerName(run.provider),
    run.model,
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
      run.startedAt,
    ),
    t('ai.test.versions', { app: run.appVersion, prompt: run.promptVersion }),
  ].filter(Boolean);
  const stopped = status === 'stopped';
  // A report case keeps its error as text: a failure cannot be told from a bad answer.
  const failures = report
    ? 0
    : run.photos.filter((p) => isProviderFailure(p.result)).length;

  return (
    <section className="model-test">
      {head}
      {kindPicker}
      {stopped && (
        <Banner
          tone="warning"
          title={t('ai.test.stopped', {
            reason: t(`ai.test.reason.${run.stopReason ?? 'user'}`),
          })}
        >
          {t(report ? 'ai.test.report_stopped_body' : 'ai.test.stopped_body')}
        </Banner>
      )}
      <div className="model-test__summary">
        <p className="model-test__result">
          <b>
            {t('ai.test.passed', {
              passed: run.passed,
              total: stopped ? done : total,
            })}
          </b>
          <span>{t('ai.test.passed_word')}</span>
        </p>
        <p className="model-test__metrics">{metrics.join(SEP)}</p>
        {failures > 0 && (
          <p className="model-test__meta">
            {t('ai.test.provider_failures', { count: failures })}
          </p>
        )}
        <p className="model-test__meta">{meta.join(SEP)}</p>
      </div>
      {/* Only a complete run makes a report, and a photo one a MODELS.md row (ADR-0019 §1, ADR-0089 §4). */}
      {run.report && (
        <div className="model-test__actions">
          {run.modelsMdRow && (
            <Button variant="tonal" onClick={() => onCopy('row')}>
              {t('ai.test.copy_row')}
            </Button>
          )}
          <Button variant="plain" onClick={() => onCopy('report')}>
            <Copy aria-hidden="true" />
            {t('ai.test.copy_report')}
          </Button>
        </div>
      )}
      {list()}
      {startButton('plain')}
    </section>
  );
}
