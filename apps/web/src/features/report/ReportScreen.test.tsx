import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from '@testing-library/react';
import { Route, Router, Switch } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import {
  addDays,
  dishesOf,
  type AccountSettings,
  type AccountSettingsPatch,
  type Macros,
  type ReportDataV1,
  type ReportMeal,
  type ReportResponse,
} from '@oct/shared';
import { openUserDb, type Db } from '../../data/db';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { AiConsentProvider } from '../ai/AiConsent';
import { reportOf } from '../settings/ReportSettingsScreen';
import { BY_WEIGHT, EVEN, REVIEW_RETRO, REVIEW_V2, WEEK } from './fixtures';
import { POLL_MS, ReportScreen, SavedReportScreen } from './ReportScreen';

const FROM = '2026-11-02';
const TO = '2026-11-08';

const meal = (localDate: string): ReportMeal => ({
  localDate,
  eatenAt: `${localDate}T12:00:00.000Z`,
  tzOffsetMin: 0,
  mealType: 'lunch',
  kcal: 2000,
  proteinG: 100,
  fatG: 70,
  carbsG: 220,
  items: [{ name: 'Soup', grams: 400, kcal: 2000 }],
});

let settings: Partial<AccountSettings> | undefined;
let periodMeals: ReportMeal[] = [];
let periodDrinks: (Macros & { date: string })[] | undefined = [];
let energy: { date: string; activeKcal: number; final: boolean }[] = [];
let aiStatus: { recognition: string } | undefined;
let sessionUser: { id: number } | null = null;
let weighings: { date: string; weightKg: number; bodyFatPct?: number }[] = [];
const PROFILE = {
  profile: {
    sex: 'female',
    birthDate: '1990-01-15',
    heightCm: 168,
    weightKg: 70,
    activity: 'light',
    goal: 'lose',
    targetWeightKg: 65,
    deadline: null,
  },
};
let today = '2026-11-16';
vi.mock('../diary/useToday', () => ({ useToday: () => today }));
let db: Db;
beforeAll(async () => {
  db = await openUserDb(1);
});
vi.mock('../../data/DataContext', () => ({
  useDb: () => db,
  usePeriod: () => periodMeals,
  useDrinkEntries: () => periodDrinks,
  useWeighings: () => weighings,
  useEnergyDays: () => energy,
  useProfile: () => PROFILE,
  useNorm: () => ({ kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 }),
  useAiStatus: () => ({ status: aiStatus, loading: false, off: false }),
  useSettings: () => settings,
}));
vi.mock('../../app/SessionContext', () => ({
  useSession: () => ({ user: sessionUser }),
}));

const report = (status: ReportResponse['status']): ReportResponse => ({
  id: 7,
  from: FROM,
  to: TO,
  createdAt: Date.parse('2026-11-16T09:00:00Z'),
  updatedAt: Date.parse('2026-11-18T09:00:00Z'),
  useProfile: true,
  status,
  error: null,
  data: WEEK,
  text:
    status === 'ready'
      ? { happened: ['a', 'b', 'c'], weight: null, toTry: ['d', 'e'] }
      : null,
  provider: status === 'ready' ? 'ollama' : null,
  model: status === 'ready' ? 'llama3.1' : null,
  stale: false,
  ...patch,
});
let patch: Partial<ReportResponse> = {};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let gets: ReportResponse['status'][];
const fetch = vi.fn(async (url: string, init?: RequestInit) => {
  const method = init?.method ?? 'GET';
  if (url === '/api/reports' && method === 'POST') return json({ id: 7 }, 202);
  if (url === '/api/reports/7' && method === 'GET')
    return json(report(gets.shift() ?? 'ready'));
  if (url === '/api/reports/7' && method === 'DELETE')
    return new Response(null, { status: 204 });
  if (url === '/api/ai/consents' && method === 'POST')
    return new Response(null, { status: 204 });
  throw new Error(`unexpected ${method} ${url}`);
});
const denied = async () =>
  json(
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
    403,
  );
const calls = (method: string, url: string) =>
  fetch.mock.calls.filter(
    ([u, i]) => u === url && (i?.method ?? 'GET') === method,
  );

