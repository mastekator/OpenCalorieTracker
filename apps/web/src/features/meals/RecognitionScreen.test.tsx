import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { Route, Router, Switch } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AiConsentProvider } from '../ai/AiConsent';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { MealEditScreen, type MealDraftState } from './MealEditScreen';
import { CAMPUR_MEAL, lastWhole } from './parts.fixtures';
import { RecognitionScreen, SLOW_MS, TIMEOUT_MS } from './RecognitionScreen';

const URL = '/api/photos/p1/recognize';
const EDIT = '/meal/new/edit?photo=p1';

const json = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status });
const dish = {
  name: 'Porridge',
  grams: 250,
  kcal: 300,
  proteinG: 8,
  fatG: 6,
  carbsG: 50,
  confidence: 0.9,
};
const ok = json(200, { dishes: [dish] });
const fail = (status: number, code: string) =>
  json(status, { error: { code } });
const dropped = () => {
  throw new TypeError('Failed to fetch');
};

const STATUS = '/api/ai/status';
let aiStatus: () => Response;
const BARCODES = '/api/photos/p1/barcodes';
let barcodes: () => Response;
const CODE = '4607012345678';
const product = {
  code: CODE,
  name: 'Greek yogurt 2%',
  brand: null,
  kcal100: 70,
  protein100: 9,
  fat100: 2,
  carbs100: 4,
  per: 'g',
  servingG: 140,
  servingText: null,
};
const codes = (...list: { code: string; result: unknown }[]) =>
  json(200, { codes: list });
const statusOf = (recognition: string) =>
  json(200, {
    recognition,
    interview: 'ready',
    providerName: null,
    baseUrlHost: null,
    refineLimit: null,
  });

/**
 * Answers fetch calls in order; a missing answer hangs until the request is aborted.
 * GET /api/ai/status and POST …/barcodes are answered by `aiStatus` and `barcodes`, not counted.
 */
function respond(...answers: (() => Response)[]) {
  const fetch = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const answer = answers[fetch.mock.calls.length - 1];
        if (answer) {
          try {
            resolve(answer());
          } catch (err) {
            reject(err);
          }
          return;
        }
        init.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        );
      }),
  );
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url === STATUS
      ? Promise.resolve(aiStatus())
      : url === BARCODES
        ? Promise.resolve(barcodes())
        : url === '/api/ai/consents'
          ? Promise.resolve(json(200, { consents: [], server: null })())
          : fetch(url, init),
  );
  return fetch;
}

const alertText = async () => (await screen.findByRole('alert')).textContent;

let visibility: DocumentVisibilityState = 'visible';
let online = true;

