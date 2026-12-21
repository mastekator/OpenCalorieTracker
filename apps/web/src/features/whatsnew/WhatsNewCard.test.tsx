import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { markWhatsNewSeen, shouldShowWhatsNew } from './seen';
import { TodayWhatsNew } from './WhatsNewCard';
import { WHATS_NEW_PATH } from './WhatsNewScreen';

const NAME = `Updated to\u00a0${__APP_VERSION__}`;

beforeEach(() => markWhatsNewSeen('0'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function renderCard() {
  const loc = memoryLocation({ path: '/', record: true });
  await renderLoaded(
    <I18nProvider>
      <Router hook={loc.hook}>
        <TodayWhatsNew />
      </Router>
    </I18nProvider>,
  );
  return loc;
}

describe('TodayWhatsNew (OCT-1195)', () => {
  it('a tap opens «What’s new» and marks the version seen', async () => {
    const loc = await renderCard();
    fireEvent.click(await screen.findByRole('region', { name: NAME }));
    expect(loc.history.at(-1)).toBe(WHATS_NEW_PATH);
    expect(shouldShowWhatsNew(__APP_VERSION__, false)).toBe(false);
  });

  it('✕ hides it and marks the version seen', async () => {
    const loc = await renderCard();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Dismiss what’s new' }),
    );
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
    expect(loc.history).toEqual(['/']);
    expect(shouldShowWhatsNew(__APP_VERSION__, false)).toBe(false);
  });

  it('shows nothing once seen', async () => {
    markWhatsNewSeen(__APP_VERSION__);
    await renderCard();
    expect(screen.queryByRole('region')).toBeNull();
  });
});