beforeEach(() => {
  vi.stubGlobal('fetch', fetch);
  fetch.mockClear();
  localStorage.clear();
  today = '2026-11-16';
  patch = {};
  settings = undefined;
  weighings = [];
  energy = [];
  periodDrinks = [];
  periodMeals = ['2026-11-02', '2026-11-03', '2026-11-05'].map(meal);
  aiStatus = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const renderAt = async (path: string) => {
  const memory = memoryLocation({ path, record: true });
  await renderLoaded(
    <I18nProvider>
      <AiConsentProvider>
        <Router hook={memory.hook} searchHook={memory.searchHook}>
          <Switch>
            <Route path="/report" component={ReportScreen} />
            <Route path="/reports/:id">
              {({ id }) => <SavedReportScreen id={Number(id)} />}
            </Route>
          </Switch>
        </Router>
      </AiConsentProvider>
    </I18nProvider>,
  );
  return memory;
};

describe('drinks in the draft (ADR-0086)', () => {
  it('count in the average; nothing is shown until they are read', async () => {
    periodDrinks = undefined;
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    expect(document.querySelector('[data-section="calories"]')).toBeNull();
    cleanup();
    periodDrinks = [
      { date: '2026-11-03', kcal: 300, proteinG: 0, fatG: 0, carbsG: 75 },
    ];
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    expect(
      document.querySelector('[data-section="calories"] summary')!.textContent,
    ).toMatch(/2,100/);
  });
});

describe('report generation (OCT-743)', () => {
  it('Create report: POST, opens /reports/:id, polls until ready, then stops', async () => {
    gets = ['pending', 'ready'];
    const memory = await renderAt(`/report?from=${FROM}&to=${TO}`);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create report' }),
    );
    expect(await screen.findByText(/^Writing the summary/)).toBeTruthy();
    expect(memory.history!.at(-1)).toBe('/reports/7');
    expect(
      JSON.parse(calls('POST', '/api/reports')[0]![1]!.body as string),
    ).toEqual({
      from: FROM,
      to: TO,
      today: '2026-11-16',
      locale: 'en',
    });

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(await screen.findByText('What to try')).toBeTruthy();
    // The date of the last generation, not of the first one (Nov 16).
    expect(screen.getByText(/Text: ollama, llama3.1 · Nov 18/)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(calls('GET', '/api/reports/7')).toHaveLength(2);
  });

  it('Cancel sends DELETE and goes back to the draft; leaving stops the polling', async () => {
    gets = ['pending', 'pending', 'pending'];
    const memory = await renderAt('/reports/7');
    // setImmediate stays real: fake-indexeddb runs on it.
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'Date'],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByRole('button', { name: 'Create report' }),
    ).toBeTruthy();
    expect(calls('DELETE', '/api/reports/7')).toHaveLength(1);
    expect(await db.get('reports', 7)).toBeUndefined();
    expect(memory.history!.at(-1)).toBe(`/report?from=${FROM}&to=${TO}`);
    const polled = calls('GET', '/api/reports/7').length;
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(calls('GET', '/api/reports/7')).toHaveLength(polled);
  });

  it('a dropped connection while writing keeps polling until ready', async () => {
    gets = ['pending', 'ready'];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderAt('/reports/7');
    expect(await screen.findByText(/^Writing the summary/)).toBeTruthy();
    fetch.mockImplementationOnce(async () => {
      throw new TypeError('Failed to fetch');
    });
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2));
    expect(await screen.findByText('What to try')).toBeTruthy();
  });

  it('a 5xx while writing keeps polling until ready (OCT-771)', async () => {
    gets = ['pending', 'pending', 'ready'];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderAt('/reports/7');
    expect(await screen.findByText(/^Writing the summary/)).toBeTruthy();
    fetch.mockImplementationOnce(async () =>
      json({ error: { code: 'internal' } }, 502),
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2));
    expect(await screen.findByText('What to try')).toBeTruthy();
    expect(screen.queryByText('Something went wrong. Try again')).toBeNull();
  });

  it('a 404 while writing stops the polling (OCT-771)', async () => {
    gets = ['pending', 'pending', 'pending'];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderAt('/reports/7');
    expect(await screen.findByText(/^Writing the summary/)).toBeTruthy();
    fetch.mockImplementationOnce(async () =>
      json({ error: { code: 'not_found' } }, 404),
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    const polled = calls('GET', '/api/reports/7').length;
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(calls('GET', '/api/reports/7')).toHaveLength(polled);
  });

  it('opens from the copy kept on this device when the network is down (OCT-712)', async () => {
    gets = ['ready'];
    await renderAt('/reports/7');
    expect(await screen.findByText('What to try')).toBeTruthy();
    cleanup();
    fetch.mockImplementationOnce(async () => {
      throw new TypeError('Failed to fetch');
    });
    await renderAt('/reports/7');
    expect(await screen.findByText('What to try')).toBeTruthy();
  });

  it('offline: Create report is off with the reason above it', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    gets = [];
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', {
      name: 'Create report',
    });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Can’t create a review offline')).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('no consent: the sheet, and after «Allow» the report is created (OCT-1135)', async () => {
    gets = ['ready'];
    const memory = await renderAt(`/report?from=${FROM}&to=${TO}`);
    fetch.mockImplementationOnce(denied);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create report' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
    await vi.waitFor(() => expect(memory.history!.at(-1)).toBe('/reports/7'));
    expect(calls('POST', '/api/reports')).toHaveLength(2);
    expect(calls('POST', '/api/ai/consents')).toHaveLength(1);
  });

  it('a server refusal shows errors.<code> and the limit keeps the button off', async () => {
    fetch.mockImplementationOnce(async () =>
      json({ error: { code: 'report_limit_reached' } }, 429),
    );
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', {
      name: 'Create report',
    });
    fireEvent.click(button);
    expect(
      await screen.findByText(
        'You’ve made 10 reports today. Try again tomorrow',
      ),
    ).toBeTruthy();
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});

