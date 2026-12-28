import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  checkinFingerprint,
  type AccountSettings,
  type AiStatus,
  type CheckinExplainRequest,
  type CheckinExplanation,
  type MeResponse,
  type WeekCheckin,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { setDeviceAi } from '../../data/deviceAi';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AiConsentProvider } from '../ai/AiConsent';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { ExplainNote, useCheckinExplain } from './CheckinExplain';
import {
  CHECKIN_ENERGY,
  CHECKIN_TODAY,
  checkinDays,
  checkinOf,
} from './checkinFixtures';

const USER = { id: 11, units: 'metric' } as MeResponse;
const c = checkinOf();
const AI: AiStatus = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Google Gemini',
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
};
const TEXT = {
  happened: 'You ate close to target.',
  toTry: 'Try lighter dinners.',
};
const row = (o: Partial<CheckinExplanation> = {}): CheckinExplanation => ({
  week: c.from,
  status: 'ready',
  error: null,
  text: TEXT,
  fingerprint: checkinFingerprint(c),
  locale: 'en',
  useProfile: true,
  provider: 'Google Gemini',
  model: 'gemini-2.5-flash',
  calls: 1,
  createdAt: Date.UTC(2026, 10, 23),
  updatedAt: Date.UTC(2026, 10, 23),
  ...o,
});
const SYNC = { rev: 3, more: false, meals: [], deletedMealClientIds: [] };

let posts: CheckinExplainRequest[] = [];
let gets = 0;
let answer: () => Response;
let polled: () => Response;
let consents: unknown;
/** GET /api/ai/status; null: the request fails, so only the stored answer counts. */
let serverAi: AiStatus | null;
/** GET /api/ai/consents answers after this. */
let consentsReady: Promise<unknown>;
const calls = (path: string) =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url, init]) => url === path && init?.method !== 'POST')
    .length;
/** GET /api/ai/consents with `consent: true`: the server AI with no consent yet. */
const NO_CONSENT = {
  consents: [],
  server: {
    providerKey: 'google',
    provider: 'google',
    host: null,
    local: false,
  },
};
const denied = () =>
  Response.json(
    {
      error: {
        code: 'ai_consent_required',
        details: {
          providerKey: 'google',
          provider: 'google',
          aiSource: 'server',
        },
      },
    },
    { status: 403 },
  );

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  posts = [];
  gets = 0;
  answer = () => Response.json(row(), { status: 202 });
  polled = () => Response.json(row());
  consents = { consents: [], server: null };
  serverAi = null;
  consentsReady = Promise.resolve();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/sync')) return Response.json(SYNC);
      if (url === '/api/ai/consents') {
        if (init?.method === 'POST') return new Response(null, { status: 204 });
        await consentsReady;
        return Response.json(consents);
      }
      if (url === '/api/ai/status' && serverAi) return Response.json(serverAi);
      if (url === '/api/checkin/explanation' && init?.method === 'POST') {
        posts.push(JSON.parse(init.body as string) as CheckinExplainRequest);
        return answer();
      }
      if (url === '/api/checkin/explanation') {
        gets++;
        return polled();
      }
      throw new TypeError('no server in this test');
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
  localStorage.removeItem(`oct.aiConsents.${USER.id}`);
});

const mount = async ({
  settings = {},
  ai = AI as AiStatus | null,
  kept = null as CheckinExplanation | null,
  online = true,
  week = c,
  consent = false,
} = {}) => {
  if (consent) consents = NO_CONSENT;
  if (consent)
    localStorage.setItem(
      `oct.aiConsents.${USER.id}`,
      JSON.stringify(NO_CONSENT),
    );
  const db = await openUserDb(USER.id);
  await db.put('kv', 3, 'rev');
  await db.put(
    'kv',
    { locale: 'en', ...settings } as AccountSettings,
    'settings',
  );
  if (ai) await db.put('kv', ai, 'aiStatus');
  if (kept) await db.put('kv', kept, 'checkinExplanation');
  db.close();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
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
          <AiConsentProvider>
            <CheckinExplain c={week} today={CHECKIN_TODAY} normKcal={2400} />
          </AiConsentProvider>
        </DataProvider>
      </SessionContext>
    </I18nProvider>,
  );
};
function CheckinExplain(
  p: Omit<Parameters<typeof useCheckinExplain>[0], 'sex' | 'online'>,
) {
  const state = useCheckinExplain({ ...p, sex: 'male', online: useOnline() });
  return state && <ExplainNote state={state} />;
}
const block = () => screen.queryByRole('region', { name: 'AI explanation' });
// Lets the local reads and a would-be request settle before asserting nothing happened.
const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));

