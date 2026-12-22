import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Server } from 'lucide-react';
import { nativeTokenResponseSchema, type ConfigResponse } from '@oct/shared';
import type { AuthSessionPlugin, ProbeError } from '@oct/auth-session';
import { api } from '../api/client';
import { useT } from '../i18n';
import {
  checkServer,
  isLanAddress,
  normalizeAddress,
  pkce,
} from '../native/connect';
import {
  markSignInUnconfirmed,
  serverUrl,
  setServerUrl,
  setToken,
} from '../native/server';
import { Banner } from '../ui/Banner/Banner';
import { Button } from '../ui/Button/Button';
import { Field } from '../ui/Field/Field';
import { Mark } from '../ui/Mark/Mark';
import './LoginScreen.css';

/** How to set up a server: the self-hosting guide. */
export const SETUP_GUIDE_URL =
  'https://github.com/mastekator/OpenCalorieTracker/blob/main/docs/SELF_HOSTING.md';

type Problem =
  | ProbeError
  | 'not_oct'
  | 'old_app'
  | 'https'
  | { kind: 'old_server'; v: string; min: string };

type Props = {
  plugin: Pick<AuthSessionPlugin, 'probe' | 'start' | 'setToken'>;
  /** After the session is saved: the app asks /me and opens Today. */
  onSignedIn: () => Promise<void>;
  /** The saved session was rejected (`/login?expired`). */
  expired?: boolean;
  /** From a `connect?url=` link: filled in, checked on «Continue» (ADR-0048 §8). */
  url?: string | null;
};

/** The app's first screen: the server address, its check, then sign-in in the system browser (ADR-0048 §3–4). */
export function ConnectScreen({
  plugin,
  onSignedIn,
  expired = false,
  url,
}: Props) {
  const { t } = useT();
  const saved = serverUrl();
  const [value, setValue] = useState(url ?? saved ?? 'https://');
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [httpWarn, setHttpWarn] = useState(false);
  const [server, setServer] = useState<ConfigResponse | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [failed, setFailed] = useState(false);

  async function check(url: string) {
    setHttpWarn(false);
    setProblem(null);
    setChecking(true);
    try {
      const res = await plugin.probe({ url: `${url}/api/config` });
      if ('error' in res) return setProblem(res.error);
      if (res.status >= 500) return setProblem('down');
      let body: unknown;
      try {
        body = JSON.parse(res.body);
      } catch {
        body = null;
      }
      const result = checkServer(res.status === 200 ? body : null);
      if (result.kind !== 'ok')
        return setProblem(result.kind === 'old_server' ? result : result.kind);
      await setServerUrl(url);
      setServer(result.config);
    } catch {
      setProblem('down');
    } finally {
      setChecking(false);
    }
  }

  // A saved address (after sign-out or an expired session): straight to sign-in once it still answers.
  useEffect(() => {
    if (saved && !url) void check(saved);
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const url = normalizeAddress(value);
    setValue(url);
    if (url.toLowerCase().startsWith('http://')) {
      if (!isLanAddress(url)) {
        setHttpWarn(false);
        return setProblem('https');
      }
      setProblem(null);
      return setHttpWarn(true);
    }
    void check(url);
  }

  async function signIn() {
    const url = serverUrl();
    if (!url) return;
    setFailed(false);
    setSigningIn(true);
    try {
      const { verifier, challenge } = await pkce();
      const res = await plugin.start({
        url: `${url}/native-login?challenge=${challenge}`,
      });
      if ('cancelled' in res) return;
      const { token } = await api(
        '/api/auth/native/token',
        nativeTokenResponseSchema,
        { method: 'POST', body: { code: res.code, verifier } },
      );
      markSignInUnconfirmed();
      setToken(token);
      await plugin.setToken({ token });
      await onSignedIn();
    } catch {
      setFailed(true);
    } finally {
      setSigningIn(false);
    }
  }

  const header = (title: string, lead: string) => (
    <header className="login__header">
      <Mark className="login__mark" />
      <h1 className="login__title">{title}</h1>
      <p className="connect__lead">{lead}</p>
    </header>
  );

  if (server) {
    const url = serverUrl() ?? '';
    return (
      <div className="login">
        {expired
          ? header(
              t('connect.signin.expired_title'),
              t('connect.signin.expired_lead'),
            )
          : header(t('connect.signin.title'), t('connect.signin.lead'))}
        <div
          className="connect__server"
          role="group"
          title={url}
          aria-label={url}
        >
          <Server className="connect__server-icon" aria-hidden="true" />
          <div className="connect__server-text">
            <p className="connect__host">{url.replace(/^https?:\/\//, '')}</p>
            <p className="connect__sub">
              {t('connect.signin.server_sub', { v: server.version })}
            </p>
          </div>
          <Button
            variant="plain"
            onClick={() => {
              setServer(null);
              setFailed(false);
            }}
          >
            {t('connect.signin.change')}
          </Button>
        </div>
        {failed && <Banner tone="danger">{t('connect.signin.failed')}</Banner>}
        <div className="login__body login__body--end">
          <Button loading={signingIn} onClick={() => void signIn()}>
            {t('connect.signin.button')}
            <ExternalLink aria-hidden="true" />
          </Button>
          <p className="login__divider">{t('connect.signin.no_account')}</p>
        </div>
      </div>
    );
  }

  const store = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
    ? 'App Store'
    : 'Google Play';
  const error =
    problem === null
      ? undefined
      : typeof problem === 'object'
        ? t('connect.err.old_server', { v: problem.v, min: problem.min })
        : t(`connect.err.${problem}`, { store });

  return (
    <div className="login">
      {header(t('connect.title'), t('connect.lead'))}
      <form className="login__form connect__form" onSubmit={submit}>
        <Field
          label={t('connect.address')}
          // Text, not url: "food.example.com" without a scheme must pass the form; the keyboard is still for URLs.
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          locked={checking}
          error={error}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setHttpWarn(false);
          }}
        />
        {httpWarn && (
          <Banner
            tone="warning"
            title={t('connect.http.title')}
            actions={
              <Button
                variant="plain"
                onClick={() => void check(normalizeAddress(value))}
              >
                {t('connect.http.anyway')}
              </Button>
            }
          >
            {t('connect.http.body')}
          </Banner>
        )}
        <div className="login__body login__body--end">
          <Button
            type="submit"
            loading={checking}
            disabled={!value.replace(/^https?:\/\//i, '').trim()}
          >
            {checking
              ? t('connect.checking')
              : problem && problem !== 'https'
                ? t('connect.retry')
                : t('connect.continue')}
          </Button>
          <a
            className="connect__link"
            href={SETUP_GUIDE_URL}
            target="_blank"
            rel="noreferrer"
          >
            {t('connect.how_to')}
            <ExternalLink aria-hidden="true" />
          </a>
        </div>
      </form>
    </div>
  );
}
