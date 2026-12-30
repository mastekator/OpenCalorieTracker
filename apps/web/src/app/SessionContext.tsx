import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useSearch } from 'wouter';
import { meResponseSchema, type MeResponse } from '@oct/shared';
import {
  ApiError,
  apiWithin,
  getCopyOwner,
  LOGOUT_PATH,
  ME_PATH,
  setAccountChangedHandler,
  setCopyOwner,
  setUnauthenticatedHandler,
  SLOW_TIMEOUT_MS,
} from '../api/client';
import { z } from 'zod';
import {
  clearLocal,
  currentServer,
  getLastUser,
  LAST_USER_KEY,
  pendingOf,
  readOfflineUser,
  sameUser,
  setLastUser,
} from '../data/user';
import { useT } from '../i18n';
import { ConfirmDialog } from '../ui/ConfirmDialog/ConfirmDialog';
import { NATIVE } from '../native/flag';
import {
  confirmSignIn,
  forgetToken,
  isSignInUnconfirmed,
  serverUrl,
} from '../native/server';
import { BootState } from './BootState';
import { isPublicPath, loginHref } from './next';

type Session = {
  /** null: not signed in. */
  user: MeResponse | null;
  /** Re-reads the session, e.g. after a passkey change. */
  refresh: () => Promise<void>;
  /** After a sign-in or sign-up: forgets an offline sign-out, then re-reads. */
  signedIn: () => Promise<void>;
  /**
   * Ends the session, removes the user's local data and goes to sign-in (4.6).
   * `stay`: keeps the current page, e.g. an invite link for the next user (2.5).
   */
  logout: (opts?: { stay?: boolean }) => Promise<void>;
};

/**
 * Signed out offline: the httpOnly session cookie is still there, so the next
 * start ends it on the server before /me lets the user back in.
 */
export const SIGNED_OUT_KEY = 'oct.signedOut';

// The app's Bearer goes only once the server has ended the session, else the offline retry has none.
const endSession = (timeoutMs: number, signal?: AbortSignal) =>
  apiWithin(timeoutMs, LOGOUT_PATH, z.unknown(), signal, 'POST').then(
    forgetToken,
  );

const isNetwork = (err: unknown) =>
  err instanceof ApiError && (err.status === 0 || err.status >= 500);

/** Exported for stories that render signed-in screens without a server. */
export const SessionContext = createContext<Session | null>(null);

function rememberUser(me: MeResponse) {
  setLastUser(me);
  void navigator.storage?.persist?.().catch(() => {});
}

/** Another account signed in while the previous one still has unsent changes (3.8). */
type Switch = {
  me: MeResponse;
  last: { id: number; email: string };
  count: number;
};

/** The last user's local copy, when there is one to start from without a network (E-8.10). */
const offlineUser = () => readOfflineUser().catch(() => null);

/**
 * A hanging /me on a weak network ends as a network error, not an endless boot (OCT-553).
 * With no local copy to open instead, the next tries wait for SLOW_TIMEOUT_MS (OCT-1395).
 */
export const ME_TIMEOUT_MS = 4000;

