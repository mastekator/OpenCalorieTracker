import { useEffect, useRef, useState } from 'react';
import { Info, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import {
  checkinFingerprint,
  CHECKIN_EXPLAIN_WEEK_LIMIT,
  type CheckinText,
  type WeekCheckin,
} from '@oct/shared';
import { explainCheckin, getExplanation } from '../../api/checkin';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { useSession } from '../../app/SessionContext';
import { glueNumbers } from './glueNumbers';
import { extraGoesOut, hasConsent, readConsents } from '../../data/aiConsents';
import {
  saveExplanation,
  useAiStatus,
  useCheckinExplanation,
  useDb,
  useSettings,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { Skeleton } from '../../ui/Skeleton/Skeleton';
import { useAiConsent } from '../ai/AiConsent';
import './CheckinExplain.css';

/** As the period report polls its pending text. */
const POLL_MS = 2000;

export type ExplainState =
  | {
      kind: 'ask';
      withWeight: boolean;
      withActivity: boolean;
      onAsk: () => void;
    }
  | { kind: 'wait' }
  /** `quota`: the provider's limit. No `onRetry`: the week's limit is used up. */
  | { kind: 'error'; quota?: boolean; onRetry?: () => void }
  | {
      kind: 'text';
      text: CheckinText;
      /** «{date} · Text: provider, model»; null when the row has no answerer. */
      meta: string | null;
      stale: null | 'refresh' | 'offline' | 'limit';
      onRefresh: () => void;
    };

/** The «In words» card under the check-in's conclusion (OCT-923): every state of the AI explanation. */
export function ExplainNote({ state }: { state: ExplainState }) {
  const { t } = useT();
  const line = (icon: React.ReactNode, text: string) => (
    <p className="ain__line">
      {icon}
      <span>{text}</span>
    </p>
  );
  let body: React.ReactNode;
  if (state.kind === 'ask')
    body = (
      <>
        <p className="ain__lead">{t('checkin.ai.ask_lead')}</p>
        <Button variant="tonal" small onClick={state.onAsk}>
          <Sparkles aria-hidden="true" className="ain__icon" />
          {t('checkin.ai.ask')}
        </Button>
        {line(
          <Info aria-hidden="true" />,
          t(
            state.withWeight
              ? state.withActivity
                ? 'checkin.ai.sent_activity'
                : 'checkin.ai.sent'
              : state.withActivity
                ? 'checkin.ai.sent_no_weight_activity'
                : 'checkin.ai.sent_no_weight',
          ),
        )}
      </>
    );
  else if (state.kind === 'wait')
    body = (
      <>
        <div className="ain__wait" aria-hidden="true">
          {['100%', '92%', '96%', '58%'].map((w) => (
            <Skeleton
              key={w}
              width={w}
              height="var(--space-3)"
              radius="var(--radius-full)"
            />
          ))}
        </div>
        <p className="ain__meta" aria-hidden="true">
          {t('checkin.ai.loading')}
        </p>
      </>
    );
  else if (state.kind === 'error')
    body = (
      <div className="ain__err">
        <span>
          {t(state.quota ? 'errors.ai_quota_exceeded' : 'checkin.ai.error')}
        </span>
        {state.onRetry && (
          <Button variant="plain" small onClick={state.onRetry}>
            {t('checkin.ai.retry')}
          </Button>
        )}
      </div>
    );
  else
    body = (
      <>
        <div className="ain__txt">
          <p>{glueNumbers(state.text.happened)}</p>
          <p>{glueNumbers(state.text.toTry)}</p>
        </div>
        {state.meta && <p className="ain__meta">{state.meta}</p>}
        {state.stale === 'refresh' ? (
          <div className="ain__bar">
            {line(<Info aria-hidden="true" />, t('checkin.ai.stale'))}
            <Button variant="plain" small onClick={state.onRefresh}>
              <RefreshCw aria-hidden="true" className="ain__icon" />
              {t('checkin.ai.refresh')}
            </Button>
          </div>
        ) : state.stale === 'offline' ? (
          line(<WifiOff aria-hidden="true" />, t('checkin.ai.stale_offline'))
        ) : (
          state.stale === 'limit' &&
          line(<Info aria-hidden="true" />, t('checkin.ai.stale_limit'))
        )}
      </>
    );
  return (
    <section
      className="ain"
      aria-label={t('checkin.ai.aria')}
      aria-busy={state.kind === 'wait' || undefined}
    >
      <p className="ain__cap">
        <Sparkles aria-hidden="true" />
        <span>{t('checkin.ai.title')}</span>
      </p>
      {body}
      {/* Polite: VoiceOver hears that the text is there, not the whole text. */}
      <p className="sr-only" role="status">
        {state.kind === 'wait'
          ? t('checkin.ai.loading')
          : state.kind === 'text'
            ? t('checkin.ai.ready')
            : ''}
      </p>
    </section>
  );
}

/**
 * The explanation from the local copy (ADR-0058 §8): asked once a week on opening when the
 * setting is on, by the button when off; polled while pending. Null: no block, no requests.
 */
export function CheckinExplain({
  c,
  today,
  normKcal,
  online,
}: {
  c: WeekCheckin;
  today: string;
  normKcal: number | null;
  online: boolean;
}) {
  const { t, locale } = useT();
  const db = useDb();
  const { status } = useAiStatus(false);
  const settings = useSettings();
  const row = useCheckinExplanation();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const withConsent = useAiConsent();
  const userId = useSession().user?.id;
  const [declined, setDeclined] = useState(false);
  // Opening the check-in is no AI action: without the server AI's consent it waits for «Explain».
  const consents = userId ? readConsents(userId) : null;
  const server = consents?.server;
  const askFirst =
    declined ||
    (!!userId &&
      !!server &&
      !server.local &&
      !hasConsent(userId, server.providerKey));
  // One automatic request per opening; a failed one waits for «Try again».
  const asked = useRef(false);
  // A row of another week is no row for this check-in (E-9).
  const mine = row?.week === c.from ? row : null;
  const pending = mine?.status === 'pending';
  // The same remembered choice as the period report (ADR-0058 §3).
  const useProfile =
    settings?.reportWeight !== false && settings?.reportProfile !== false;
  const withActivity = settings?.reportActivity !== false;
  const shown =
    !!status &&
    status.recognition !== 'not_configured' &&
    normKcal !== null &&
    c.week.daysWithMeals >= 3 &&
    error !== 'checkin_too_few_days' &&
    error !== 'invalid_period';
  const auto = settings?.checkinExplainEnabled !== false;

  const explain = async (refresh: boolean) => {
    asked.current = true;
    setSending(true);
    setError(null);
    try {
      const r = await withConsent(
        'report',
        () =>
          explainCheckin({
            week: c.from,
            today,
            useProfile,
            locale,
            ...(refresh && { refresh }),
          }),
        // Named on the first consent, but never asked about alone here (AC-7.3).
        withActivity ? { data: 'activity', ask: false } : undefined,
      );
      await saveExplanation(db, r);
      setDeclined(false);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'internal';
      // «Not now» on the consent sheet: back to «Explain», no error.
      if (code === 'ai_consent_required') setDeclined(true);
      else setError(code);
    }
    setSending(false);
  };

  useEffect(() => {
    if (
      shown &&
      auto &&
      !askFirst &&
      online &&
      settings &&
      row !== undefined &&
      !mine
    )
      if (!asked.current) void explain(false);
  }, [shown, auto, askFirst, online, settings, row, mine]);

  useEffect(() => {
    if (!pending || !online) return;
    const ctrl = new AbortController();
    const id = setInterval(
      () =>
        void getExplanation(ctrl.signal).then(
          (r) => saveExplanation(db, r),
          () => {}, // the next tick asks again
        ),
      POLL_MS,
    );
    return () => {
      ctrl.abort();
      clearInterval(id);
    };
  }, [db, pending, online]);

  if (!shown || !settings || row === undefined) return null;
  const limit =
    (mine?.calls ?? 0) >= CHECKIN_EXPLAIN_WEEK_LIMIT ||
    error === 'checkin_explain_limit';
  const text =
    mine?.text && (mine.status === 'ready' || !online)
      ? ({
          kind: 'text',
          text: mine.text,
          meta:
            mine.provider && mine.model
              ? t('checkin.ai.meta', {
                  provider: mine.provider,
                  model: mine.model,
                  date: new Intl.DateTimeFormat(locale, {
                    day: 'numeric',
                    month: 'short',
                  }).format(mine.updatedAt),
                })
              : null,
          stale:
            checkinFingerprint(c) === mine.fingerprint
              ? null
              : !online
                ? 'offline'
                : limit
                  ? 'limit'
                  : 'refresh',
          onRefresh: () => void explain(true),
        } as const)
      : null;
  let state: ExplainState | null;
  if (!online) state = text;
  else if (sending || pending) state = { kind: 'wait' };
  else if (error || mine?.status === 'failed')
    state = {
      kind: 'error',
      // Without «Try again» «try later» would mislead: the week's calls are gone.
      quota: !limit && (error ?? mine?.error) === 'ai_quota_exceeded',
      onRetry: limit ? undefined : () => void explain(!!mine),
    };
  else if (text) state = text;
  else if (!auto || askFirst)
    state = {
      kind: 'ask',
      withWeight: useProfile,
      withActivity:
        withActivity && !!c.activity && extraGoesOut(consents, 'activity'),
      onAsk: () => void explain(false),
    };
  else state = { kind: 'wait' }; // the automatic request starts in this commit
  return state && <ExplainNote state={state} />;
}
