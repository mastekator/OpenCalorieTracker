import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type {
  AdminAiStatus,
  AiTestKind,
  AiTestPhoto,
  AiTestRun,
} from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import type { AiDraftState } from '../../ui/AiSettingsForm/AiSettingsForm';
import { ToastProvider } from '../../ui/Toast/Toast';
import { ModelTest, POLL_MS } from './ModelTest';

const status: AdminAiStatus = {
  provider: 'google',
  providerName: 'Google Gemini',
  model: 'gemini-x',
  keySet: true,
  baseUrlHost: null,
  source: 'admin',
  keyLast4: 'a3F9',
  keyUnreadable: false,
  reportModel: null,
  savedInactive: false,
  rev: 1,
  state: 'ok',
  checkedAt: 0,
  allowUserKeys: true,
  userKeysLocked: false,
  userKeyCount: 0,
  chatgpt: null,
  refineLimit: null,
  testPhotoCount: 17,
  reportCaseCount: 7,
  fallback: null,
};
const draft: AiDraftState = {
  provider: 'google',
  baseUrl: '',
  apiKey: '',
  model: 'gemini-x',
};
const photo = (result: string): AiTestPhoto => ({
  file: 'banana.jpg',
  expected: 'banana; 70-160 kcal; exact',
  ...(result !== 'pending' &&
    result !== 'not_run' && {
      got: 'banana',
      kcal: 105,
      levels: 'exact',
      ms: 2800,
    }),
  result,
});
const ROW =
  '| google | gemini-x | 9/9 | 2026-11-18 | 2.8 s/photo; OCT v0.2.0, prompt 3 |';
const runOf = (patch: Partial<AiTestRun>): AiTestRun => ({
  id: 7,
  provider: 'google',
  model: 'gemini-x',
  status: 'done',
  stopReason: null,
  appVersion: '0.2.0',
  promptVersion: 3,
  kind: 'photos',
  testSet: 2,
  currentSet: 2,
  startedAt: 0,
  finishedAt: 1,
  inputTokens: 100,
  outputTokens: 20,
  costUsd: null,
  passed: 1,
  total: 1,
  msPerPhoto: 2800,
  photos: [photo('ok')],
  modelsMdRow: ROW,
  report: `## Model test\n\n${ROW}`,
  ...patch,
});

/** «AI provider» keeps the kind: here a state of its own. */
function Harness(
  props: Omit<ComponentProps<typeof ModelTest>, 'kind' | 'onKind'>,
) {
  const [kind, setKind] = useState<AiTestKind>('photos');
  return <ModelTest {...props} kind={kind} onKind={setKind} />;
}

