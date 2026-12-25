import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { z } from 'zod';
import { AI_PROVIDERS, type AiConsentRequired } from '@oct/shared';
import { api, ApiError } from '../../api/client';
import { useSession } from '../../app/SessionContext';
import {
  addConsent,
  extraToAsk,
  fallbackToAsk,
  readConsents,
  refreshConsents,
  saveExtra,
  setConsentExtra,
  type ExtraData,
  type FallbackModel,
} from '../../data/aiConsents';
import { readDeviceAi } from '../../data/deviceAi';
import {
  ConsentSheet,
  type ConsentWhat,
} from '../../ui/ConsentSheet/ConsentSheet';

/**
 * Data with an answer of its own: body composition in the goal chat (ADR-0071 §2), active calories
 * in the report and the weekly explanation (ADR-0079 §5). The first consent names it; with `ask`
 * those who already allow the provider get a sheet about it alone.
 */
type Extra = { data: ExtraData; ask: boolean };

type WithConsent = <T>(
  what: ConsentWhat,
  call: () => Promise<T>,
  extra?: Extra,
) => Promise<T>;

/** Without the provider (stories, screen tests) a call runs as is. */
const Context = createContext<WithConsent>((_, call) => call());

/**
 * Wraps one AI call (ADR-0031 §3): on 403 ai_consent_required asks the user, and after «Allow»
 * stores the consent and repeats the call once. «Not now» rethrows the 403, so every screen
 * goes on as after any other AI error. Closing the activity sheet unanswered throws the same code:
 * the report is not created and the next try asks again.
 */
export const useAiConsent = () => useContext(Context);

/** The 403 to ask about, with what the sheet needs: an older server may lack the details. */
const consentDetails = (err: ApiError) => {
  const d = err.details as AiConsentRequired | undefined;
  return err.code === 'ai_consent_required' &&
    d?.providerKey &&
    d.provider in AI_PROVIDERS
    ? d
    : null;
};

type Ask = {
  details: AiConsentRequired;
  what: ConsentWhat;
  /** Asked about along with the main model: «Allow» stores both. */
  fallback?: FallbackModel | null;
  /** The main model's name: the sheet asks about the fallback alone (`details`). */
  fallbackOnly?: string;
  /** This data is asked about too ('with') or alone ('only'), for both models. */
  extra?: { data: ExtraData; mode: 'with' | 'only' };
  /** null: the sheet was closed. */
  answer: (allowed: boolean | null) => void;
};

/** «Not now» on the fallback sheet (ADR-0052 §7): kept until the page reloads, never stored. */
let fallbackDeclined = false;
export const resetFallbackDeclined = () => {
  fallbackDeclined = false;
};

/** The body composition sheet was closed or its answer not stored: ask again after a reload. */
let bodyPostponed = false;
export const resetBodyPostponed = () => {
  bodyPostponed = false;
};

const asDetails = (m: FallbackModel): AiConsentRequired => ({
  providerKey: m.providerKey,
  provider: m.provider,
  host: m.host ?? undefined,
  aiSource: 'server',
});

/**
 * The first consent with this data names it and every model not asked about it. null: the plain
 * sheet, when one of them refused or the consents did not load.
 */
async function firstWith(
  data: ExtraData,
  userId: number,
  providerKey: string,
): Promise<Pick<Ask, 'fallback' | 'extra'> | null> {
  const fresh = await refreshConsents(userId).catch(() => null);
  if (!fresh) return null;
  const isMain = fresh.server?.providerKey === providerKey;
  const fb = isMain ? fresh.fallback : null;
  const extra = { data, mode: 'with' } as const;
  const answerOf = (key?: string) =>
    fresh.consents.find((c) => c.providerKey === key)?.[data];
  if (answerOf(providerKey) === false) return null;
  if (!fb || fb.local || fb.providerKey === providerKey)
    return { fallback: null, extra };
  if (answerOf(fb.providerKey) === false) return null;
  return { fallback: answerOf(fb.providerKey) ? null : fb, extra };
}

