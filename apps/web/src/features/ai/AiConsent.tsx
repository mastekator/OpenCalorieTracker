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
  bodyToAsk,
  fallbackToAsk,
  readConsents,
  refreshConsents,
  setConsentBody,
  type FallbackModel,
} from '../../data/aiConsents';
import { readDeviceAi } from '../../data/deviceAi';
import {
  ConsentSheet,
  type ConsentWhat,
} from '../../ui/ConsentSheet/ConsentSheet';

type WithConsent = <T>(
  what: ConsentWhat,
  call: () => Promise<T>,
  /** Only the goal chat: it also asks about body composition (ADR-0071 §2). */
  goalChat?: { hasFat: boolean },
) => Promise<T>;

/** Without the provider (stories, screen tests) a call runs as is. */
const Context = createContext<WithConsent>((_, call) => call());

/**
 * Wraps one AI call (ADR-0031 §3): on 403 ai_consent_required asks the user, and after «Allow»
 * stores the consent and repeats the call once. «Not now» rethrows the 403, so every screen
 * goes on as after any other AI error.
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
  /** Body composition is asked about too ('with') or alone ('only'), for both models. */
  body?: 'with' | 'only';
  answer: (allowed: boolean) => void;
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
 * The first consent from the goal chat (ADR-0071 §2) names body composition and every model not
 * asked about it. null: the plain sheet, when one of them refused or the consents did not load.
 */
async function firstWithBody(
  userId: number,
  providerKey: string,
): Promise<Pick<Ask, 'fallback' | 'body'> | null> {
  const fresh = await refreshConsents(userId).catch(() => null);
  if (!fresh) return null;
  const isMain = fresh.server?.providerKey === providerKey;
  const fb = isMain ? fresh.fallback : null;
  const bodyOf = (key?: string) =>
    fresh.consents.find((c) => c.providerKey === key)?.body;
  if (bodyOf(providerKey) === false) return null;
  if (!fb || fb.local || fb.providerKey === providerKey)
    return { fallback: null, body: 'with' };
  if (bodyOf(fb.providerKey) === false) return null;
  return { fallback: bodyOf(fb.providerKey) ? null : fb, body: 'with' };
}

/** One sheet for the whole app: calls that hit the 403 together wait for the same answer. */
export function AiConsentProvider({ children }: { children: ReactNode }) {
  const userId = useSession().user?.id;
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<boolean> | null>(null);
  const fallbackPending = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    if (userId && navigator.onLine)
      void refreshConsents(userId).catch(() => {});
  }, [userId]);

  const withConsent = useCallback<WithConsent>(
    async (what, call, goalChat) => {
      // AI off on this device (ADR-0031 §6): nothing leaves it, every screen reads it as «no AI».
      if (!readDeviceAi(userId)) throw new ApiError(409, 'ai_not_configured');
      const copy = userId ? readConsents(userId) : null;
      const fb = fallbackToAsk(copy, true);
      if (fb && fb.provider in AI_PROVIDERS && !fallbackDeclined) {
        const main = copy!.server!;
        fallbackPending.current ??= new Promise<boolean>((resolve) =>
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
        goalChat?.hasFat &&
        !bodyPostponed &&
        bodyToAsk(readConsents(userId)).length
      ) {
        // The copy may be stale: «Allow» must not bring back a consent revoked on another device.
        const [main, spare] = bodyToAsk(
          await refreshConsents(userId).catch(() => null),
        );
        if (main && main.provider in AI_PROVIDERS) {
          // Any answer goes on with the action: the server decides what the model gets.
          await new Promise<boolean>((resolve) =>
            setAsk({
              details: asDetails(main),
              what,
              fallback: spare,
              body: 'only',
              answer: resolve,
            }),
          );
          setAsk(null);
        }
      }
      try {
        return await call();
      } catch (err) {
        const details = err instanceof ApiError && consentDetails(err);
        if (!details) throw err;
        pending.current ??= (async () => {
          const first =
            userId && goalChat
              ? await firstWithBody(userId, details.providerKey)
              : null;
          return new Promise<boolean>((resolve) =>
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

  const post = async (providerKey: string, body?: boolean) => {
    await api('/api/ai/consents', z.unknown(), {
      method: 'POST',
      body: { providerKey, body },
    });
    if (!userId) return;
    // A refusal only changes an existing consent, here as on the server.
    if (body !== false) addConsent(userId, providerKey);
    if (body !== undefined) setConsentBody(userId, providerKey, body);
  };

  /** Body composition alone: the same answer for every provider named on the sheet. */
  async function answerBody({ details, fallback, answer }: Ask, body: boolean) {
    setBusy(true);
    for (const m of [details, fallback])
      if (m)
        await post(m.providerKey, body).catch(() => {
          bodyPostponed = true;
        });
    setBusy(false);
    answer(body);
  }

  function close({ body, answer }: Ask) {
    // The answer is already being stored: closing does not change it.
    if (body && busy) return;
    if (body === 'only') bodyPostponed = true;
    answer(false);
  }

  async function allow(asked: Ask) {
    if (asked.body === 'only') return answerBody(asked, true);
    const { details, fallback, answer } = asked;
    const body = asked.body && true;
    setBusy(true);
    try {
      await post(details.providerKey, body);
    } catch {
      // Not stored: the action ends as after «Not now» rather than asking again.
      setBusy(false);
      return answer(false);
    }
    // The fallback's consent is a bonus: failing it neither stops the action nor alarms.
    if (fallback) await post(fallback.providerKey, body).catch(() => {});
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
          body={ask.body}
          busy={busy}
          onAllow={() => void allow(ask)}
          onClose={() => close(ask)}
          onSkip={
            ask.body === 'only' ? () => void answerBody(ask, false) : undefined
          }
        />
      )}
    </Context>
  );
}