describe('CheckinExplain (OCT-1128)', () => {
  it('setting on: asks once on opening and shows the text with the answerer', async () => {
    await mount();
    expect(await screen.findByText(TEXT.happened)).toBeTruthy();
    expect(posts).toEqual([
      { week: c.from, today: CHECKIN_TODAY, useProfile: true, locale: 'en' },
    ]);
    expect(block()!.textContent).toContain(
      'Text: Google Gemini, gemini-2.5-flash',
    );
    await settle();
    expect(posts).toHaveLength(1);
  });

  it('a second tab: a pending row from sync sends no POST and is polled until ready', async () => {
    await mount({ kept: row({ status: 'pending', text: null }) });
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(block()!.getAttribute('aria-busy')).toBe('true');
    expect(
      await screen.findByText(TEXT.happened, {}, { timeout: 3000 }),
    ).toBeTruthy();
    expect(gets).toBeGreaterThan(0);
    expect(posts).toHaveLength(0);
  });

  it('a row of last week counts as none', async () => {
    await mount({
      kept: row({
        week: '2026-11-09',
        text: { happened: 'Old', toTry: 'Old' },
      }),
    });
    await screen.findByText(TEXT.happened);
    expect(screen.queryByText('Old')).toBeNull();
    expect(posts).toHaveLength(1);
  });

  it('setting off: the button, one tap is one POST', async () => {
    await mount({ settings: { checkinExplainEnabled: false } });
    const ask = await screen.findByRole('button', { name: 'Explain in words' });
    await settle();
    expect(posts).toHaveLength(0);
    fireEvent.click(ask);
    await screen.findByText(TEXT.happened);
    expect(posts).toHaveLength(1);
  });

  it('without «Use my profile» the button says no weight is sent and the request says so', async () => {
    await mount({
      settings: { checkinExplainEnabled: false, reportProfile: false },
    });
    const ask = await screen.findByRole('button', { name: 'Explain in words' });
    expect(block()!.textContent).toContain('no weight');
    fireEvent.click(ask);
    await screen.findByText(TEXT.happened);
    expect(posts[0]!.useProfile).toBe(false);
  });

  it('no weight change in the week: the line says no weight, the profile still goes (OCT-1408)', async () => {
    await mount({
      settings: { checkinExplainEnabled: false },
      week: { ...c, weight: { status: 'insufficient', count: 1 } },
    });
    expect(
      await screen.findByText(
        /dish names, goal, age, sex and height.*no weight/,
      ),
    ).toBeTruthy();
  });

  describe('activity (OCT-1341)', () => {
    const allow = (activity: boolean | null) => {
      consents = {
        ...NO_CONSENT,
        consents: [{ providerKey: 'google', grantedAt: 1, activity }],
      };
      localStorage.setItem(
        `oct.aiConsents.${USER.id}`,
        JSON.stringify(consents),
      );
    };
    const week = {
      ...c,
      activity: {
        level: 'usual',
        days: 7,
        of: 7,
        averageKcal: 300,
        usualKcal: 300,
        usualDays: 28,
        profileKcal: null,
        step: null,
      } as WeekCheckin['activity'],
    };

    it('not asked yet: the explanation comes without a sheet (AC-7.3)', async () => {
      allow(null);
      await mount({ week });
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it.each([
      [true, {}, /dish names, active calories, your weight change/],
      [true, { reportProfile: false }, /dish names and active calories/],
      [false, {}, /dish names, your weight change/],
      [true, { reportActivity: false }, /dish names, your weight change/],
    ])('answer %s, settings %o: the line says it', async (a, off, line) => {
      allow(a);
      await mount({
        week,
        settings: { checkinExplainEnabled: false, ...off },
      });
      expect(await screen.findByText(line)).toBeTruthy();
    });

    it.each([
      [{}, true],
      [{ reportActivity: false }, undefined],
    ])('the first consent, settings %o', async (settings, activity) => {
      let first = true;
      answer = () => {
        if (!first) return Response.json(row(), { status: 202 });
        first = false;
        return denied();
      };
      await mount({ consent: true, settings });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Explain in words' }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
      const sent = vi
        .mocked(fetch)
        .mock.calls.filter(
          ([url, init]) =>
            url === '/api/ai/consents' && init?.method === 'POST',
        );
      expect(sent.map(([, init]) => JSON.parse(init!.body as string))).toEqual([
        { providerKey: 'google', activity },
      ]);
    });
  });

  describe('«Include activity» (OCT-1378)', () => {
    const week = checkinOf({ energy: CHECKIN_ENERGY.dropped });
    const MOVE = 'Add a walk on Wednesday.';
    const withoutIt = (o: Partial<CheckinExplanation> = {}) =>
      row({ useActivity: false, ...o });
    const withIt = (o: Partial<CheckinExplanation> = {}) =>
      row({
        useActivity: true,
        fingerprint: checkinFingerprint(week, true),
        text: { ...TEXT, move: MOVE },
        ...o,
      });
    const consent = (activity: boolean | null) => ({
      ...NO_CONSENT,
      consents: [{ providerKey: 'google', grantedAt: 1, activity }],
    });
    /** The copy on the device and, when it differs, the server's own. */
    const allow = (activity: boolean | null, server = activity) => {
      consents = consent(server);
      localStorage.setItem(
        `oct.aiConsents.${USER.id}`,
        JSON.stringify(consent(activity)),
      );
    };
    const LINE = 'Written without activity';
    const NEXT = 'We’ll include activity in the next explanation';
    const button = () =>
      screen.findByRole('button', { name: 'Include activity' });
    const shows = async () => {
      await screen.findByText(TEXT.happened);
      await settle();
      const text = block()!.textContent!;
      return text.includes(LINE) ? 'add' : text.includes(NEXT) ? 'next' : null;
    };

    beforeEach(() => {
      answer = () => Response.json(withIt({ calls: 2 }), { status: 202 });
    });

    it('not asked: the sheet, then one refresh; `move` is a paragraph', async () => {
      allow(null);
      await mount({ week, kept: withoutIt() });
      const add = await button();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(posts).toHaveLength(0);
      const inner = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (url === '/api/ai/consents' && init?.method === 'POST')
          consents = consent(true);
        return inner(url, init);
      });
      fireEvent.click(add);
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      expect(await screen.findByText(MOVE)).toBeTruthy();
      expect(posts).toHaveLength(1);
      expect(posts[0]!.refresh).toBe(true);
      expect(await shows()).toBeNull();
    });

    it('«Don’t send»: no request and no line', async () => {
      allow(null);
      await mount({ week, kept: withoutIt() });
      const inner = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (url === '/api/ai/consents' && init?.method === 'POST')
          consents = consent(false);
        return inner(url, init);
      });
      fireEvent.click(await button());
      fireEvent.click(
        await screen.findByRole('button', { name: 'Don’t send' }),
      );
      await waitFor(() => expect(block()!.textContent).not.toContain(LINE));
      expect(await shows()).toBeNull();
      expect(posts).toHaveLength(0);
    });

    it('the sheet closed unanswered: nothing changes', async () => {
      allow(null);
      await mount({ week, kept: withoutIt() });
      fireEvent.click(await button());
      fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
      expect(await shows()).toBe('add');
      expect(posts).toHaveLength(0);
    });

    it('the answer was not stored: no request, the line stays', async () => {
      allow(null);
      await mount({ week, kept: withoutIt() });
      const inner = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (url, init) =>
        url === '/api/ai/consents' && init?.method === 'POST'
          ? Response.json({ error: { code: 'internal' } }, { status: 500 })
          : inner(url, init),
      );
      fireEvent.click(await button());
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(await shows()).toBe('add');
      expect(posts).toHaveLength(0);
    });

    it.each([null, true])(
      'refused on another device, the copy says %s: no sheet, no request, no line',
      async (copy) => {
        // Before the tap the background refresh has not brought the refusal.
        allow(copy);
        await mount({ week, kept: withoutIt() });
        const add = await button();
        await settle();
        consents = consent(false);
        fireEvent.click(add);
        await waitFor(() => expect(block()!.textContent).not.toContain(LINE));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(posts).toHaveLength(0);
      },
    );

    it('allowed: one tap refreshes without a sheet, a double tap once', async () => {
      allow(true);
      await mount({ week, kept: withoutIt() });
      const add = await button();
      fireEvent.click(add);
      fireEvent.click(add);
      expect(await screen.findByText(MOVE)).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(posts).toHaveLength(1);
    });

    it.each<
      [string, boolean | null, Parameters<typeof mount>[0], 'next' | null]
    >([
      ['allowed, offline', true, { online: false }, 'next'],
      [
        'allowed, no updates left',
        true,
        { kept: withoutIt({ calls: 3 }) },
        'next',
      ],
      ['not asked, offline', null, { online: false }, null],
      [
        'not asked, no updates left',
        null,
        { kept: withoutIt({ calls: 3 }) },
        null,
      ],
      ['refused', false, {}, null],
      [
        'the report’s switch is off',
        true,
        { settings: { reportActivity: false } },
        null,
      ],
      [
        'a gap',
        true,
        { week: checkinOf({ energy: CHECKIN_ENERGY.gap }) },
        null,
      ],
      [
        'few days',
        true,
        { week: checkinOf({ energy: CHECKIN_ENERGY.few }) },
        null,
      ],
      ['no activity', true, { week: c }, null],
      [
        'a low intake',
        true,
        {
          week: checkinOf({
            energy: CHECKIN_ENERGY.dropped,
            days: checkinDays(1400),
          }),
          online: false,
        },
        null,
      ],
      ['an old row without the mark', true, { kept: row() }, null],
      ['written with it', true, { kept: withIt() }, null],
    ])('%s: %s', async (_, activity, options, expected) => {
      allow(activity);
      await mount({ week, kept: withoutIt(), ...options });
      expect(await shows()).toBe(expected);
      expect(posts).toHaveLength(0);
    });

    it('a changed week: «Update» alone when allowed, both when not asked', async () => {
      allow(true);
      await mount({ week, kept: withoutIt({ fingerprint: 'changed' }) });
      expect(await shows()).toBeNull();
      expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
      cleanup();
      await clearLocal(USER.id);
      allow(null);
      await mount({ week, kept: withoutIt({ fingerprint: 'changed' }) });
      expect(await shows()).toBe('add');
      expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
    });

    it('a model of one’s own server needs no answer (AC-7.5)', async () => {
      consents = {
        consents: [],
        server: { ...NO_CONSENT.server, local: true },
      };
      localStorage.setItem(
        `oct.aiConsents.${USER.id}`,
        JSON.stringify(consents),
      );
      await mount({ week, kept: withoutIt() });
      fireEvent.click(await button());
      expect(await screen.findByText(MOVE)).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it.each(['failed', 'pending'] as const)(
      'offline, a %s refresh: the old text is marked as changed, no `move` (OCT-1469)',
      async (status) => {
        allow(true);
        await mount({
          week,
          online: false,
          kept: withIt({ status, fingerprint: 'old' }),
        });
        await screen.findByText(TEXT.happened);
        expect(block()!.textContent).toContain(
          'You can update it when you’re online',
        );
        expect(screen.queryByText(MOVE)).toBeNull();
        expect(posts).toHaveLength(0);
      },
    );

    it('`move` goes away when the level changed or no step is allowed now', async () => {
      allow(true);
      await mount({
        week: checkinOf({ energy: CHECKIN_ENERGY.gap }),
        kept: withIt(),
      });
      await screen.findByText('This week’s data has changed');
      expect(screen.queryByText(MOVE)).toBeNull();
      cleanup();
      await clearLocal(USER.id);
      await mount({
        week: { ...week, activity: { ...week.activity!, step: null } },
        kept: withIt(),
      });
      await screen.findByText(TEXT.happened);
      expect(screen.queryByText(MOVE)).toBeNull();
    });
  });

  it('offline with this week’s text: the text, no Update even when the data changed', async () => {
    await mount({ online: false, kept: row({ fingerprint: 'changed' }) });
    await screen.findByText(TEXT.happened);
    expect(block()!.textContent).toContain(
      'You can update it when you’re online',
    );
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it('offline without text, no AI, or fewer than 3 days: no block, no requests', async () => {
    await mount({ online: false });
    await settle();
    expect(block()).toBeNull();
    cleanup();
    await clearLocal(USER.id);
    await mount({ ai: null });
    await settle();
    expect(block()).toBeNull();
    cleanup();
    await clearLocal(USER.id);
    await mount({ week: checkinOf({ days: checkinDays(2000, 6) }) });
    await settle();
    expect(block()).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it('a failed row: «Couldn’t get an explanation», not asked again, Try again refreshes', async () => {
    await mount({
      kept: row({ status: 'failed', text: null, error: 'ai_unavailable' }),
    });
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await settle();
    expect(posts).toHaveLength(0);
    fireEvent.click(retry);
    await screen.findByText(TEXT.happened);
    expect(posts[0]!.refresh).toBe(true);
  });

  it.each([
    ['en', 'The AI provider’s limit is reached. Try later', 'Try again'],
    ['ru', 'Лимит ИИ-провайдера исчерпан. Повторите позже', 'Повторить'],
  ])(
    'the provider’s limit (%s): the reason and Try again',
    async (locale, text, retry) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      await mount({
        settings: { locale },
        kept: row({
          status: 'failed',
          text: null,
          error: 'ai_quota_exceeded',
          calls: 0,
        }),
      });
      await screen.findByText(text);
      fireEvent.click(screen.getByRole('button', { name: retry }));
      await screen.findByText(TEXT.happened);
      expect(screen.queryByText(text)).toBeNull();
    },
  );

  it('the provider’s limit with the week’s calls used up: the general line, no Try again', async () => {
    await mount({
      kept: row({
        status: 'failed',
        text: null,
        error: 'ai_quota_exceeded',
        calls: 3,
      }),
    });
    await screen.findByText('Couldn’t get an explanation');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('the limit: an error without Try again; a stale text without Update', async () => {
    await mount({ kept: row({ status: 'failed', text: null, calls: 3 }) });
    await screen.findByText('Couldn’t get an explanation');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    cleanup();
    await clearLocal(USER.id);
    await mount({ kept: row({ fingerprint: 'changed', calls: 3 }) });
    await screen.findByText(
      'This week’s data has changed. No more updates this week.',
    );
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('a 429 limit answer hides Try again; a busy one keeps it', async () => {
    answer = () =>
      Response.json(
        { error: { code: 'checkin_explain_limit' } },
        { status: 429 },
      );
    await mount();
    await screen.findByText('Couldn’t get an explanation');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    cleanup();
    await clearLocal(USER.id);
    answer = () =>
      Response.json({ error: { code: 'too_many_attempts' } }, { status: 429 });
    await mount();
    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeTruthy();
  });

  it('the week’s data changed: Update asks again with refresh', async () => {
    await mount({ kept: row({ fingerprint: 'changed' }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Update' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]!.refresh).toBe(true);
  });

  it('a 422 hides the block', async () => {
    answer = () =>
      Response.json(
        { error: { code: 'checkin_too_few_days' } },
        { status: 422 },
      );
    await mount();
    await waitFor(() => expect(posts).toHaveLength(1));
    await waitFor(() => expect(block()).toBeNull());
  });

  describe('without consent to the server AI (OCT-1135)', () => {
    it('opening sends nothing; Explain → the sheet → Allow → the request repeats', async () => {
      const replies = [denied, () => Response.json(row(), { status: 202 })];
      answer = () => replies.shift()!();
      await mount({ consent: true });
      const ask = await screen.findByRole('button', {
        name: 'Explain in words',
      });
      await settle();
      expect(posts).toHaveLength(0);
      expect(screen.queryByText('Send data to Google Gemini?')).toBeNull();
      fireEvent.click(ask);
      fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
      expect(posts).toHaveLength(2);
    });

    it('Not now: back to the button, no error', async () => {
      answer = denied;
      await mount({ consent: true });
      fireEvent.click(
        await screen.findByRole('button', { name: 'Explain in words' }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
      expect(
        await screen.findByRole('button', { name: 'Explain in words' }),
      ).toBeTruthy();
      expect(screen.queryByText('Couldn’t get an explanation')).toBeNull();
      expect(posts).toHaveLength(1);
    });
  });

  describe('a new device: no stored status or consents (OCT-1470)', () => {
    const GRANTED = {
      ...NO_CONSENT,
      consents: [{ providerKey: 'google', grantedAt: 1, activity: true }],
    };
    const NEW = { ai: null };
    const button = () =>
      screen.findByRole('button', { name: 'Explain in words' });
    /** Holds GET /api/ai/consents until called. */
    const hold = () => {
      let go = () => {};
      consentsReady = new Promise<void>((resolve) => (go = resolve));
      return () => act(async () => go());
    };
    beforeEach(() => {
      serverAi = AI;
    });

    it('consent given, its answer comes after the status: nothing flashes, one request', async () => {
      consents = GRANTED;
      const go = hold();
      await mount(NEW);
      await waitFor(() => expect(calls('/api/ai/consents')).toBe(2));
      await settle();
      expect(block()).toBeNull();
      expect(posts).toHaveLength(0);
      await go();
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
      await settle();
      expect(posts).toHaveLength(1);
    });

    it('no consent: the button, no request and no sheet', async () => {
      consents = NO_CONSENT;
      answer = denied;
      const go = hold();
      await mount(NEW);
      await waitFor(() => expect(calls('/api/ai/consents')).toBe(2));
      await settle();
      expect(posts).toHaveLength(0);
      await go();
      expect(await button()).toBeTruthy();
      await settle();
      expect(posts).toHaveLength(0);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('this week’s text is shown before the consents come', async () => {
      hold();
      await mount({ ...NEW, kept: row() });
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
    });

    it('the consents did not load: the button names the activity; back online they load', async () => {
      consents = null; // unreadable, the request rejects
      const week = {
        ...c,
        activity: {
          level: 'usual',
          days: 7,
          of: 7,
          averageKcal: 300,
          usualKcal: 300,
          usualDays: 28,
          profileKcal: null,
          step: null,
        } as WeekCheckin['activity'],
      };
      await mount({ ...NEW, week });
      expect(await button()).toBeTruthy();
      expect(block()!.textContent).toContain('active calories');
      await settle();
      expect(posts).toHaveLength(0);

      consents = GRANTED;
      const line = vi.spyOn(navigator, 'onLine', 'get');
      line.mockReturnValue(false);
      await act(async () => void window.dispatchEvent(new Event('offline')));
      line.mockReturnValue(true);
      await act(async () => void window.dispatchEvent(new Event('online')));
      expect(await screen.findByText(TEXT.happened)).toBeTruthy();
      expect(posts).toHaveLength(1);
    });

    it('a copy of the consents is there: they are not asked for again', async () => {
      consents = GRANTED;
      localStorage.setItem(
        `oct.aiConsents.${USER.id}`,
        JSON.stringify(GRANTED),
      );
      await mount(NEW);
      await screen.findByText(TEXT.happened);
      expect(calls('/api/ai/consents')).toBe(1); // AiConsentProvider's own
    });

    it('AI not set up on the server: no block, the consents are not asked for', async () => {
      serverAi = { ...AI, recognition: 'not_configured' };
      await mount(NEW);
      await waitFor(() => expect(calls('/api/ai/status')).toBe(1));
      await settle();
      expect(block()).toBeNull();
      expect(calls('/api/ai/consents')).toBe(1); // AiConsentProvider's own
    });

    it('AI off on this device or no network: the status is not asked for', async () => {
      setDeviceAi(USER.id, false);
      await mount(NEW);
      await settle();
      expect(block()).toBeNull();
      setDeviceAi(USER.id, true);
      cleanup();
      await mount({ ...NEW, online: false });
      await settle();
      expect(block()).toBeNull();
      expect(calls('/api/ai/status')).toBe(0);
    });
  });

  describe('focus when its button goes away (OCT-1381)', () => {
    const week = checkinOf({ energy: CHECKIN_ENERGY.dropped });
    const without = () => row({ useActivity: false });
    const card = () => document.activeElement === block();
    const consent = (activity: boolean | null) => ({
      ...NO_CONSENT,
      consents: [{ providerKey: 'google', grantedAt: 1, activity }],
    });
    /** The server keeps the sheet's answer. */
    const allow = (activity: boolean | null) => {
      consents = consent(activity);
      localStorage.setItem(
        `oct.aiConsents.${USER.id}`,
        JSON.stringify(consents),
      );
      const inner = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (url === '/api/ai/consents' && init?.method === 'POST')
          consents = consent(
            (JSON.parse(init.body as string) as { activity: boolean }).activity,
          );
        // As over a network: the sheet's closing is on the page before the reply.
        await new Promise((r) => setTimeout(r, 20));
        return inner(url, init);
      });
    };
    const press = async (name: string) => {
      const button = await screen.findByRole('button', { name });
      button.focus();
      fireEvent.click(button);
      return button;
    };
    beforeEach(() => {
      answer = () =>
        Response.json(
          row({
            useActivity: true,
            fingerprint: checkinFingerprint(week, true),
            calls: 2,
          }),
          { status: 202 },
        );
    });

    it.each([
      ['Send', 1],
      ['Don’t send', 0],
    ])('«Include activity» → «%s»: the card', async (reply, sent) => {
      allow(null);
      await mount({ week, kept: without() });
      const button = await press('Include activity');
      await press(reply);
      await waitFor(() => expect(button.isConnected).toBe(false));
      await settle();
      expect(card()).toBe(true);
      expect(posts).toHaveLength(sent);
    });

    it('«Include activity» without a sheet: the card', async () => {
      allow(true);
      await mount({ week, kept: without() });
      const button = await press('Include activity');
      await waitFor(() => expect(button.isConnected).toBe(false));
      await settle();
      expect(card()).toBe(true);
    });

    it('Esc in the sheet: back to the button', async () => {
      allow(null);
      await mount({ week, kept: without() });
      const button = await press('Include activity');
      fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await settle();
      expect(document.activeElement).toBe(button);
    });

    it('«Update»: the card while waiting and with the text, «ready» said once', async () => {
      let reply: (r: Response) => void = () => {};
      await mount({ kept: row({ fingerprint: 'changed' }) });
      const status = await screen.findByRole('status');
      const inner = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation((url, init) =>
        url === '/api/checkin/explanation' && init?.method === 'POST'
          ? new Promise<Response>((r) => (reply = r))
          : inner(url, init),
      );
      const said: string[] = [];
      const seen = new MutationObserver(() => said.push(status.textContent!));
      seen.observe(status, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      await press('Update');
      await waitFor(() =>
        expect(block()!.getAttribute('aria-busy')).toBe('true'),
      );
      expect(card()).toBe(true);
      await settle();
      reply(Response.json(row({ calls: 2 }), { status: 202 }));
      await waitFor(() =>
        expect(block()!.getAttribute('aria-busy')).toBeNull(),
      );
      await settle();
      seen.disconnect();
      expect(card()).toBe(true);
      expect(screen.getAllByRole('status')).toEqual([status]);
      expect(said).toEqual(['Writing the explanation…', 'Explanation ready']);
    });

    it.each(['Allow', 'Not now'])(
      'the first consent → «%s»: the card, its button is gone',
      async (reply) => {
        const replies = [denied, () => Response.json(row(), { status: 202 })];
        answer = () => replies.shift()!();
        await mount({ consent: true });
        await press('Explain in words');
        await press(reply);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await settle();
        expect(block()!.getAttribute('aria-busy')).toBeNull();
        expect(card()).toBe(true);
      },
    );

    it('focus elsewhere or nowhere is left alone', async () => {
      const outside = document.body.appendChild(
        document.createElement('input'),
      );
      try {
        for (const el of [outside, null]) {
          await mount({ kept: row({ fingerprint: 'changed' }) });
          const update = await screen.findByRole('button', { name: 'Update' });
          el?.focus();
          fireEvent.click(update);
          await waitFor(() => expect(update.isConnected).toBe(false));
          await settle();
          expect(document.activeElement).toBe(el ?? document.body);
          outside.blur();
          cleanup();
          await clearLocal(USER.id);
        }
      } finally {
        outside.remove();
      }
    });
  });
});