const V1 = {
  ...WEEK,
  v: 1,
  macros: { ...WEEK.macros, skewed: [] },
} as ReportDataV1;

describe('weight card on a saved report (OCT-749)', () => {
  const ready = {
    happened: ['a', 'b', 'c'],
    weight: 'Down 0.8 kg by trend',
    toTry: ['d', 'e'],
  };

  it('shows text.weight once, in the weight card, not in «What happened»', async () => {
    gets = ['ready'];
    patch = { data: V1, text: ready };
    await renderAt('/reports/7');
    const card = await screen.findByRole('region', { name: 'Weight' });
    expect(screen.getAllByText('Down 0.8 kg by trend')).toHaveLength(1);
    expect(card.textContent).toContain('Down 0.8 kg by trend');
    expect(
      screen.getAllByRole('listitem').map((li) => li.textContent),
    ).not.toContain('Down 0.8 kg by trend');
  });

  it('has no weight card without the profile', async () => {
    gets = ['ready'];
    patch = {
      data: V1,
      useProfile: false,
      text: { ...ready, weight: null },
    };
    await renderAt('/reports/7');
    expect(await screen.findByText('What to try')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Weight' })).toBeNull();
  });
});

describe('report v2 (OCT-953)', () => {
  const settingsBody = { reportWeight: true };
  const regenerated = () => calls('POST', '/api/reports/7/regenerate');

  it('with AI: its conclusion, its reason text and plausibility in words', async () => {
    gets = ['ready'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_V2 };
    await renderAt('/reports/7');
    expect(await screen.findByText(REVIEW_V2.takeaway)).toBeTruthy();
    const why = screen.getByRole('region', {
      name: 'Why the weight moved slower than planned',
    });
    expect(why.textContent).toContain(REVIEW_V2.weight!.items[1]!.text);
    expect(why.textContent).toContain('AI observation');
    expect(why.textContent).toContain('Next step');
    expect(why.textContent).toMatch(/Likely|Possible|Less likely/);
    expect(screen.queryByText('What happened and what to try')).toBeNull();
  });

  it('without AI: the templates, no steps', async () => {
    gets = ['failed'];
    patch = { data: BY_WEIGHT.slower, text: null };
    await renderAt('/reports/7');
    expect(await screen.findByText(/^Weight: .* by trend/)).toBeTruthy();
    expect(screen.queryByText('Next step')).toBeNull();
    expect(screen.queryByText('AI observation')).toBeNull();
  });

  it('low intake: the fixed warning stands under the conclusion', async () => {
    gets = ['ready'];
    patch = {
      data: { ...BY_WEIGHT.off, takeaway: 'kcal.below', lowIntake: true },
      text: REVIEW_V2,
    };
    await renderAt('/reports/7');
    expect(await screen.findByText(/below the safe minimum/)).toBeTruthy();
  });

  it('an old report: the banner creates it again', async () => {
    gets = ['ready', 'pending'];
    patch = { data: V1 };
    await renderAt('/reports/7');
    const banner = (await screen.findByText(/Old-style report/)).closest(
      '.banner',
    )!;
    expect(screen.getByText('What to try')).toBeTruthy();
    expect(screen.queryByText('Key takeaway')).toBeNull();
    fetch.mockImplementationOnce(async () => json({ id: 7 }, 202));
    fireEvent.click(banner.querySelector('button')!);
    expect(await screen.findByText('Writing the review…')).toBeTruthy();
    expect(regenerated()).toHaveLength(1);
  });

  /** `kept`: what the server has after the PATCH. */
  const answer = (patchStatus: number, kept: object = settingsBody) =>
    fetch.mockImplementation(async (url, init) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/account/settings')
        return method === 'GET' || patchStatus === 200
          ? json(kept)
          : json({ error: { code: 'internal' } }, patchStatus);
      if (url === '/api/reports/7/regenerate') return json({ id: 7 }, 202);
      if (url === '/api/reports/7' && method === 'GET')
        return json(report('ready'));
      // The pull after the queue is none of this test's business.
      return json({ error: { code: 'internal' } }, 500);
    });
  const initial = fetch.getMockImplementation()!;
  afterEach(async () => {
    fetch.mockImplementation(initial);
    await db.clear('outbox');
  });

  it('«Include weight» opens the report settings', async () => {
    patch = { data: BY_WEIGHT.off, text: REVIEW_V2 };
    gets = ['ready'];
    const memory = await renderAt('/reports/7?from=profile');
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Include weight in the report',
      }),
    );
    // «Back» of the settings leads here again.
    const url = new URL(memory.history!.at(-1)!, 'http://x');
    expect(url.pathname).toBe('/settings/report');
    expect(reportOf(url.searchParams)).toBe('/reports/7?from=profile');
  });

  it('weight is on by now: «Create again» instead', async () => {
    settings = { reportWeight: true };
    patch = { data: BY_WEIGHT.off, text: REVIEW_V2 };
    gets = ['ready'];
    await renderAt('/reports/7');
    const note = await screen.findByText(/^Weight is on\./);
    fireEvent.click(
      within(note.parentElement!).getByRole('button', { name: 'Create again' }),
    );
    await vi.waitFor(() => expect(regenerated()).toHaveLength(1));
  });

  it('«Back» of the report settings leads only to a report', () => {
    const back = (from: string) => reportOf(new URLSearchParams({ from }));
    expect(back('/report?from=2026-10-01&to=2026-10-31')).toBeTruthy();
    expect(back('//evil.example')).toBeNull();
    expect(back('profile')).toBeNull();
    expect(reportOf(new URLSearchParams())).toBeNull();
  });

  /** Not patchSettings(): that one starts sending at once. */
  const queue = (
    body: Pick<
      AccountSettingsPatch,
      'reportWeight' | 'reportProfile' | 'reportActivity' | 'theme'
    >,
  ) =>
    db.add('outbox', {
      kind: 'patchSettings',
      clientId: 'settings',
      body: { ...body, editedAt: Date.now() },
    });
  const again = async () => {
    patch = { data: BY_WEIGHT.off, text: REVIEW_V2 };
    await renderAt('/reports/7');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create again' }),
    );
  };

  it('an unsent switch reaches the server before the report is created again', async () => {
    await queue(settingsBody);
    answer(200);
    await again();
    await vi.waitFor(() => expect(regenerated()).toHaveLength(1));
    const order = fetch.mock.calls.map(([u]) => u);
    expect(order.indexOf('/api/account/settings')).toBeLessThan(
      order.indexOf('/api/reports/7/regenerate'),
    );
    expect(
      JSON.parse(
        calls('PATCH', '/api/account/settings')[0]![1]!.body as string,
      ),
    ).toMatchObject(settingsBody);
  });

  it.each([
    // Refused: it left the queue, but the server has not taken it. Before 500, which leaves a retry timer.
    [400, /went wrong/i],
    [500, /connection|network/i],
  ])(
    'the switch got %s: no new report, the old one stays',
    async (status, text) => {
      await queue(settingsBody);
      answer(status, { reportWeight: false });
      await again();
      await vi.waitFor(() =>
        expect(document.querySelector('.report-bar p')?.textContent).toMatch(
          text,
        ),
      );
      expect(regenerated()).toHaveLength(0);
      expect(screen.getByText(REVIEW_V2.takeaway)).toBeTruthy();
    },
  );

  it.each(['reportProfile', 'reportActivity'])(
    'a draft with an unsent %s: no report',
    async (key) => {
      await queue({ [key]: false });
      answer(500);
      await renderAt(`/report?from=${FROM}&to=${TO}`);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Create report' }),
      );
      expect(await screen.findByText(/connection|network/i)).toBeTruthy();
      expect(calls('POST', '/api/reports')).toHaveLength(0);
    },
  );

  it('another unsent setting does not hold the report up', async () => {
    await queue({ theme: 'dark' });
    answer(500);
    await again();
    await vi.waitFor(() => expect(regenerated()).toHaveLength(1));
  });
});

