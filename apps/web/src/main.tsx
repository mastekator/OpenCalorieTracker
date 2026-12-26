import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './ui/keyboard';
import { App } from './app/App';
import { initWhatsNewSeen } from './features/whatsnew/seen';
import { ErrorBoundary } from './app/ErrorBoundary';
import { listenInstallPrompt } from './app/install';
import { startUpdates } from './app/update';
import { listenBack } from './native/back';
import { NATIVE } from './native/flag';
import { loadToken } from './native/server';
import { followTextSize } from './native/textSize';

// Before anyone signs in: the mark tells an update from a fresh install (ADR-0067 §3).
initWhatsNewSeen();
startUpdates();
listenInstallPrompt();
// Unsent changes live in IndexedDB: the OS must not clear the app's (ADR-0048 §5).
if (NATIVE) void navigator.storage?.persist?.().catch(() => {});
if (NATIVE) followTextSize();
void listenBack();
// iOS pans the visual viewport over the keyboard and fixed elements pan with it: the status bar
// strip (layout.css) follows the visible top (OCT-1066).
const viewport = NATIVE ? window.visualViewport : null;
const followViewport = () =>
  document.documentElement.style.setProperty(
    '--viewport-top',
    `${viewport!.offsetTop}px`,
  );
viewport?.addEventListener('scroll', followViewport);
viewport?.addEventListener('resize', followViewport);

// The demo's server opens (and seeds) first: photo URLs must be ready for the first render (ADR-0043 §3).
// Inline, not DEMO from demo/flag: Rollup drops a dead dynamic import only when the test is in place.
const ready =
  import.meta.env.MODE === 'demo'
    ? Promise.all([
        // A failed start still gets the bar: «Reset» is the way out.
        import('./demo/server').then((m) => m.startDemo()).catch(() => {}),
        import('./demo/DemoTop'),
      ]).then(([, m]) => <m.DemoTop />)
    : // The app's session comes from the secure storage before /me is asked (ADR-0048 §3).
      NATIVE
      ? loadToken().then(() => undefined)
      : Promise.resolve(undefined);

// A failed start still renders: the app shows its error states instead of a blank page.
void ready
  .catch(() => undefined)
  .then((top) =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <ErrorBoundary root>
          <App top={top} />
        </ErrorBoundary>
      </StrictMode>,
    ),
  );
