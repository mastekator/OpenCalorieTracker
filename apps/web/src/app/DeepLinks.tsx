import { useEffect, useRef } from 'react';
import { useLocation, useSearch } from 'wouter';
import { ApiError } from '../api/client';
import { useSignOut } from '../features/settings/useSignOut';
import { useT } from '../i18n';
import { HEALTH_PATH } from '../features/settings/IntegrationsScreen';
import { seedE2eHealth } from '../native/e2eHealth';
import { listenDeepLinks } from '../native/links';
import { serverUrl } from '../native/server';
import { ConfirmDialog } from '../ui/ConfirmDialog/ConfirmDialog';
import { useToast } from '../ui/Toast/Toast';
import { askLeave } from './LeaveGuard';
import { useSession } from './SessionContext';

/**
 * The app's links and the «Camera» shortcut (ADR-0048 §8) as routes: signed in, `/?capture` (the
 * camera) or `/?connect=` (ConnectLink); signed out, the address screen and never the camera.
 */
export function DeepLinks() {
  const { user } = useSession();
  const signedIn = useRef(!!user);
  signedIn.current = !!user;
  const [, navigate] = useLocation();
  useEffect(
    () =>
      listenDeepLinks((link) => {
        // No trace where the plugin refuses (a release build): no toast, no other screen.
        if (link.kind === 'e2eHealth')
          return void seedE2eHealth(link.seed).then(
            (done) => done && signedIn.current && navigate(HEALTH_PATH),
          );
        const url = link.kind === 'connect' ? encodeURIComponent(link.url) : '';
        if (signedIn.current)
          askLeave(() =>
            navigate(url ? `/?connect=${url}` : '/?capture', { replace: true }),
          );
        else navigate(url ? `/login?url=${url}` : '/login', { replace: true });
      }),
    [],
  );
  return null;
}

/**
 * `connect?url=` while signed in: one server at a time (AC-3.5). The same one opens Today; another
 * asks to sign out first, with the unsent warning of «Sign out» (AC-5.2).
 */
export function ConnectLink() {
  const { t } = useT();
  const toast = useToast();
  const { logout } = useSession();
  const [, navigate] = useLocation();
  const next = new URLSearchParams(useSearch()).get('connect');
  const { confirm, queued, setSignOut, startSignOut, unsentWarning } =
    useSignOut();
  useEffect(() => {
    if (!next) return;
    if (next === serverUrl()) navigate('/', { replace: true });
    else void startSignOut();
  }, [next]);

  const stay = () => {
    setSignOut(null);
    navigate('/', { replace: true });
  };
  const connect = async () => {
    try {
      await logout({ stay: true });
    } catch (err) {
      setSignOut(null);
      toast({
        text: t(`errors.${err instanceof ApiError ? err.code : 'internal'}`),
      });
      return;
    }
    navigate(`/login?url=${encodeURIComponent(next!)}`, { replace: true });
  };

  return (
    <ConfirmDialog
      open={!!next && confirm !== null}
      title={t('connect.switch.title')}
      body={[
        t('connect.switch.body', {
          current: serverUrl() ?? '',
          next: next ?? '',
        }),
        unsentWarning(),
      ]
        .filter(Boolean)
        .join(' ')}
      confirmLabel={
        queued > 0 ? t('logout.confirm.queue_ok') : t('connect.switch.ok')
      }
      stack={queued > 0}
      onConfirm={() => void connect()}
      onCancel={stay}
    />
  );
}
