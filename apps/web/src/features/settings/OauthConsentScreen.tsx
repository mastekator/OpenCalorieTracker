import { useEffect, useRef, useState } from 'react';
import { CircleAlert, Eye, Flame, Lock, Pencil } from 'lucide-react';
import {
  oauthAuthorizeQuerySchema,
  type OauthAuthorizeQuery,
} from '@oct/shared';
import type { ClientErrorCode } from '../../api/client';
import { getOauthClient, sendConsent } from '../../api/oauth';
import { useSession } from '../../app/SessionContext';
import { useDb, useProfile, useSettings } from '../../data/DataContext';
import { patchSettings, settingsError } from '../../data/outbox';
import { useT } from '../../i18n';
import { codeOf } from '../admin/useAdminList';
import { useToday } from '../diary/useToday';
import { Badge } from '../../ui/Badge/Badge';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { Mark } from '../../ui/Mark/Mark';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { useToast } from '../../ui/Toast/Toast';
import { bottomBar } from '../../ui/Toast/bottomBar';
import { mcpModules } from './McpScreen';
import '../../app/LoginScreen.css';
import './OauthConsentScreen.css';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; code: ClientErrorCode }
  | { kind: 'ready'; name: string }
  | { kind: 'back'; name: string };

/** Errors that mean the link itself is no good: the page never redirects then (RFC 6749 §4.1.2.1). */
const BAD_LINK: ClientErrorCode[] = ['validation_failed', 'not_found'];

const hostOf = (uri: string) => (URL.canParse(uri) ? new URL(uri).host : uri);

/**
 * OCT-1019 §1–2: /oauth/authorize — the client's name, what it gets, Allow / Deny (ADR-0063 §4).
 * The server already checked the query and forbids framing this page.
 */
