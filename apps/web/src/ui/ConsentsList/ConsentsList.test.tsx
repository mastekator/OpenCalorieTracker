import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AiConsentsResponse } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ConsentsList } from './ConsentsList';

const google = {
  providerKey: 'google',
  provider: 'google' as const,
  host: null,
  local: false,
};
const openai = {
  ...google,
  providerKey: 'openai',
  provider: 'openai' as const,
};

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

// The description of the row for the google consent.
async function googleRow(props: Omit<AiConsentsResponse, 'consents'>) {
  render(
    <I18nProvider>
      <ConsentsList
        consents={[{ providerKey: 'google', grantedAt: Date.UTC(2026, 0, 5) }]}
        onRevoke={() => {}}
        onExtra={() => {}}
        {...props}
      />
    </I18nProvider>,
  );
  return (await screen.findByText(/since/)).textContent;
}

it('behind an own key with the switch on, the server row says it is the backup (OCT-844)', async () => {
  expect(
    await googleRow({
      server: { ...openai, source: 'own_key' },
      fallback: google,
    }),
  ).toMatch(/^Server AI when yours is down\u00a0· since/);
});

it('behind an own key with the switch off, the row stays «Through the server»', async () => {
  expect(
    await googleRow({
      server: { ...openai, source: 'own_key' },
      fallback: null,
    }),
  ).toMatch(/^Through the server\u00a0· since/);
});

it('the server’s own fallback model stays «Fallback, through the server»', async () => {
  expect(
    await googleRow({
      server: { ...openai, source: 'server' },
      fallback: google,
    }),
  ).toMatch(/^Fallback, through the server\u00a0· since/);
});