async function setup(path = '/meal/new?photo=p1') {
  const location = memoryLocation({ path, record: true });
  await renderLoaded(
    <I18nProvider>
      <Router hook={location.hook} searchHook={location.searchHook}>
        <Switch>
          <Route path="/meal/new">
            <RecognitionScreen photoId="p1" />
          </Route>
          <Route>
            <p>Elsewhere</p>
          </Route>
        </Switch>
      </Router>
    </I18nProvider>,
  );
  return location;
}

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  aiStatus = statusOf('ready');
  barcodes = codes();
  visibility = 'visible';
  online = true;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility,
  );
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RecognitionScreen', () => {
  it('opens the edit screen with the dishes at once (AC-0.1)', async () => {
    const fetch = respond(ok);
    const location = await setup();
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it.each([
    ['ai_unavailable', 503, 'AI is unavailable right now', 'Try again'],
    ['internal', 500, 'AI is unavailable right now', 'Try again'],
    ['too_many_attempts', 429, 'AI is unavailable right now', 'Try again'],
    ['ai_quota_exceeded', 429, 'AI request limit reached', 'Close'],
    ['ai_invalid_response', 502, 'Couldn’t recognize the photo', 'Try again'],
  ])(
    '%s → its own state and text (AC-6.1)',
    async (code, status, title, cta) => {
      respond(fail(status, code));
      await setup();
      const alert = await screen.findByRole('alert');
      expect(alert?.textContent).toContain(title);
      expect(screen.getByRole('button', { name: cta })).toBeTruthy();
      expect(document.activeElement?.textContent).toContain(title);
    },
  );

  it.each([
    [
      'own_key',
      'ai_unavailable',
      503,
      'Your key doesn’t work',
      'AI settings',
      'auth_error',
    ],
    [
      'own_key',
      'ai_unavailable',
      503,
      'AI is unavailable right now',
      'Try again',
    ],
    [
      'own_key',
      'ai_quota_exceeded',
      429,
      'Your key’s limit is used up',
      'Close',
    ],
    ['server', 'ai_unavailable', 503, 'Server AI is unavailable', 'Try again'],
    ['server', 'ai_quota_exceeded', 429, 'AI request limit reached', 'Close'],
  ])(
    '%s %s → says whose AI failed (ADR-0031 §2)',
    async (aiSource, code, status, title, cta, reason?: string) => {
      respond(json(status, { error: { code, details: { aiSource, reason } } }));
      const location = await setup();
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain(title);
      expect(!!screen.queryByRole('button', { name: 'AI settings' })).toBe(
        !!reason,
      );
      fireEvent.click(screen.getByRole('button', { name: cta }));
      if (cta === 'AI settings')
        expect(location.history.at(-1)).toBe('/settings/ai');
    },
  );

  it('an expired photo offers retake, not retry', async () => {
    respond(fail(410, 'photo_expired'));
    await setup();
    expect(await alertText()).toContain('The full photo is no longer stored');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Retake' })).toBeTruthy();
  });

  it('an empty list → no food found (E-7.1)', async () => {
    respond(json(200, { dishes: [] }));
    await setup();
    expect(await alertText()).toContain('No food found in the photo');
  });

  it('no consent, «Not now» → manual entry with the photo, no second request (OCT-178 2.4)', async () => {
    const fetch = respond(
      json(403, {
        error: {
          code: 'ai_consent_required',
          details: {
            providerKey: 'openai',
            provider: 'openai',
            aiSource: 'server',
          },
        },
      }),
      ok, // must not be asked for
    );
    const location = memoryLocation({
      path: '/meal/new?photo=p1',
      record: true,
    });
    await renderLoaded(
      <I18nProvider>
        <SessionContext.Provider
          value={{
            user: { id: 1 } as MeResponse,
            refresh: async () => {},
            signedIn: async () => {},
            logout: async () => {},
          }}
        >
          <AiConsentProvider>
            <Router hook={location.hook} searchHook={location.searchHook}>
              <Route path="/meal/new">
                <RecognitionScreen photoId="p1" />
              </Route>
            </Router>
          </AiConsentProvider>
        </SessionContext.Provider>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('AI not configured → the edit screen with manual entry', async () => {
    respond(fail(409, 'ai_not_configured'));
    const location = await setup();
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
  });

  it.each(['not_configured', 'no_vision'])(
    'AI %s → the edit screen without a recognize request (AC-5.6, AC-6.6)',
    async (recognition) => {
      aiStatus = statusOf(recognition);
      const fetch = respond(ok);
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('recognizes anyway when the AI status is unknown', async () => {
    aiStatus = fail(500, 'internal');
    const fetch = respond(ok);
    const location = await setup();
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('passes the day of «Add an entry for this day» on to the edit screen (AC-2.11)', async () => {
    respond(ok);
    const location = await setup('/meal/new?photo=p1&date=2026-11-10');
    await waitFor(() =>
      expect(location.history.at(-1)).toBe(`${EDIT}&date=2026-11-10`),
    );
  });

  it('after 10 s shows «taking longer» and manual entry (E-7.5)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond();
    await setup();
    expect(screen.queryByText(/Taking longer than usual/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(SLOW_MS));
    expect(screen.getByText(/Taking longer than usual/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enter manually' })).toBeTruthy();
  });

  it('gives up after both AI attempts (primary and fallback) with «unavailable»', async () => {
    expect(TIMEOUT_MS).toBeGreaterThan(120_000);
    const timeout = new AbortController();
    const spy = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(timeout.signal);
    respond();
    await setup();
    expect(spy).toHaveBeenCalledWith(TIMEOUT_MS);
    act(() => timeout.abort(new DOMException('timed out', 'TimeoutError')));
    expect(await alertText()).toContain('AI is unavailable right now');
  });

  it('cancel aborts the request and ignores a late answer (AC-2.5)', async () => {
    let answer!: (res: Response) => void;
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      () => new Promise((resolve) => (answer = resolve)),
    );
    vi.stubGlobal('fetch', fetch);
    const location = await setup();
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    await screen.findByText('Elsewhere');
    expect(fetch.mock.calls[0]![1].signal!.aborted).toBe(true);
    answer(ok());
    await new Promise((r) => setTimeout(r, 0));
    expect(location.history.at(-1)).toBe('/');
  });

  it('retries once on the same photo when back from the background (E-7.8)', async () => {
    visibility = 'hidden';
    const fetch = respond(dropped, ok);
    const location = await setup();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(fetch).toHaveBeenCalledTimes(1); // waits while hidden
    visibility = 'visible';
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]![0]).toBe(URL);
  });

  it('a second drop ends in «unavailable», not an endless spinner', async () => {
    const fetch = respond(dropped, dropped);
    await setup();
    expect(await alertText()).toContain('AI is unavailable right now');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('offline → «no connection», then recognizes once online', async () => {
    online = false;
    const fetch = respond(dropped, ok);
    const location = await setup();
    expect(await alertText()).toContain('No connection');
    online = true;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('«Try again» sends the same photo again (AC-6.4)', async () => {
    const fetch = respond(fail(503, 'ai_unavailable'), ok);
    const location = await setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([URL, URL]);
  });

  describe('barcodes (OCT-313 §1)', () => {
    it('passes the question about a whole dish on (OCT-1427)', async () => {
      const wholeQuestions = [
        {
          partOfId: 'a',
          guess: 0,
          options: [
            { label: 'Bowl', name: 'Bowl' },
            { label: 'Mine', name: 'Mine', recipeId: 1 },
          ],
        },
      ];
      respond(json(200, { dishes: [dish], wholeQuestions }));
      const location = await setup();
      await waitFor(() =>
        expect(location.state).toMatchObject({ wholeQuestions }),
      );
    });

    it('a dish next to a package reaches the edit screen as one dish, with its question and last time (OCT-1426)', async () => {
      barcodes = codes({
        code: CODE,
        result: { product, from: 'off', off: 'found' },
      });
      respond(
        json(200, {
          dishes: [
            { ...dish, name: 'Yogurt', barcode: CODE },
            ...CAMPUR_MEAL.dishes,
          ],
          questions: [],
          wholeQuestions: CAMPUR_MEAL.wholeQuestions,
        }),
      );
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      const state = location.state as Extract<
        MealDraftState,
        { dishes: unknown }
      >;
      cleanup();

      vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          names?: string[];
          dishes?: unknown[];
        };
        return Response.json(
          url === '/api/dishes/previous-whole'
            ? body.names!.map(() => lastWhole(CAMPUR_MEAL.dishes, 1.5))
            : (body.dishes ?? []).map(() => null),
        );
      });
      await renderLoaded(
        <I18nProvider>
          <ToastProvider>
            <MealEditScreen
              dishes={state.dishes}
              questions={state.questions}
              wholeQuestions={state.wholeQuestions}
              units="metric"
              recognition="ready"
              onSave={async () => {}}
              onClose={() => {}}
            />
          </ToastProvider>
        </I18nProvider>,
      );
      const folded = screen.getByRole('button', { name: /^Nasi campur, / });
      expect(folded.getAttribute('aria-label')).toContain('5 parts');
      expect(folded.getAttribute('aria-expanded')).toBe('false');
      expect(screen.getByText('Greek yogurt 2%')).toBeTruthy();
      expect(screen.queryByText('Steamed rice')).toBeNull();
      expect(
        screen.getByRole('radiogroup', { name: /What is it\?/ }),
      ).toBeTruthy();
      expect(
        await screen.findByRole('group', { name: /Replaces all parts/ }),
      ).toBeTruthy();
    });

    it('glues the AI dishes with the product found by its barcode (ADR-0034 §2)', async () => {
      barcodes = codes({
        code: CODE,
        result: { product, from: 'off', off: 'found' },
      });
      respond(
        json(200, {
          dishes: [
            { ...dish, barcode: CODE },
            { ...dish, name: 'Bread' },
          ],
        }),
      );
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(location.state).toEqual({
        dishes: [
          expect.objectContaining({
            name: 'Greek yogurt 2%',
            grams: 140,
            source: 'barcode',
            barcode: CODE,
          }),
          expect.objectContaining({ name: 'Bread', source: 'ai' }),
        ],
        codes: [expect.objectContaining({ code: CODE })],
      });
    });

    it('shows the steps while the AI reads the photo', async () => {
      barcodes = codes({
        code: CODE,
        result: { product: null, from: null, off: 'down' },
      });
      respond();
      await setup();
      const steps = await screen.findByRole('list', {
        name: 'Recognition steps',
      });
      await waitFor(() =>
        expect(steps.textContent).toContain(
          'Not responding — reading the label',
        ),
      );
      expect(steps.textContent).toContain(CODE);
      expect(steps.textContent).toContain(
        'Nutrition table on the package and the rest of the food',
      );
    });

    it('with Open Food Facts off the AI reads the label (1.5)', async () => {
      barcodes = codes({
        code: CODE,
        result: { product: null, from: null, off: 'disabled' },
      });
      respond();
      await setup();
      const steps = await screen.findByRole('list', {
        name: 'Recognition steps',
      });
      await waitFor(() =>
        expect(steps.textContent).toContain(
          'Nutrition table on the package and the rest of the food',
        ),
      );
    });

    it('a failed barcode read says steps 1–2 are skipped, states are spoken', async () => {
      barcodes = fail(500, 'internal');
      respond();
      await setup();
      const steps = await screen.findByRole('list', {
        name: 'Recognition steps',
      });
      await waitFor(() =>
        expect(steps.textContent).toBe(
          'BarcodeSkippedOpen Food FactsSkippedAI reads the photoin progress',
        ),
      );
    });

    it('a failed barcode read skips steps 1–2, the AI dishes go on (OCT-16)', async () => {
      barcodes = fail(500, 'internal');
      respond(ok);
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(location.state).toEqual({
        dishes: [expect.objectContaining({ name: 'Porridge', source: 'ai' })],
        codes: [],
      });
    });

    it('without AI a found product opens the edit screen, no recognize (AC-4.7)', async () => {
      aiStatus = statusOf('not_configured');
      barcodes = codes({
        code: CODE,
        result: { product, from: 'mine', off: 'skipped' },
      });
      const fetch = respond(ok);
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(location.state).toEqual({
        dishes: [expect.objectContaining({ source: 'barcode', from: 'mine' })],
        codes: [expect.objectContaining({ code: CODE })],
      });
      expect(fetch).not.toHaveBeenCalled();
    });

    it('without AI a code not found → manual entry with it (3.4)', async () => {
      aiStatus = statusOf('no_vision');
      barcodes = codes({
        code: CODE,
        result: { product: null, from: null, off: 'missing' },
      });
      respond();
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(location.state).toEqual({ manual: 'no_vision', barcode: CODE });
    });

    it('a 409 from recognize goes the same way without AI', async () => {
      aiStatus = fail(500, 'internal');
      barcodes = codes({
        code: CODE,
        result: { product: null, from: null, off: 'disabled' },
      });
      respond(fail(409, 'ai_not_configured'));
      const location = await setup();
      await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
      expect(location.state).toEqual({
        manual: 'not_configured',
        barcode: CODE,
      });
    });

    describe('recognize fails, a found product is kept (OCT-348)', () => {
      const found = () =>
        (barcodes = codes({
          code: CODE,
          result: { product, from: 'off', off: 'found' },
        }));
      const keptOnEdit = async () => {
        const location = await setup();
        await waitFor(() => expect(location.history.at(-1)).toBe(EDIT));
        expect(location.state).toEqual({
          dishes: [
            expect.objectContaining({ source: 'barcode', barcode: CODE }),
          ],
          codes: [expect.objectContaining({ code: CODE })],
        });
      };

      it('quota exceeded → the edit screen with the product', async () => {
        found();
        respond(fail(429, 'ai_quota_exceeded'));
        await keptOnEdit();
      });

      it('a timeout → the edit screen with the product', async () => {
        found();
        const timeout = new AbortController();
        vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
        respond();
        const kept = keptOnEdit();
        await waitFor(() => expect(AbortSignal.timeout).toHaveBeenCalled());
        act(() => timeout.abort(new DOMException('timed out', 'TimeoutError')));
        await kept;
      });

      it('nothing found → the error screen as before', async () => {
        barcodes = codes({
          code: CODE,
          result: { product: null, from: null, off: 'missing' },
        });
        respond(fail(429, 'ai_quota_exceeded'));
        await setup();
        expect(await alertText()).toContain('AI request limit reached');
      });
    });
  });
});

describe('RecognitionScreen before the photo is uploaded (OCT-370)', () => {
  it('shows the local preview and asks the server nothing', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await renderLoaded(
      <I18nProvider>
        <RecognitionScreen
          pending={{ url: 'blob:photo', status: 'upload_failed' }}
        />
      </I18nProvider>,
    );
    expect(await alertText()).toContain('Couldn’t upload the photo');
    expect(
      document.querySelector('.recog__photo img')?.getAttribute('src'),
    ).toBe('blob:photo');
    expect(fetch).not.toHaveBeenCalled();
  });
});
