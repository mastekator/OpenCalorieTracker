import { useState } from 'react';
import { useDb } from '../../data/DataContext';
import { conflictCount, flush, pendingCount } from '../../data/outbox';
import { useT } from '../../i18n';

/**
 * Sign-out's confirm (4.6, 4.7): the queue goes out first, then the confirm says what is still unsent.
 * Unsent ops, and meals waiting for a version choice: those are not sent, so not counted as unsent.
 */
export function useSignOut() {
  const { t } = useT();
  const db = useDb();
  // 'sending': the queue goes out first; then the confirm with what is left.
  const [signOut, setSignOut] = useState<
    'sending' | { queued: number; conflicts: number } | null
  >(null);

  async function startSignOut() {
    if (signOut !== null) return;
    // The whole queue, awards and challenges too: they still go out before the local copy is deleted.
    const toSend = async () =>
      (await db.count('outbox')) - (await conflictCount(db));
    if (navigator.onLine && (await toSend()) > 0) {
      setSignOut('sending');
      await flush(db).catch(() => {});
    }
    const conflicts = await conflictCount(db);
    setSignOut({ queued: (await pendingCount(db)) - conflicts, conflicts });
  }

  const confirm = typeof signOut === 'object' ? signOut : null;
  const queued = confirm?.queued ?? 0;
  // OCT-157 3.3: the version line alone (4.6), or second after the unsent one (4.7).
  function unsentWarning() {
    const n = confirm?.conflicts ?? 0;
    const versions = n > 0 ? t('logout.confirm.conflicts', { count: n }) : '';
    if (queued > 0)
      return [t('logout.confirm.queue', { count: queued }), versions]
        .filter(Boolean)
        .join(' ');
    return versions;
  }
  const signOutBody = () => unsentWarning() || t('logout.confirm.body');

  return {
    signOut,
    setSignOut,
    startSignOut,
    confirm,
    queued,
    unsentWarning,
    signOutBody,
  };
}
