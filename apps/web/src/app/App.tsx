import type { ReactNode } from 'react';
import { AiConsentProvider } from '../features/ai/AiConsent';
import { I18nProvider } from '../i18n';
import { Splash } from '../ui/Splash/Splash';
import { ToastProvider } from '../ui/Toast/Toast';
import { LeaveGuard } from './LeaveGuard';
import { Routes } from './routes';
import { SessionProvider } from './SessionContext';

/** `top`: the demo bar (demo build only), above every screen. */
export function App({ top }: { top?: ReactNode }) {
  return (
    <I18nProvider>
      <ToastProvider>
        {top}
        <LeaveGuard>
          <SessionProvider>
            <AiConsentProvider>
              <Routes />
            </AiConsentProvider>
          </SessionProvider>
        </LeaveGuard>
      </ToastProvider>
      {/* Once per page load: App never remounts on navigation. */}
      <Splash />
    </I18nProvider>
  );
}
