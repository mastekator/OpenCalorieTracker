import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { listenInstallPrompt } from './app/install';
import { startUpdates } from './app/update';

startUpdates();
listenInstallPrompt();

// The demo's server opens (and seeds) first: photo URLs must be ready for the first render (ADR-0043 §3).
// Inline, not DEMO from demo/flag: Rollup drops a dead dynamic import only when the test is in place.
const ready =
  import.meta.env.MODE === 'demo'
    ? import('./demo/server').then((m) => m.startDemo())
    : Promise.resolve();

// A failed start still renders: the app shows its error states instead of a blank page.
void ready
  .catch(() => {})
  .then(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <ErrorBoundary root>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    ),
  );
