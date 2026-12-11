import type { ReactNode } from 'react';
import { OfflineBar, useOnline } from '../ui/OfflineBar/OfflineBar';

/** Screens outside the app (sign-in, invite, recovery): a centred card from 1024px (OCT-13 §4.1). */
export function AuthLayout({
  children,
  offlineBar = false,
}: {
  children: ReactNode;
  /** Sign-in and the wizard: the «No connection» strip above the page. */
  offlineBar?: boolean;
}) {
  const online = useOnline();
  return (
    <>
      {/* Nothing is saved here, so not «everything is saved on this device» (OCT-13 1.9). */}
      {offlineBar && <OfflineBar variant={online ? null : 'no_network'} />}
      <main className="auth-layout">
        <div className="page auth-layout__card">{children}</div>
      </main>
    </>
  );
}
