import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { AccountSettings, AiStatus, MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { CheckinExplainSetting } from './CheckinExplainSetting';

const USER = { id: 12, units: 'metric' } as MeResponse;
const AI = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Google Gemini',
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
} satisfies AiStatus;

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/sync'))
        return Response.json({
          rev: 3,
          more: false,
          meals: [],
          deletedMealClientIds: [],
        });
      throw new TypeError('no server in this test');
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

const mount = async (ai: AiStatus | null) => {
  const db = await openUserDb(USER.id);
  await db.put('kv', 3, 'rev');
  await db.put('kv', { locale: 'en' } as AccountSettings, 'settings');
  if (ai) await db.put('kv', ai, 'aiStatus');
  db.close();
  render(
    <I18nProvider>
      <SessionContext
        value={{
          user: USER,
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <DataProvider user={USER}>
          <CheckinExplainSetting />
          <p>loaded</p>
        </DataProvider>
      </SessionContext>
    </I18nProvider>,
  );
};
const stored = async () => {
  const db = await openUserDb(USER.id);
  const s = (await db.get('kv', 'settings')) as AccountSettings;
  db.close();
  return s;
};

describe('CheckinExplainSetting (OCT-1128)', () => {
  it('on by default; turning it off is stored and changes the hint', async () => {
    await mount(AI);
    const sw = await screen.findByRole('switch', {
      name: 'AI explanation in the weekly check-in',
    });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('Once a week');
    fireEvent.click(sw);
    await waitFor(async () =>
      expect((await stored()).checkinExplainEnabled).toBe(false),
    );
    expect(await screen.findByText(/Off: the check-in shows/)).toBeTruthy();
  });

  it('hidden without AI', async () => {
    await mount({ ...AI, recognition: 'not_configured' });
    await screen.findByText('loaded');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('nothing outside the local copy (the AI screen’s own stories)', () => {
    render(
      <I18nProvider>
        <CheckinExplainSetting />
      </I18nProvider>,
    );
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
