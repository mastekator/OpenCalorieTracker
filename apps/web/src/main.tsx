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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary root>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
