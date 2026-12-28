import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Info, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import {
  checkinActivity,
  checkinSendsWeight,
  checkinFingerprint,
  CHECKIN_EXPLAIN_WEEK_LIMIT,
  type CheckinText,
  type Profile,
  type WeekCheckin,
} from '@oct/shared';
import { explainCheckin, getExplanation } from '../../api/checkin';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { useSession } from '../../app/SessionContext';
import { glueNumbers } from './glueNumbers';
import { sentKey } from './sentKey';
import {
  extraGoesOut,
  extraToAsk,
  hasConsent,
  readConsents,
  refreshConsents,
} from '../../data/aiConsents';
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
import { restore } from '../../ui/useModalDialog';
import { useAiConsent } from '../ai/AiConsent';
import './CheckinExplain.css';

/** As the period report polls its pending text. */
const POLL_MS = 2000;

export type ExplainState =
  | {
      kind: 'ask';
      withProfile: boolean;
      withWeight: boolean;
      withActivity: boolean;
      onAsk: () => void;
    }
  | { kind: 'wait' }
  /** `quota`: the provider's limit. No `onRetry`: the week's limit is used up. */
  | { kind: 'error'; quota?: boolean; onRetry?: () => void }
  | {
      kind: 'text';
      /** With `move` the step under «Activity» is not shown: it would repeat it (AC-4.12). */
      text: CheckinText;
      /** «{date} · Text: provider, model»; null when the row has no answerer. */
      meta: string | null;
      stale: null | 'refresh' | 'offline' | 'limit';
      onRefresh: () => void;
      /** Written without the activity that may go now: `add` offers it, `next` promises it. */
      activity?: null | 'add' | 'next';
      onAddActivity?: () => void;
    };

/** The «In words» card under the check-in's conclusion (OCT-923): every state of the AI explanation. */
export function ExplainNote({ state }: { state: ExplainState }) {
  const { t } = useT();
  const ref = useRef<HTMLElement>(null);
  // Read while rendering: by the time an effect runs, the focused button is gone and focus is on <body>.
  const held = !!ref.current?.contains(document.activeElement);
  // After every render: «Include activity» goes away without a change of `kind` (OCT-1381).
  useLayoutEffect(() => {
    if (held && ref.current && document.activeElement === document.body)
      restore(ref.current, true);
  });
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
          t(sentKey(state.withWeight, state.withActivity, state.withProfile)),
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
          {state.text.move && <p>{glueNumbers(state.text.move)}</p>}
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
        {state.activity === 'add' ? (
          <div className="ain__bar">
            {line(<Info aria-hidden="true" />, t('checkin.ai.act_none'))}
            <Button variant="plain" small onClick={state.onAddActivity}>
              {t('checkin.ai.act_add')}
            </Button>
          </div>
        ) : (
          state.activity === 'next' &&
          line(<Info aria-hidden="true" />, t('checkin.ai.act_next'))
        )}
      </>
    );
  return (
    <section
      ref={ref}
      tabIndex={-1}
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
export function useCheckinExplain({
  c,
  today,
  sex,
  normKcal,
  online,
}: {
  c: WeekCheckin;
  today: string;
  sex: Profile['sex'];
  normKcal: number | null;
  online: boolean;
}): ExplainState | null {
  const { t, locale } = useT();
  const db = useDb();
  const { status } = useAiStatus();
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
  // No copy yet, as on a new device: whether to ask is unknown, so nothing is sent by itself.
  const noCopy = !!userId && !consents;
  const [consentsTried, setConsentsTried] = useState(false);
  const askFirst =
    declined ||
    noCopy ||
    (!!userId &&
      !!server &&
      !server.local &&
      !hasConsent(userId, server.providerKey));
  // One automatic request per opening; a failed one waits for «Try again».
  const asked = useRef(false);
  const adding = useRef(false);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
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

  useEffect(() => {
    if (!shown || !noCopy || !online) return;
    let live = true;
    const done = () => {
      if (!live) return;
      setConsentsTried(true);
      rerender(); // the consents are read while rendering
    };
    refreshConsents(userId).then(done, done);
    return () => {
      live = false;
    };
  }, [shown, noCopy, online, userId]);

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

  /** «Include activity»: a week's call is spent only when the activity really goes out. */
  const addActivity = async () => {
    if (!userId || adding.current) return;
    adding.current = true;
    try {
      await withConsent('report', async () => {}, {
        data: 'activity',
        ask: true,
      });
      // The answer may be a no, not stored, or already given on another device.
      if (extraGoesOut(await refreshConsents(userId), 'activity'))
        await explain(true);
    } catch {
      // Closed unanswered or no network: nothing changes.
    }
    adding.current = false;
    rerender(); // the consents are read while rendering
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
  const stale =
    !mine || checkinFingerprint(c, mine.useActivity) === mine.fingerprint
      ? null
      : !online
        ? 'offline'
        : limit
          ? 'limit'
          : 'refresh';
  const canUpdate = online && !limit;
  let activity: 'add' | 'next' | null = null;
  if (
    mine?.useActivity === false &&
    withActivity &&
    // Only whether it may go matters here, so the days themselves are not read.
    checkinActivity(c, { energy: [], profile: { sex }, today, useProfile })
  ) {
    if (extraGoesOut(consents, 'activity'))
      // «Update» brings the activity too.
      activity = !canUpdate ? 'next' : stale ? null : 'add';
    else if (canUpdate && extraToAsk(consents, 'activity').length)
      activity = 'add';
  }
  const text =
    mine?.text && (mine.status === 'ready' || !online)
      ? ({
          kind: 'text',
          text: {
            ...mine.text,
            // Old advice next to new numbers would mislead: the app's own step is shown instead.
            move: !stale && c.activity?.step ? mine.text.move : null,
          },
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
          stale,
          onRefresh: () => void explain(true),
          activity,
          onAddActivity: () => void addActivity(),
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
  // The button or the skeleton would only flash until the consents are known.
  else if (auto && noCopy && !consentsTried) state = null;
  else if (!auto || askFirst)
    state = {
      kind: 'ask',
      withProfile: useProfile,
      withWeight: checkinSendsWeight(c, useProfile),
      withActivity:
        withActivity &&
        !!c.activity &&
        // Unknown: naming it needlessly beats staying silent about it.
        (noCopy || extraGoesOut(consents, 'activity')),
      onAsk: () => void explain(false),
    };
  else state = { kind: 'wait' }; // the automatic request starts in this commit
  return state;
}