export function OauthConsentScreen({
  search,
  redirect = (url) => location.assign(url),
}: {
  search: string;
  /** Leaves for the client; stories and tests stay on the page. */
  redirect?: (url: string) => void;
}) {
  const { t } = useT();
  const db = useDb();
  const toast = useToast();
  const online = useOnline();
  const settings = useSettings();
  const email = useSession().user?.email ?? '';
  const birthDate = useProfile()?.profile?.birthDate ?? null;
  const today = useToday();
  const parsed = oauthAuthorizeQuerySchema.safeParse(
    Object.fromEntries(new URLSearchParams(search)),
  );
  const query: OauthAuthorizeQuery | null = parsed.success ? parsed.data : null;
  const [state, setState] = useState<State>(
    query ? { kind: 'loading' } : { kind: 'error', code: 'validation_failed' },
  );
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const load = () => {
    if (!query) return;
    setState({ kind: 'loading' });
    getOauthClient(query).then(
      ({ clientName }) => setState({ kind: 'ready', name: clientName }),
      (e) => setState({ kind: 'error', code: codeOf(e) }),
    );
  };
  useEffect(load, [search]);
  useEffect(() => {
    if (state.kind === 'ready') titleRef.current?.focus();
  }, [state.kind]);

  if (state.kind === 'loading' || !settings) return null;
  if (state.kind === 'error') {
    const open = (
      <Button variant="tonal" onClick={() => location.assign('/')}>
        {t('oauth.open')}
      </Button>
    );
    if (
      BAD_LINK.includes(state.code) ||
      state.code === 'integrations_disabled'
    ) {
      const key = state.code === 'integrations_disabled' ? 'blocked' : 'bad';
      return (
        <ScreenState
          icon={key === 'bad' ? <CircleAlert /> : <Lock />}
          tone="warning"
          title={t(`oauth.${key}`)}
          action={open}
          role="alert"
        >
          {t(`oauth.${key}_sub`)}
        </ScreenState>
      );
    }
    return (
      <ScreenState
        icon={<CircleAlert />}
        tone="danger"
        title={t(`errors.${state.code}`)}
        action={
          <Button variant="tonal" onClick={load}>
            {t('common.retry')}
          </Button>
        }
        role="alert"
      />
    );
  }
  const name = state.name;
  if (state.kind === 'back')
    return (
      <ScreenState
        icon={<span className="button__spinner" />}
        title={t('oauth.back', { name })}
        role="status"
      >
        {t('oauth.back_sub')}
      </ScreenState>
    );

  const mcpOff = !settings.mcpEnabled;
  const write = !!settings.mcpWrite;
  const modules = mcpModules(settings, birthDate, today).filter(
    (m) => m !== 'diet',
  );

  async function answer(approve: boolean) {
    if (busy || !query) return;
    setBusy(true);
    try {
      if (approve) {
        if (mcpOff) await patchSettings(db, { mcpEnabled: true });
        // A switch still queued from an earlier try counts too: /mcp refuses tokens while it's off.
        const failed = await settingsError(db, ['mcpEnabled']);
        if (failed) {
          toast({ text: t(`errors.${failed}`) });
          return;
        }
      }
      const { redirect: to } = await sendConsent(query, approve);
      setState({ kind: 'back', name });
      redirect(to);
    } catch (e) {
      const code = codeOf(e);
      if (BAD_LINK.includes(code) || code === 'integrations_disabled')
        setState({ kind: 'error', code });
      else toast({ text: t(`errors.${code}`) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="consent">
      <header className="login__header">
        <Mark className="login__mark" />
        <p className="login__app">{t('common.appName')}</p>
      </header>
      <div className="consent__body">
        <h1 ref={titleRef} tabIndex={-1} className="consent__title">
          {t('oauth.title', { name })}
        </h1>
        <p className="consent__self">{t('oauth.self')}</p>
        {mcpOff && <Banner>{t('oauth.mcp_off')}</Banner>}
        <List
          title={t('oauth.gets')}
          action={
            <Badge tone={write ? 'ok' : 'neutral'}>
              {t(`integr.tokens.scope_${write ? 'write' : 'read'}`)}
            </Badge>
          }
        >
          <ListRow
            icon={<Eye />}
            chevron={false}
            description={modules
              .map((m) => t(`integr.mcp.mod.${m}`))
              .join(', ')}
          >
            {t('oauth.read')}
          </ListRow>
          {write ? (
            <ListRow
              icon={<Pencil />}
              chevron={false}
              description={t('oauth.write_sub')}
            >
              {t('oauth.write')}
            </ListRow>
          ) : (
            <ListRow
              icon={<Lock />}
              chevron={false}
              description={t('oauth.no_write_sub')}
            >
              {t('oauth.no_write')}
            </ListRow>
          )}
          {settings.mcpDiet && (
            <ListRow
              icon={<Flame />}
              chevron={false}
              description={t('oauth.diet_sub')}
            >
              {t('oauth.diet')}
            </ListRow>
          )}
        </List>
        <List>
          <ListRow chevron={false} description={email}>
            {t('oauth.account')}
          </ListRow>
          {/* The one fact here the client can't make up: where the answer goes. */}
          <ListRow chevron={false} description={hostOf(query!.redirect_uri)}>
            {t('oauth.returns')}
          </ListRow>
        </List>
        <Banner tone="warning">{t('oauth.warn')}</Banner>
        <p className="list__footer">{t('oauth.note')}</p>
      </div>
      <div className="consent__foot" ref={bottomBar}>
        {!online && <p className="consent__offline">{t('oauth.offline')}</p>}
        <Button
          loading={busy}
          disabled={!online}
          onClick={() => void answer(true)}
        >
          {t(mcpOff ? 'oauth.allow_on' : 'oauth.allow')}
        </Button>
        <Button
          variant="plain"
          disabled={!online || busy}
          onClick={() => void answer(false)}
        >
          {t('oauth.deny')}
        </Button>
      </div>
    </div>
  );
}
