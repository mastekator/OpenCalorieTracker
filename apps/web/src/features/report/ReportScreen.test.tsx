import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { Route, Router, Switch } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { ReportMeal, ReportResponse } from '@oct/shared';
import { openUserDb, type Db } from '../../data/db';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { WEEK } from './fixtures';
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

vi.mock('../diary/useToday', () => ({ useToday: () => '2026-11-16' }));
let db: Db;
beforeAll(async () => {
  db = await openUserDb(1);
});
vi.mock('../../data/DataContext', () => ({
  useDb: () => db,
  usePeriod: () => [meal('2026-11-02'), meal('2026-11-03'), meal('2026-11-05')],
  useWeighings: () => [],
  useProfile: () => ({ profile: { goal: null } }),
  useNorm: () => ({ kcal: 2100, proteinG: 120, fatG: 70, carbsG: 240 }),
  useAiStatus: () => ({ status: undefined, loading: false, off: false }),
  useSettings: () => undefined,
}));
vi.mock('../../app/SessionContext', () => ({
  useSession: () => ({ user: null }),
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
  throw new Error(`unexpected ${method} ${url}`);
});
const calls = (method: string, url: string) =>
  fetch.mock.calls.filter(
    ([u, i]) => u === url && (i?.method ?? 'GET') === method,
  );

beforeEach(() => {
  vi.stubGlobal('fetch', fetch);
  fetch.mockClear();
  localStorage.clear();
  patch = {};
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
      <Router hook={memory.hook} searchHook={memory.searchHook}>
        <Switch>
          <Route path="/report" component={ReportScreen} />
          <Route path="/reports/:id">
            {({ id }) => <SavedReportScreen id={Number(id)} />}
          </Route>
        </Switch>
      </Router>
    </I18nProvider>,
  );
  return memory;
};

describe('report generation (OCT-743)', () => {
  it('Create report: POST, opens /reports/:id, polls until ready, then stops', async () => {
    gets = ['pending', 'ready'];
    const memory = await renderAt(`/report?from=${FROM}&to=${TO}`);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(
      await screen.findByRole('switch', { name: /Use my profile/ }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create report' }),
    );
    expect(await screen.findByText('Writing the review…')).toBeTruthy();
    expect(memory.history!.at(-1)).toBe('/reports/7');
    expect(
      JSON.parse(calls('POST', '/api/reports')[0]![1]!.body as string),
    ).toEqual({
      from: FROM,
      to: TO,
      today: '2026-11-16',
      useProfile: false,
      locale: 'en',
    });
    expect(localStorage.getItem('oct.reportUseProfile')).toBe('0');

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
    expect(await screen.findByText('Writing the review…')).toBeTruthy();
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
    expect(await screen.findByText('Writing the review…')).toBeTruthy();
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
    expect(await screen.findByText('Writing the review…')).toBeTruthy();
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

describe('weight card on a saved report (OCT-749)', () => {
  const ready = {
    happened: ['a', 'b', 'c'],
    weight: 'Down 0.8 kg by trend',
    toTry: ['d', 'e'],
  };

  it('shows text.weight once, in the weight card, not in «What happened»', async () => {
    gets = ['ready'];
    patch = { text: ready };
    await renderAt('/reports/7');
    const card = await screen.findByRole('region', { name: 'Weight' });
    expect(screen.getAllByText('Down 0.8 kg by trend')).toHaveLength(1);
    expect(card.textContent).toContain('Down 0.8 kg by trend');
    expect(
      screen.getAllByRole('listitem').map((li) => li.textContent),
    ).not.toContain('Down 0.8 kg by trend');
  });

  it('a v2 text (OCT-935) draws no AI lists and keeps the screen and sharing', async () => {
    gets = ['ready'];
    patch = {
      text: {
        v: 2,
        takeaway: 'Protein is short',
        weight: null,
        good: [],
        improve: [
          { ref: { finding: 'macro.protein' }, text: 'Short', step: null },
        ],
        gaps: [],
      },
    };
    await renderAt('/reports/7');
    expect(
      await screen.findByRole('button', { name: 'Download image' }),
    ).toBeTruthy();
    expect(screen.queryByText('What happened')).toBeNull();
    expect(screen.queryByText('Protein is short')).toBeNull();
  });

  it('has no weight card without the profile', async () => {
    gets = ['ready'];
    patch = { useProfile: false, text: { ...ready, weight: null } };
    await renderAt('/reports/7');
    expect(await screen.findByText('What to try')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Weight' })).toBeNull();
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

  it('draft: Create report and the offline reason sit in the head, the dishes under the AI card', async () => {
    desktop(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', { name: 'Create report' });
    expect(top(button)).toBeTruthy();
    expect(top(screen.getByText('Can’t create a review offline'))).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: 'Create report' }),
    ).toHaveLength(1);
    expect(
      screen.getByText('Dishes in the period').closest('.report__col'),
    ).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('saved: the share buttons sit in the head', async () => {
    desktop(true);
    gets = ['ready'];
    await renderAt('/reports/7');
    const download = await screen.findByRole('button', {
      name: 'Download image',
    });
    expect(top(download)).toBeTruthy();
    expect(top(screen.getByRole('heading', { level: 2, name: /Nov/ }))).toBe(
      top(download),
    );
  });

  it('phone: the actions follow the cards, the dishes stay in the numbers', async () => {
    desktop(false);
    await renderAt(`/report?from=${FROM}&to=${TO}`);
    const button = await screen.findByRole('button', { name: 'Create report' });
    expect(top(button)).toBeNull();
    expect(
      screen.getByText('Dishes in the period').closest('.report__col'),
    ).toBeNull();
  });
});