/** Answers by path; a function answers each call anew. */
function serve(
  routes: Record<string, unknown | (() => Response | Promise<Response>)>,
) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const route = routes[key];
    if (route === undefined)
      return Response.json({ error: { code: 'not_found' } }, { status: 404 });
    return typeof route === 'function'
      ? (route as () => Response | Promise<Response>)()
      : Response.json(route);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function mount(
  onFinished?: () => void,
  d = draft,
  dirty = false,
  s = status,
) {
  render(
    <I18nProvider>
      <ToastProvider>
        <div data-testid="ready">
          <Harness status={s} draft={d} dirty={dirty} onFinished={onFinished} />
        </div>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByTestId('ready');
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Model test', () => {
  it.each([
    ['photos', { testPhotoCount: 0 }, 'Photos', 'Reports'],
    ['reports', { reportCaseCount: 0 }, 'Reports', 'Photos'],
  ])(
    'no %s to test: only the switch, the other kind still runs',
    async (_, patch, empty, other) => {
      serve({ 'GET /api/admin/ai/tests': [] });
      await mount(undefined, draft, false, { ...status, ...patch });
      const start = () =>
        screen.queryByRole('button', { name: /^(Test model|Check reports)$/ });
      fireEvent.click(screen.getByRole('radio', { name: empty }));
      expect(start()).toBeNull();
      expect(screen.getByText('Model test')).toBeTruthy();
      fireEvent.click(screen.getByRole('radio', { name: other }));
      expect(start()).toBeTruthy();
    },
  );

  it('neither set: no block', async () => {
    serve({ 'GET /api/admin/ai/tests': [] });
    await mount(undefined, draft, false, {
      ...status,
      testPhotoCount: 0,
      reportCaseCount: 0,
    });
    expect(screen.queryByText('Model test')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it.each(['', '   '])(
    'no model (%j): the target has no empty segment',
    async (model) => {
      serve({ 'GET /api/admin/ai/tests': [] });
      await mount(undefined, { ...draft, model }, true);
      const target = screen.getByText(/Google Gemini/).textContent!;
      expect(target).toMatch(/Google Gemini\u00a0· not saved$/);
      expect(target).not.toMatch(/·\s*·/);
    },
  );

  it('a complete run offers both copy buttons', async () => {
    serve({
      'GET /api/admin/ai/tests': [runOf({})],
      'GET /api/admin/ai/tests/7': runOf({}),
    });
    await mount();
    expect(await screen.findByText('Copy row for MODELS.md')).toBeTruthy();
    expect(screen.getByText('Copy full report')).toBeTruthy();
    expect(screen.getByText('1 of 1')).toBeTruthy();
  });

  it.each([
    [
      'stopped',
      { status: 'stopped', stopReason: 'auth_error' },
      'Test stopped: key or access error',
    ],
    [
      'stopped by the limit',
      { status: 'stopped', stopReason: 'quota_exceeded' },
      'Test stopped: the request limit is used up',
    ],
    ['interrupted', { status: 'interrupted' }, 'Interrupted by a restart'],
  ] as const)('a %s run has no copy buttons', async (_, patch, banner) => {
    const run = runOf({ ...patch, modelsMdRow: undefined, report: undefined });
    serve({
      'GET /api/admin/ai/tests': [run],
      'GET /api/admin/ai/tests/7': run,
    });
    await mount();
    expect(await screen.findByText(banner)).toBeTruthy();
    expect(screen.queryByText('Copy row for MODELS.md')).toBeNull();
    expect(screen.queryByText('Copy full report')).toBeNull();
  });

  it('counts the provider failures, a bad answer aside', async () => {
    const run = runOf({
      total: 4,
      photos: [
        'ok',
        'error ai_unavailable',
        'error ai_quota_exceeded',
        'error ai_invalid_response',
      ].map((result) => ({ ...photo(result), file: `${result}.jpg` })),
    });
    serve({
      'GET /api/admin/ai/tests': [run],
      'GET /api/admin/ai/tests/7': run,
    });
    await mount();
    expect(await screen.findByText('Provider failures: 2')).toBeTruthy();
    expect(screen.getAllByText('Provider error')).toHaveLength(2);
    expect(screen.getByText('No usable answer')).toBeTruthy();
  });

  it('without the clipboard the row opens in a sheet, selected', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    serve({
      'GET /api/admin/ai/tests': [runOf({})],
      'GET /api/admin/ai/tests/7': runOf({}),
    });
    await mount();
    fireEvent.click(await screen.findByText('Copy row for MODELS.md'));
    const sheet = await screen.findByRole('dialog', {
      name: 'Row for MODELS.md',
    });
    expect(sheet.querySelector('pre')?.textContent).toBe(ROW);
    expect(getSelection()?.toString()).toBe(ROW);
  });

  it('409 ai_test_running shows the run already going on', async () => {
    const running = runOf({
      id: 9,
      status: 'running',
      model: 'other-model',
      photos: [photo('ok'), photo('pending'), photo('pending')],
    });
    const fetch = serve({
      'GET /api/admin/ai/tests': [],
      'POST /api/admin/ai/tests': () =>
        Response.json(
          { error: { code: 'ai_test_running', details: { id: 9 } } },
          { status: 409 },
        ),
      'GET /api/admin/ai/tests/9': running,
    });
    await mount();
    // The set size comes from the server, never a fixed 9.
    expect(await screen.findByText(/^17 reference photos/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Test model' }));
    expect(
      await screen.findByText(
        /17 photos to the provider — 17 recognition requests/,
      ),
    ).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Run test' }));
    expect(await screen.findByText('Photo 2 of 3')).toBeTruthy();
    expect(
      await screen.findByText('A model test is already running'),
    ).toBeTruthy();
    const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(post![1]!.body as string)).toEqual({
      provider: 'google',
      model: 'gemini-x',
    });
  });

  it('back on the screen a running test shows its progress and polls until it ends', async () => {
    const running = runOf({ status: 'running', photos: [photo('pending')] });
    // The first read waits until fake timers are on, so the poll timer is a fake one.
    let release = () => {};
    const first = new Promise<Response>((resolve) => {
      release = () => resolve(Response.json(running));
    });
    let n = 0;
    const fetch = serve({
      'GET /api/admin/ai/tests': [running, runOf({ id: 3 })],
      'GET /api/admin/ai/tests/7': () =>
        n++ === 0 ? first : Response.json(runOf({})),
    });
    const onFinished = vi.fn();
    await mount(onFinished);
    await waitFor(() => expect(n).toBe(1));
    vi.useFakeTimers();
    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('Photo 1 of 1')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(screen.getByText('Copy row for MODELS.md')).toBeTruthy();
    const polls = () =>
      fetch.mock.calls.filter(([url]) => url === '/api/admin/ai/tests/7')
        .length;
    expect(polls()).toBe(2);
    expect(onFinished).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(polls()).toBe(2);
    expect(onFinished).toHaveBeenCalledTimes(1);
  });
});

describe('Model test: fallback target', () => {
  const fallback: NonNullable<AdminAiStatus['fallback']> = {
    provider: 'openai',
    providerName: 'OpenAI',
    model: 'gpt-4.1-mini',
    baseUrlHost: null,
    source: 'admin',
    keyLast4: '7c2e',
    keyUnreadable: false,
    savedInactive: false,
    state: 'ok',
    checkedAt: 0,
  };
  const render2 = (s: AdminAiStatus) =>
    render(
      <I18nProvider>
        <ToastProvider>
          <div data-testid="ready">
            <Harness status={s} draft={draft} dirty={false} />
          </div>
        </ToastProvider>
      </I18nProvider>,
    );

  it('no fallback: no segment', async () => {
    serve({ 'GET /api/admin/ai/tests': [] });
    await mount();
    expect(screen.queryByRole('radiogroup', { name: 'Testing' })).toBeNull();
  });

  it('«Fallback» tests the saved fallback with target fallback, no key sent', async () => {
    const fetch = serve({
      'GET /api/admin/ai/tests': [],
      'POST /api/admin/ai/tests': { id: 7 },
      'GET /api/admin/ai/tests/7': runOf({}),
    });
    render2({ ...status, fallback });
    fireEvent.click(await screen.findByRole('radio', { name: 'Fallback' }));
    // Only the id is monospaced (OCT-959).
    expect(
      screen.getByText('gpt-4.1-mini').parentElement!.textContent,
    ).toContain('OpenAI\u00a0· gpt-4.1-mini');
    fireEvent.click(screen.getByRole('button', { name: 'Test model' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Run test' }));
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true),
    );
    const post = fetch.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    )!;
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      target: 'fallback',
    });
  });

  describe('Reports (ADR-0059 §5)', () => {
    const reportRun = (patch: Partial<AiTestRun>) =>
      runOf({
        id: 8,
        kind: 'report',
        model: 'gpt-r',
        passed: 1,
        total: 2,
        modelsMdRow: undefined,
        report: undefined,
        photos: [
          { file: 'week-no-profile', expected: '', result: 'ok', problems: [] },
          {
            file: 'month-weight-ru',
            expected: '',
            result: 'number 1840 not in the input; weight text',
            problems: ['number 1840 not in the input', 'weight text'],
          },
        ],
        ...patch,
      });

    it('the switch tests the draft report model with target report', async () => {
      const fetch = serve({
        'GET /api/admin/ai/tests': [],
        'POST /api/admin/ai/tests': { id: 8 },
        'GET /api/admin/ai/tests/8': reportRun({}),
      });
      await mount(undefined, { ...draft, reportModel: 'gpt-r' }, true);
      fireEvent.click(await screen.findByRole('radio', { name: 'Reports' }));
      expect(screen.getByText(/7 reference diaries/)).toBeTruthy();
      expect(screen.getByText('gpt-r')).toBeTruthy();
      expect(screen.getByText(/not saved/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Check reports' }));
      expect(await screen.findByText('Check reports?')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Run test' }));
      expect(await screen.findByText('month-weight-ru')).toBeTruthy();
      const post = fetch.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
      )!;
      expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({
        provider: 'google',
        model: 'gemini-x',
        target: 'report',
        reportModel: 'gpt-r',
      });
      expect(screen.getByText('failed')).toBeTruthy();
      expect(screen.getByText('number 1840 not in the input')).toBeTruthy();
      expect(screen.getByText('weight text')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /MODELS\.md/ })).toBeNull();
    });

    it('a complete run copies its report and has no MODELS.md row (ADR-0089 §4)', async () => {
      const writeText = vi.fn(async () => {});
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      const run = reportRun({
        report: '## Model test',
        photos: [
          { file: 'week', expected: '', result: 'error ai_unavailable' },
        ],
      });
      serve({
        'GET /api/admin/ai/tests': [run],
        'GET /api/admin/ai/tests/8': run,
      });
      await mount();
      fireEvent.click(await screen.findByRole('radio', { name: 'Reports' }));
      fireEvent.click(await screen.findByText('Copy full report'));
      await waitFor(() =>
        expect(writeText).toHaveBeenCalledWith('## Model test'),
      );
      expect(screen.queryByText('Copy row for MODELS.md')).toBeNull();
      expect(screen.queryByText(/Provider failures/)).toBeNull();
    });

    it('no report model: the photo model, «same as photos»', async () => {
      serve({ 'GET /api/admin/ai/tests': [] });
      await mount();
      fireEvent.click(await screen.findByRole('radio', { name: 'Reports' }));
      expect(screen.getByText('gemini-x').parentElement!.textContent).toMatch(
        /gemini-x\u00a0· same as photos$/,
      );
      expect(screen.queryByRole('radiogroup', { name: 'Testing' })).toBeNull();
    });

    it('a running report run switches the card to Reports and locks the switch', async () => {
      serve({
        'GET /api/admin/ai/tests': [{ ...reportRun({}), status: 'running' }],
        'GET /api/admin/ai/tests/8': reportRun({
          status: 'running',
          photos: [
            { file: 'week-no-profile', expected: '', result: 'pending' },
          ],
        }),
      });
      await mount();
      expect(await screen.findByText('Report 1 of 1')).toBeTruthy();
      const reports = screen.getByRole('radio', { name: 'Reports' });
      expect(reports.getAttribute('aria-checked')).toBe('true');
      expect((reports as HTMLButtonElement).disabled).toBe(true);
    });
  });
});
