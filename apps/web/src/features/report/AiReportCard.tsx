import { useId, type ReactNode } from 'react';
import { Lock, RefreshCw, Sparkles } from 'lucide-react';
import type { ReviewText } from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { Skeleton } from '../../ui/Skeleton/Skeleton';
import { Switch } from '../../ui/Switch/Switch';
import './AiReportCard.css';

export type AiCardState =
  /** Before sending (1.2): what goes to the provider and the profile switch. */
  | { kind: 'idle'; useProfile: boolean; onUseProfile: (on: boolean) => void }
  /** Being written (1.4). */
  | { kind: 'busy' }
  /** The provider failed (1.7); `busy`: it answered 429. */
  | { kind: 'error'; busy?: boolean }
  /** No AI set up (1.6). */
  | { kind: 'unavailable' }
  /** The review (2.2); `lowIntake` puts the dictionary's fixed step first (AC-3.5). */
  | {
      kind: 'done';
      /** Null for a v2 text, drawn by the v2 screen (OCT-937). */
      text: ReviewText | null;
      lowIntake: boolean;
      /** «Text: Ollama, llama3.1 · 1 Nov»; null when unknown. */
      by: string | null;
      onRegenerate: () => void;
      regenerateDisabled?: boolean;
    };

/** «What happened and what to try» (OCT-153 1.2–1.7, 2.2). */
export function AiReportCard({ state }: { state: AiCardState }) {
  const { t } = useT();
  const titleId = useId();
  let body: ReactNode;
  switch (state.kind) {
    case 'idle':
      body = (
        <>
          <p className="ai-report__lead">{t('report.ai.lead')}</p>
          <p className="ai-report__note">
            <Lock aria-hidden="true" />
            {t('report.ai.sent_data')}
          </p>
          <div className="ai-report__switch">
            <span aria-hidden="true">{t('report.ai.use_profile')}</span>
            <Switch
              checked={state.useProfile}
              onChange={state.onUseProfile}
              label={t('report.ai.use_profile')}
            />
          </div>
        </>
      );
      break;
    case 'busy':
      body = (
        <>
          <p role="status" className="ai-report__status">
            <span className="button__spinner" aria-hidden="true" />
            {t('report.ai.generating')}
          </p>
          <div className="ai-report__skeleton" aria-hidden="true">
            {['100%', '92%', '96%', '60%'].map((w) => (
              <Skeleton key={w} width={w} height="var(--text-body-lh)" />
            ))}
          </div>
          <p className="ai-report__note">{t('report.ai.hint')}</p>
        </>
      );
      break;
    case 'error':
      body = (
        <Banner tone="danger" title={t('report.error.title')}>
          {t(state.busy ? 'report.error.busy' : 'report.error.body')}
        </Banner>
      );
      break;
    case 'unavailable':
      body = (
        <Banner tone="notice" title={t('report.no_ai.title')}>
          {t('report.no_ai.body')}
        </Banner>
      );
      break;
    case 'done': {
      const { text, lowIntake, by } = state;
      body = (
        <>
          {text && (
            <>
              <h3 className="ai-report__sub">{t('report.ai.happened')}</h3>
              <ul className="ai-report__list">
                {/* `text.weight` lives in the weight card (OCT-749). */}
                {text.happened.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
              <h3 className="ai-report__sub">{t('report.ai.to_try')}</h3>
              <ol className="ai-report__steps">
                {(lowIntake
                  ? [t('report.ai.low_intake'), ...text.toTry]
                  : text.toTry
                ).map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </>
          )}
          <div className="ai-report__foot">
            {by && <p className="ai-report__note">{by}</p>}
            <Button
              variant="plain"
              small
              onClick={state.onRegenerate}
              disabled={state.regenerateDisabled}
            >
              <RefreshCw aria-hidden="true" />
              {t('report.ai.regenerate')}
            </Button>
          </div>
        </>
      );
    }
  }
  return (
    <section
      className="wcard ai-report"
      aria-labelledby={titleId}
      aria-busy={state.kind === 'busy'}
    >
      <h2 id={titleId} className="ai-report__title">
        <Sparkles aria-hidden="true" />
        {t('report.ai.title')}
      </h2>
      {body}
    </section>
  );
}

/**
 * The bottom panel (OCT-153 1E): the reason the action is off, always in words right above it.
 * Phone: pinned above the tab bar; desktop: in the flow.
 */
export function ReportBar({
  reason,
  children,
}: {
  reason?: string | null;
  children?: ReactNode;
}) {
  return (
    <div className="report-bar">
      {reason && <p className="report-bar__reason">{reason}</p>}
      {children}
    </div>
  );
}