/** One sheet for the whole app: calls that hit the 403 together wait for the same answer. */
export function AiConsentProvider({ children }: { children: ReactNode }) {
  const userId = useSession().user?.id;
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<boolean | null> | null>(null);
  const fallbackPending = useRef<Promise<boolean | null> | null>(null);

  useEffect(() => {
    if (userId && navigator.onLine)
      void refreshConsents(userId).catch(() => {});
  }, [userId]);

  const withConsent = useCallback<WithConsent>(
    async (what, call, extra) => {
      // AI off on this device (ADR-0031 §6): nothing leaves it, every screen reads it as «no AI».
      if (!readDeviceAi(userId)) throw new ApiError(409, 'ai_not_configured');
      const copy = userId ? readConsents(userId) : null;
      const fb = fallbackToAsk(copy, true);
      if (fb && fb.provider in AI_PROVIDERS && !fallbackDeclined) {
        const main = copy!.server!;
        fallbackPending.current ??= new Promise<boolean | null>((resolve) =>
          setAsk({
            details: asDetails(fb),
            what,
            fallbackOnly:
              AI_PROVIDERS[main.provider].name ?? main.host ?? main.providerKey,
            answer: resolve,
          }),
        ).finally(() => {
          fallbackPending.current = null;
          setAsk(null);
        });
        // Either answer goes on with the action: «Not now» keeps it on the main model only.
        if (!(await fallbackPending.current)) fallbackDeclined = true;
      }
      if (
        userId &&
        extra?.ask &&
        !(extra.data === 'body' && bodyPostponed) &&
        extraToAsk(readConsents(userId), extra.data).length
      ) {
        const { data } = extra;
        // The copy may be stale: «Allow» must not bring back a consent revoked on another device.
        const fresh = await refreshConsents(userId).catch(() => null);
        const [main, spare] = extraToAsk(fresh, data);
        // An older server has no such answer to keep: asking would repeat every time.
        const known =
          data === 'body' || fresh?.consents.some((c) => c[data] !== undefined);
        if (main && known && main.provider in AI_PROVIDERS) {
          // Any answer goes on with the action: the server decides what the model gets.
          const answer = await new Promise<boolean | null>((resolve) =>
            setAsk({
              details: asDetails(main),
              what,
              fallback: spare,
              extra: { data, mode: 'only' },
              answer: resolve,
            }),
          );
          setAsk(null);
          if (answer === null && data === 'activity')
            throw new ApiError(403, 'ai_consent_required');
        }
      }
      try {
        return await call();
      } catch (err) {
        const details = err instanceof ApiError && consentDetails(err);
        if (!details) throw err;
        pending.current ??= (async () => {
          const first =
            userId && extra
              ? await firstWith(extra.data, userId, details.providerKey)
              : null;
          return new Promise<boolean | null>((resolve) =>
            setAsk({
              details,
              what,
              fallback:
                details.providerKey === copy?.server?.providerKey
                  ? fallbackToAsk(copy, false)
                  : null,
              ...first,
              answer: resolve,
            }),
          );
        })().finally(() => {
          pending.current = null;
          setAsk(null);
        });
        if (!(await pending.current)) throw err;
        // Once only: a second 403 (the provider changed meanwhile) goes to the caller as is.
        return call();
      }
    },
    [userId],
  );

  /** The first consent, with a yes to the data named on its sheet. */
  const post = async (providerKey: string, data?: ExtraData) => {
    await api('/api/ai/consents', z.unknown(), {
      method: 'POST',
      body: { providerKey, ...(data && { [data]: true }) },
    });
    if (!userId) return;
    addConsent(userId, providerKey);
    if (data) setConsentExtra(userId, providerKey, data, true);
  };

  /** This data alone: the same answer for every provider named on the sheet. */
  async function answerExtra(asked: Ask, data: ExtraData, allowed: boolean) {
    const { details, fallback, answer } = asked;
    setBusy(true);
    const keys = [details, fallback].flatMap((m) => (m ? [m.providerKey] : []));
    // Not stored: the action goes on without the data, and the question comes back later.
    await saveExtra(userId!, keys, data, allowed).catch(() => {
      if (data === 'body') bodyPostponed = true;
    });
    setBusy(false);
    answer(allowed);
  }

  function close({ extra, answer }: Ask) {
    // The answer is already being stored: closing does not change it.
    if (extra && busy) return;
    if (extra?.mode === 'only' && extra.data === 'body') bodyPostponed = true;
    answer(null);
  }

  async function allow(asked: Ask) {
    const { details, fallback, extra, answer } = asked;
    if (extra?.mode === 'only') return answerExtra(asked, extra.data, true);
    setBusy(true);
    try {
      await post(details.providerKey, extra?.data);
    } catch {
      // Not stored: the action ends as after «Not now» rather than asking again.
      setBusy(false);
      return answer(false);
    }
    // The fallback's consent is a bonus: failing it neither stops the action nor alarms.
    if (fallback) await post(fallback.providerKey, extra?.data).catch(() => {});
    setBusy(false);
    answer(true);
  }

  return (
    <Context value={withConsent}>
      {children}
      {ask && (
        <ConsentSheet
          open
          details={ask.details}
          what={ask.what}
          fallback={ask.fallback}
          fallbackOnly={ask.fallbackOnly}
          {...(ask.extra && { [ask.extra.data]: ask.extra.mode })}
          busy={busy}
          onAllow={() => void allow(ask)}
          onClose={() => close(ask)}
          onSkip={
            ask.extra?.mode === 'only'
              ? () => void answerExtra(ask, ask.extra!.data, false)
              : undefined
          }
        />
      )}
    </Context>
  );
}