describe('report states (OCT-954)', () => {
  const regenerated = () => calls('POST', '/api/reports/7/regenerate');

  it('being written: the numbers are here, the old text is nowhere, «Cancel» stays', async () => {
    gets = ['pending'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
    await renderAt('/reports/7');
    expect((await screen.findByRole('status')).textContent).toMatch(
      /^Writing the summary/,
    );
    expect(screen.getByRole('region', { name: 'Key takeaway' })).toBeTruthy();
    expect(screen.queryByText(REVIEW_RETRO.takeaway)).toBeNull();
    expect(screen.queryByText('AI observation')).toBeNull();
    expect(screen.queryByText('What went well')).toBeNull();
    expect(screen.queryByText('What happened and what to try')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('ready: the items with steps, likelihood in words', async () => {
    gets = ['ready'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
    await renderAt('/reports/7');
    const part = await screen.findByRole('region', { name: 'What to improve' });
    expect(part.textContent).toContain('Plan Saturday dinner ahead');
    expect(
      screen.getByRole('region', { name: 'Gaps in the diary' }),
    ).toBeTruthy();
    expect(screen.getAllByText(/^(Likely|Possible|Less likely)$/)).not.toEqual(
      [],
    );
  });

  it('an even period', async () => {
    gets = ['ready'];
    patch = { data: EVEN, text: { ...REVIEW_RETRO, improve: [] } };
    await renderAt('/reports/7');
    expect(await screen.findByText(/^A steady period/)).toBeTruthy();
  });

  it('failed: templates and «Share», the banner’s «Try again» writes it anew', async () => {
    gets = ['failed', 'pending'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
    await renderAt('/reports/7');
    const banner = (
      await screen.findByText(/^The AI didn’t respond\. Showing/)
    ).closest('.banner')!;
    expect(screen.queryByText(REVIEW_RETRO.takeaway)).toBeNull();
    expect(screen.queryByText('Next step')).toBeNull();
    expect(document.querySelector('.report-bar button')).toBeTruthy();
    const retry = screen.getAllByRole('button', { name: 'Try again' });
    expect(retry).toHaveLength(1);
    expect(banner.contains(retry[0]!)).toBe(true);
    fetch.mockImplementationOnce(async () => json({ id: 7 }, 202));
    fireEvent.click(retry[0]!);
    expect(await screen.findByText(/^Writing the summary/)).toBeTruthy();
    expect(regenerated()).toHaveLength(1);
  });

  it.each([
    ['report_limit_reached', true, /made 10 reports today/],
    ['too_many_attempts', false, /provider is busy/],
  ])('failed, then %s: the reason in the banner', async (code, off, text) => {
    gets = ['failed'];
    patch = { data: BY_WEIGHT.slower, text: null };
    await renderAt('/reports/7');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    fetch.mockImplementationOnce(async () => json({ error: { code } }, 429));
    fireEvent.click(retry);
    const reason = await screen.findByText(text);
    expect(reason.closest('.banner')).toBeTruthy();
    await vi.waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' })
          .disabled,
      ).toBe(off),
    );
  });

  it.each([
    ['en', 'The AI provider’s limit is reached. Try later', 'Try again'],
    ['ru', 'Лимит ИИ-провайдера исчерпан. Повторите позже', 'Повторить'],
  ])(
    'failed at the provider’s limit (%s): the stored reason, gone after a good retry',
    async (locale, text, retry) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      gets = ['failed'];
      patch = {
        data: BY_WEIGHT.slower,
        text: null,
        error: 'ai_quota_exceeded',
      };
      await renderAt('/reports/7');
      const reason = await screen.findByText(text);
      expect(reason.closest('.banner')).toBeTruthy();
      patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
      gets = ['pending'];
      fetch.mockImplementationOnce(async () => json({ id: 7 }, 202));
      fireEvent.click(screen.getByRole('button', { name: retry }));
      await vi.waitFor(() => expect(screen.queryByText(text)).toBeNull());
      expect(
        await screen.findByText(REVIEW_RETRO.takeaway, {}, { timeout: 4000 }),
      ).toBeTruthy();
      expect(screen.queryByText(text)).toBeNull();
    },
  );

  it.each([
    ['ai_quota_exceeded', 'The AI provider’s limit is reached. Try later'],
    ['ai_unavailable', 'The AI provider is unavailable. Try later'],
  ] as const)(
    'a failed «Create again» (%s): the old text and the reason',
    async (error, text) => {
      gets = ['ready'];
      patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO, error };
      await renderAt('/reports/7');
      expect(
        (await screen.findByText(text)).closest('.report-bar'),
      ).toBeTruthy();
      expect(screen.getByText(REVIEW_RETRO.takeaway)).toBeTruthy();
    },
  );

  it('ready, then no AI on «Create again»: the text stays', async () => {
    gets = ['ready'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
    await renderAt('/reports/7');
    const again = await screen.findByRole('button', { name: 'Create again' });
    fetch.mockImplementationOnce(async () =>
      json({ error: { code: 'ai_not_configured' } }, 503),
    );
    fireEvent.click(again);
    await vi.waitFor(() =>
      expect(document.querySelector('.report-bar p')?.textContent).toBeTruthy(),
    );
    expect(screen.getByText(REVIEW_RETRO.takeaway)).toBeTruthy();
  });

  it('no consent on «Create again»: «Not now» leaves no error and the text stays (OCT-1135)', async () => {
    gets = ['ready'];
    patch = { data: BY_WEIGHT.slower, text: REVIEW_RETRO };
    await renderAt('/reports/7');
    const again = await screen.findByRole('button', { name: 'Create again' });
    fetch.mockImplementationOnce(denied);
    fireEvent.click(again);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull(),
    );
    expect(document.querySelector('.report-bar p')).toBeNull();
    expect(screen.getByText(REVIEW_RETRO.takeaway)).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Create again',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('an old report that failed keeps «Try again» at the bottom', async () => {
    gets = ['failed'];
    patch = { data: V1, text: null };
    await renderAt('/reports/7');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(retry.closest('.report-bar')).toBeTruthy();
  });

  it('a draft without AI: the notice, templates, «Share»', async () => {
    aiStatus = { recognition: 'not_configured' };
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    expect(await screen.findByText(/^Report without AI/)).toBeTruthy();
    expect(screen.getByText('Gaps in the diary')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create report' })).toBeNull();
    expect(document.querySelector('.report-bar button')).toBeTruthy();
  });

  it('a draft before sending: templates, no notice', async () => {
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    expect(await screen.findByText('Gaps in the diary')).toBeTruthy();
    expect(screen.queryByText(/^Report without AI/)).toBeNull();
  });

  it('an empty period: one card that opens the dates, no bottom panel', async () => {
    aiStatus = { recognition: 'not_configured' };
    periodMeals = [];
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    expect(
      await screen.findByText('There are no entries in this period'),
    ).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Period' })).toBeTruthy();
    expect(screen.queryByText('Key takeaway')).toBeNull();
    expect(screen.queryByText(/^Report without AI/)).toBeNull();
    expect(document.querySelector('.report-bar')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Pick another period' }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'Custom period' }),
    ).toBeTruthy();
  });
});

describe('a dish with parts (OCT-1425)', () => {
  it.each([`/report?from=${FROM}&to=${TO}`, '/reports/7'])(
    '%s: one frequent dish, its sheet has the days with the kcal of all parts',
    async (path) => {
      const part = (name: string, kcal: number) => ({
        name,
        grams: 200,
        kcal,
        partOf: { id: 'x', name: 'Siomay', illustration: 'plate' },
      });
      periodMeals = periodMeals.map((m) => ({
        ...m,
        items: [part('Tofu', 1500), part('Egg', 500)],
      }));
      // The saved report keeps the server's snapshot of the same meals.
      patch = {
        text: REVIEW_V2,
        data: {
          ...BY_WEIGHT.slower,
          dishes: dishesOf(
            periodMeals.map((m) => ({
              ...m,
              items: [{ name: 'Siomay', grams: 400, kcal: 2000 }],
            })),
          ),
        },
      };
      gets = ['ready'];
      await renderAt(path);
      const row = await screen.findByRole('button', { name: /^Siomay/ });
      expect(row.textContent).toContain('3 times');
      expect(row.textContent).toContain('2,000 kcal per serving');
      expect(screen.queryByText('Tofu')).toBeNull();
      fireEvent.click(row);
      const days = within(screen.getByRole('dialog')).getAllByRole('button', {
        name: /Lunch/,
      });
      expect(days).toHaveLength(3);
      expect(days[0]!.textContent).toMatch(/2,000/);
    },
  );
});

describe('draft by the account settings (OCT-953)', () => {
  const draft = () => renderAt(`/report?from=${FROM}&to=${TO}`);
  beforeEach(() => {
    weighings = ['2026-10-30', '2026-11-03', '2026-11-08'].map((date, i) => ({
      date,
      weightKg: 70 - i * 0.2,
    }));
  });

  it('weight off: no weight card or weight in the head, the switch is offered', async () => {
    settings = { reportWeight: false };
    await draft();
    expect(
      await screen.findByText('Weight is turned off in report settings.'),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Weight' })).toBeNull();
    expect(screen.getByText(/^Female, 36, 168/).textContent).not.toContain(
      'kg',
    );
  });

  it('profile off: only the weight in the head', async () => {
    settings = { reportProfile: false };
    await draft();
    expect(
      (await screen.findByText(/^69\.6.kg$/)).closest('.report__personal'),
    ).toBeTruthy();
    expect(screen.queryByText(/Female/)).toBeNull();
    expect(screen.getByRole('region', { name: 'Weight' })).toBeTruthy();
  });

  it('settings not loaded yet: nothing personal', async () => {
    await draft();
    expect(await screen.findByText('Key takeaway')).toBeTruthy();
    expect(screen.queryByText(/Female|kg$/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Weight' })).toBeNull();
    expect(
      screen.queryByText('Weight is turned off in report settings.'),
    ).toBeNull();
  });
});

describe('body composition in a draft (OCT-1376)', () => {
  const FAT_DOWN = /body fat fell by/;
  const BODY = /body fat fell by|Fat mass|Lean mass|Body composition/;
  const draft = () => renderAt('/report?from=2026-10-19&to=2026-11-15');
  beforeEach(() => {
    // The weight stands while the fat goes down: the body gives the main finding.
    weighings = Array.from({ length: 18 }, (_, i) => ({
      date: addDays('2026-10-13', i * 2),
      weightKg: 70,
      bodyFatPct: 30 - i * 0.2,
    }));
    periodMeals = Array.from({ length: 28 }, (_, i) =>
      meal(addDays('2026-10-19', i)),
    );
  });

  it('on: the card has it and the summary speaks of it', async () => {
    settings = { reportBody: true };
    await draft();
    expect((await screen.findAllByText(FAT_DOWN)).length).toBeGreaterThan(0);
    expect(screen.getByText('Fat mass')).toBeTruthy();
  });

  it('off: neither is there, the weight stays', async () => {
    settings = { reportBody: false };
    await draft();
    expect(await screen.findByRole('region', { name: 'Weight' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(BODY);
  });

  it('weight off: no body composition either', async () => {
    settings = { reportWeight: false, reportBody: true };
    await draft();
    expect(
      await screen.findByText('Weight is turned off in report settings.'),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Weight' })).toBeNull();
    expect(document.body.textContent).not.toMatch(BODY);
  });
});

describe('activity in a draft (OCT-1339)', () => {
  const STEP = /^Your quietest day is/;
  const TEXT = /^Less movement than usual: 300/;
  const draft = () => renderAt(`/report?from=${FROM}&to=${TO}`);
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });
  beforeEach(() => {
    settings = { reportWeight: false };
    energy = Array.from({ length: 35 }, (_, i) => ({
      date: addDays('2026-10-05', i),
      activeKcal: i < 28 ? 400 : i === 30 ? 240 : 310,
      final: true,
    }));
  });

  it('the item, its step and the section; the switch takes all away', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await draft();
    expect(await screen.findByText(TEXT)).toBeTruthy();
    expect(screen.getByText(STEP)).toBeTruthy();
    fireEvent.click(screen.getByText(TEXT));
    expect(
      document.querySelector<HTMLDetailsElement>('[data-section="activity"]')!
        .open,
    ).toBe(true);
    cleanup();
    settings = { reportWeight: false, reportActivity: false };
    await draft();
    expect(await screen.findByText('Key takeaway')).toBeTruthy();
    expect(screen.queryByText(TEXT)).toBeNull();
    expect(document.querySelector('[data-section="activity"]')).toBeNull();
  });

  it('a breakfast alone today: the item stays, no low intake warning (OCT-1494)', async () => {
    today = TO;
    // The floor is 1200 kcal: 1300 a day, 1129 together with today.
    periodMeals = Array.from({ length: 7 }, (_, i) => {
      const m = meal(addDays(FROM, i));
      const kcal = i < 6 ? 1300 : 100;
      return { ...m, kcal, items: m.items.map((x) => ({ ...x, kcal })) };
    });
    await draft();
    expect(await screen.findByText(/^Less movement than usual/)).toBeTruthy();
    expect(screen.queryByText(/below the safe minimum/)).toBeNull();
    cleanup();
    periodMeals = periodMeals.map((m, i) =>
      i < 6 ? { ...m, kcal: 1100 } : { ...m, kcal: 3000 },
    );
    await draft();
    expect(
      (await screen.findAllByText(/below the safe minimum/)).length,
    ).toBeGreaterThan(0);
  });

  it('E-12: with the weight off a fast loss still forbids the step, as on the server', async () => {
    weighings = ['2026-10-30', '2026-11-03', '2026-11-08'].map((date, i) => ({
      date,
      weightKg: 70 - i * 2,
    }));
    await draft();
    expect(await screen.findByText(TEXT)).toBeTruthy();
    expect(screen.queryByText(STEP)).toBeNull();
    expect(document.body.textContent).not.toMatch(/6[68]\s?kg/);
  });
});

describe('«Include activity?» (OCT-1341)', () => {
  const ASK = 'Include activity?';
  const serve = (activity: boolean | null) => {
    const copy = {
      consents: [{ providerKey: 'google', grantedAt: 1, activity }],
      server: {
        providerKey: 'google',
        provider: 'google',
        host: null,
        local: false,
      },
    };
    localStorage.setItem('oct.aiConsents.5', JSON.stringify(copy));
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url === '/api/ai/consents' && !init?.body
        ? Promise.resolve(json(copy))
        : fetch(url, init),
    );
  };
  const day = (final = true) => [
    { date: '2026-11-03', activeKcal: 300, final },
  ];
  const create = async () =>
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create report' }),
    );
  beforeEach(() => {
    sessionUser = { id: 5 };
    settings = {};
    energy = day();
    gets = ['ready'];
  });
  afterEach(() => {
    sessionUser = null;
  });

  it('closed without an answer: no report and no error, the button works again', async () => {
    serve(null);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    await create();
    await screen.findByText(ASK);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await vi.waitFor(() => expect(screen.queryByText(ASK)).toBeNull());
    expect(calls('POST', '/api/reports')).toHaveLength(0);
    expect(screen.queryByText(/went wrong|consent/i)).toBeNull();
    await create();
    fireEvent.click(await screen.findByRole('button', { name: 'Don’t send' }));
    await vi.waitFor(() =>
      expect(calls('POST', '/api/reports')).toHaveLength(1),
    );
  });

  it.each<[string, () => void]>([
    ['the switch off', () => (settings = { reportActivity: false })],
    ['no finished day', () => (energy = day(false))],
  ])('%s: not asked', async (_, given) => {
    given();
    serve(null);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    await create();
    await vi.waitFor(() =>
      expect(calls('POST', '/api/reports')).toHaveLength(1),
    );
    expect(screen.queryByText(ASK)).toBeNull();
  });

  it('«Create again» asks too; closing leaves the text and no error', async () => {
    serve(null);
    patch = { stale: true };
    await renderAt('/reports/7');
    const again = async () =>
      fireEvent.click(
        (await screen.findAllByRole('button', { name: 'Create again' }))[0]!,
      );
    await again();
    await screen.findByText(ASK);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await vi.waitFor(() => expect(screen.queryByText(ASK)).toBeNull());
    expect(screen.getByText('What to try')).toBeTruthy();
    expect(screen.queryByText(/went wrong/)).toBeNull();
    await again();
    expect(await screen.findByText(ASK)).toBeTruthy();
  });

  it.each([
    [true, true],
    [false, false],
    [null, false],
  ])('the line before the report, answer %s: names it %s', async (a, named) => {
    serve(a);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const line = await screen.findByText(/^The provider gets your meals/);
    expect(line.textContent!.includes('active calories')).toBe(named);
  });
});

describe('«Details» (OCT-938)', () => {
  const scroll = vi.fn();
  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
    patch = {
      data: BY_WEIGHT.slower,
      text: REVIEW_RETRO,
    };
    gets = ['ready'];
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('an item opens its section, scrolls to it and takes the focus there', async () => {
    const finding = BY_WEIGHT.slower.findings.find(
      (x) => x.details === 'calories',
    )!;
    patch.text = {
      ...REVIEW_RETRO,
      good: [{ ref: { finding: finding.id }, text: 'To the kcal', step: null }],
    };
    await renderAt('/reports/7');
    const row = (await screen.findByText('Details'))
      .closest('section')!
      .querySelector<HTMLDetailsElement>('[data-section="calories"]')!;
    expect(row.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'To the kcal' }));
    expect(row.open).toBe(true);
    expect(scroll.mock.contexts).toEqual([row]);
    expect(document.activeElement).toBe(row.querySelector('summary'));
    expect(document.querySelectorAll('details[open]')).toHaveLength(1);
  });

  it('days without entries lead to the calendar', async () => {
    await renderAt('/reports/7');
    fireEvent.click(
      await screen.findByRole('button', { name: /^3 days without entries/ }),
    );
    const calendar = document.querySelector('[data-section="calendar"]');
    expect(scroll.mock.contexts).toEqual([calendar]);
    expect(document.activeElement).toBe(calendar);
    expect(document.querySelector('details[open]')).toBeNull();
  });

  it('the order: conclusion, calendar, weight and review, «Details»', async () => {
    await renderAt('/reports/7');
    await screen.findByText('Details');
    expect(
      [...document.querySelector('.report__cols')!.children].map(
        (x) => x.classList[x.classList.length - 1],
      ),
    ).toEqual([
      'report__lead',
      'report__calendar',
      'report__review',
      'report-numbers',
    ]);
  });
});

describe('desktop layout (OCT-765)', () => {
  const desktop = (matches: boolean) =>
    vi.stubGlobal(
      'matchMedia',
      () =>
        ({
          matches,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  const top = (el: Element) => el.closest('.report__top');

  it('draft: Create report and the offline reason sit in the head', async () => {
    desktop(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', { name: 'Create report' });
    expect(top(button)).toBeTruthy();
    expect(top(screen.getByText('Can’t create a review offline'))).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: 'Create report' }),
    ).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('saved: the share button sits in the head', async () => {
    desktop(true);
    gets = ['ready'];
    await renderAt('/reports/7');
    const share = await screen.findByRole('button', {
      name: 'Share',
    });
    expect(top(share)).toBeTruthy();
    expect(top(screen.getByRole('heading', { level: 2, name: /Nov/ }))).toBe(
      top(share),
    );
  });

  it('phone: the actions follow the cards', async () => {
    desktop(false);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', { name: 'Create report' });
    expect(top(button)).toBeNull();
  });
});