/**
 * Loads GET /api/auth/me; children render once it is known whether the user is signed in.
 * The last user starts from the local copy at once; /me checks the session in the background.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeResponse | null | undefined>();
  const [error, setError] = useState<ApiError | null>(null);
  const [switching, setSwitching] = useState<Switch | null>(null);
  const { t } = useT();
  const [path, navigate] = useLocation();
  const search = useSearch();
  // The same user again keeps the object, else DataProvider would reopen the database.
  const show = useCallback((me: MeResponse) => {
    setCopyOwner(me.id);
    setUser((prev) =>
      prev && JSON.stringify(prev) === JSON.stringify(me) ? prev : me,
    );
  }, []);
  const signOutHere = useCallback(() => {
    setCopyOwner(undefined);
    setUser(null);
  }, []);

  // A new check cancels the previous one: whatever that one learns later is out of date.
  const attempt = useRef<AbortController>(undefined);
  const check = useCallback(
    async (timeoutMs: number) => {
      attempt.current?.abort();
      attempt.current = new AbortController();
      const { signal } = attempt.current;
      // The app without a server address is signed out: sign-in opens the address screen (ADR-0048).
      if (NATIVE && !serverUrl()) {
        signOutHere();
        setError(null);
        return;
      }
      try {
        if (localStorage.getItem(SIGNED_OUT_KEY)) {
          await endSession(timeoutMs, signal);
          localStorage.removeItem(SIGNED_OUT_KEY);
          if (signal.aborted) return;
        }
        const me = await apiWithin(
          timeoutMs,
          ME_PATH,
          meResponseSchema,
          signal,
        );
        if (signal.aborted) return;
        const last = getLastUser();
        // Another user on this device, or the same id on another server: the previous one's local data goes first (AC-2.7).
        if (last && !sameUser(last, me.id)) {
          const count = await pendingOf(last.id).catch(() => 0);
          if (signal.aborted) return;
          if (count > 0) {
            // Nothing of the new user is written locally until the user decides. The copy's owner stays:
            // requests of the previous user's screens may still be on their way out.
            setSwitching({ me, last, count });
            setUser(null);
            setError(null);
            return;
          }
          await clearLocal(last.id);
          if (signal.aborted) return;
        }
        // Also writes the server into a record saved before it was kept.
        if (last?.id !== me.id || last.server !== currentServer())
          rememberUser(me);
        confirmSignIn();
        // The previous user is back, or the switch was confirmed in another tab.
        setSwitching(null);
        show(me);
        setError(null);
      } catch (err) {
        if (signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOutHere();
          setError(null);
          return;
        }
        if (isNetwork(err) && localStorage.getItem(SIGNED_OUT_KEY)) {
          signOutHere();
          setError(null);
          return;
        }
        // No network, or the server behind a proxy is down (502/503): the local copy still opens.
        if (isNetwork(err)) {
          const local = await offlineUser();
          if (signal.aborted) return;
          if (local) {
            show(local);
            setError(null);
            return;
          }
        }
        setError(err instanceof ApiError ? err : new ApiError(0, 'internal'));
        // Straight after a sign-in in the app: the error screen with a retry, not the sign-in screen.
        if (isSignInUnconfirmed()) setUser(undefined);
      }
    },
    [show, signOutHere],
  );
  const refresh = useCallback(() => check(ME_TIMEOUT_MS), [check]);

  // A /me is on its way: a batch of refused requests asks once.
  const checking = useRef(false);
  useEffect(() => {
    let closed = false;
    checking.current = true;
    void (async () => {
      if (!localStorage.getItem(SIGNED_OUT_KEY)) {
        const local = await offlineUser();
        if (closed) return;
        if (local) show(local);
      }
      await refresh();
    })().finally(() => (checking.current = false));
    return () => {
      closed = true;
      attempt.current?.abort();
    };
  }, [refresh, show]);

  // Another account signed in in the next tab: found out by a refused request (ADR-0076), or told by
  // that tab once it has made the switch.
  useEffect(() => {
    const recheck = () => {
      if (checking.current) return;
      checking.current = true;
      void refresh().finally(() => (checking.current = false));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LAST_USER_KEY && e.newValue && getCopyOwner() !== undefined)
        recheck();
    };
    setAccountChangedHandler(recheck);
    window.addEventListener('storage', onStorage);
    return () => {
      setAccountChangedHandler(() => {});
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  const autoRetry = useCallback(() => void check(SLOW_TIMEOUT_MS), [check]);
  const retry = useCallback(() => {
    setError(null);
    autoRetry();
  }, [autoRetry]);

  // Session expired mid-use: back to sign-in, then return here (AC-5.3).
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      if (isPublicPath(path)) return;
      navigate(loginHref(search ? `${path}?${search}` : path, true), {
        replace: true,
      });
      signOutHere();
    });
    return () => setUnauthenticatedHandler(() => {});
  }, [path, search, navigate, signOutHere]);

  async function confirmSwitch({ me, last }: Switch) {
    await clearLocal(last.id);
    rememberUser(me);
    confirmSignIn();
    setSwitching(null);
    show(me);
  }

  const signedIn = useCallback(async () => {
    // Else the next start would end the new session.
    localStorage.removeItem(SIGNED_OUT_KEY);
    // The form shows no error for this /me, so a slow server gets its time.
    await check(SLOW_TIMEOUT_MS);
  }, [check]);

  const logout = useCallback(
    async ({ stay = false }: { stay?: boolean } = {}) => {
      try {
        await endSession(SLOW_TIMEOUT_MS);
      } catch (err) {
        if (!isNetwork(err)) throw err;
        localStorage.setItem(SIGNED_OUT_KEY, '1');
      }
      if (user) await clearLocal(user.id);
      signOutHere();
      if (!stay) navigate('/login', { replace: true });
    },
    [user, navigate, signOutHere],
  );

  async function cancelSwitch() {
    await endSession(SLOW_TIMEOUT_MS).catch(() => {});
    setCopyOwner(undefined);
    setSwitching(null);
  }

  if (user === undefined)
    return <BootState error={error} onRetry={retry} onAutoRetry={autoRetry} />;
  return (
    <SessionContext value={{ user, refresh, signedIn, logout }}>
      {children}
      <ConfirmDialog
        open={!!switching}
        title={t('switch_user.title')}
        body={
          switching
            ? t('switch_user.body', {
                count: switching.count,
                email: switching.last.email,
              })
            : undefined
        }
        confirmLabel={t('switch_user.ok')}
        onConfirm={() => switching && void confirmSwitch(switching)}
        onCancel={() => void cancelSwitch()}
      />
    </SessionContext>
  );
}

/** The signed-in user's id; undefined outside the provider (screen tests, stories). */
export const useUserId = () => useContext(SessionContext)?.user?.id;

/** The signed-in user's own name; undefined when there is none or it is blank. */
export const useUserName = () =>
  useContext(SessionContext)?.user?.name?.trim() || undefined;

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside SessionProvider');
  return session;
}
