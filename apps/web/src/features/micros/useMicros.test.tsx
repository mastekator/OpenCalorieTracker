import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DayMicrosResponse, Meal, MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider, useMeals } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { patchMeal } from '../../data/outbox';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { AiConsentProvider } from '../ai/AiConsent';
import { useMicros } from './useMicros';

const USER = { id: 1272, email: 'a@example.com' } as MeResponse;
const DAY = '2026-12-03';
const OTHER = '2026-12-02';

const dish = (name: string, over = {}) => ({
  name,
  grams: 100,
  unit: 'g',
  kcal: 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  source: 'ai',
  micros: null,
  ...over,
});
const meal = (id: number, localDate: string, items: object[]) =>
  ({
    id,
    clientId: `m${id}`,
    eatenAt: `${localDate}T08:00:00.000Z`,
    tzOffsetMin: 0,
    localDate,
    mealType: 'lunch',
    photo: null,
    recalcOffer: false,
    items,
    kcal: 200,
    proteinG: 2,
    fatG: 2,
    carbsG: 2,
    editRev: id,
  }) as unknown as Meal;

const MEALS = [
  meal(1, DAY, [dish('Plov'), dish('Chak-chak')]),
  meal(2, OTHER, [dish('Borscht')]),
];
const ESTIMATED = meal(1, DAY, [
  dish('Plov', { micros: { ironMg: 3, photo: {} } }),
  dish('Chak-chak'),
]);
const DONE: DayMicrosResponse = {
  estimated: 1,
  total: 2,
  missed: ['Chak-chak'],
  edited: [],
};
const fail = (status: number, code: string, details?: object) =>
  Response.json({ error: { code, message: code, details } }, { status });

/** Every request but GETs, in order. */
let sent: string[];
/** Answers of the estimate, by turn. */
let answers: (() => Response | Promise<Response>)[];
let patch: () => Response;
let page: object[];
let aiStatus: object;

const syncPage = (rev: number, meals: Meal[]) => ({
  rev,
  more: false,
  meals,
  deletedMealClientIds: [],
});

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  sent = [];
  answers = [() => Response.json(DONE)];
  patch = () => Response.json({ ...MEALS[0], mealType: 'dinner' });
  page = [{ ...syncPage(1, MEALS) }];
  aiStatus = {
    recognition: 'ready',
    interview: 'ready',
    providerName: 'AI',
    baseUrlHost: null,
    refineLimit: null,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (method !== 'GET') sent.push(`${method} ${url}`);
      if (url === '/api/ai/day-micros') return answers.shift()!();
      if (url === '/api/ai/consents')
        return method === 'POST'
          ? new Response(null, { status: 204 })
          : Response.json({ consents: [], server: null, fallback: null });
      if (method === 'PATCH') return patch();
      if (url === '/api/ai/status') return Response.json(aiStatus);
      if (url.startsWith('/api/sync'))
        return Response.json({
          ...(page.shift() ?? syncPage(9, [])),
          settings: {
            locale: 'en',
            theme: 'system',
            microsEnabled: true,
            units: 'metric',
          },
        });
      return Response.json({ products: [] });
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
  localStorage.clear();
});

function Day({ date }: { date: string }) {
  const { line, sheet } = useMicros(
    date,
    useMeals(date),
    [],
    false,
    () => {},
    () => {},
  );
  return (
    <>
      {line}
      {sheet}
    </>
  );
}

const app = (date: string) => (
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
          <Day date={date} />
        </AiConsentProvider>
      </DataProvider>
    </SessionContext>
  </I18nProvider>
);

const open = async () =>
  fireEvent.click(
    await screen.findByRole('button', { name: /^Fiber and micro/ }),
  );
const close = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
const ACTION = { name: 'Estimate vitamins and minerals' };
const tap = async () =>
  fireEvent.click(await screen.findByRole('button', ACTION));
const asks = () => sent.filter((s) => s === 'POST /api/ai/day-micros').length;

/** The estimate answers only after `release`. */
function hold(response = () => Response.json(DONE)) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  answers = [() => gate.then(response)];
  return () => act(async () => release());
}

it('one tap is one request; opening sends none; the result replaces the button until the next opening', async () => {
  const release = hold();
  render(app(DAY));
  await open();
  const button = await screen.findByRole('button', ACTION);
  expect(screen.getByText(/2.photo dishes without data/)).toBeTruthy();
  expect(asks()).toBe(0);

  page = [syncPage(2, [ESTIMATED])];
  fireEvent.click(button);
  fireEvent.click(button);
  const busy = await screen.findByRole('button', { name: /^Estimating 2/ });
  expect(busy.getAttribute('aria-busy')).toBe('true');
  await waitFor(() => expect(asks()).toBe(1));
  await release();

  const title = await screen.findByText(/^1 of 2.dishes estimated$/);
  const status = title.closest('[role=status]')!;
  expect(status.textContent).toContain('No data: “Chak-chak”.');
  expect(screen.queryByRole('button', ACTION)).toBeNull();
  expect(await screen.findByRole('button', { name: /^Iron/ })).toBeTruthy();

  close();
  await open();
  await screen.findByRole('button', ACTION);
  expect(screen.getByText(/1.photo dish without data/)).toBeTruthy();
  expect(asks()).toBe(1);
});

it.each([
  [
    'AI is not set up',
    () => (aiStatus = { ...aiStatus, recognition: 'not_configured' }),
  ],
  [
    'nothing to estimate',
    () =>
      (page = [
        syncPage(1, [meal(1, DAY, [dish('Plov', { source: 'manual' })])]),
      ]),
  ],
])('no card: %s', async (_, prepare) => {
  prepare();
  render(app(DAY));
  await open();
  await screen.findByText(/Too little data — the total/);
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith('/api/ai/status', expect.anything()),
  );
  await act(async () => {});
  expect(screen.queryByRole('button', ACTION)).toBeNull();
});

it('the card is there for a photo dish with only fiber', async () => {
  const plov = dish('Plov', { micros: { fiberG: 2, photo: {} } });
  page = [syncPage(1, [meal(1, DAY, [plov])])];
  render(app(DAY));
  await open();
  await screen.findByRole('button', ACTION);
  expect(screen.getByText(/1.photo dish without data/)).toBeTruthy();
});

it('a closed sheet: the estimate goes on, and the next opening shows how it ended', async () => {
  const release = hold();
  render(app(DAY));
  await open();
  await tap();
  await waitFor(() => expect(asks()).toBe(1));
  close();
  page = [syncPage(2, [ESTIMATED])];
  await release();
  await waitFor(async () => {
    const db = await openUserDb(USER.id);
    const saved = await db.get('meals', 'm1');
    db.close();
    expect(saved!.items[0]!.micros).toMatchObject({ ironMg: 3 });
  });
  await open();
  expect(await screen.findByText(/^1 of 2.dishes/)).toBeTruthy();
});

it('the state belongs to its day', async () => {
  const release = hold();
  const view = render(app(DAY));
  await open();
  await tap();
  await waitFor(() => expect(asks()).toBe(1));
  close();

  view.rerender(app(OTHER));
  await open();
  await screen.findByText(/1.photo dish without data/);
  expect(screen.getByRole('button', ACTION)).toBeTruthy();
  close();

  view.rerender(app(DAY));
  await open();
  await screen.findByRole('button', { name: /^Estimating 2/ });
  close();
  view.rerender(app(OTHER));
  await release();
  await open();
  await screen.findByRole('button', ACTION);
  expect(screen.queryByText(/estimated$/)).toBeNull();
  close();

  view.rerender(app(DAY));
  await open();
  await screen.findByText(/^1 of 2.dishes/);
});

it('asks for consent, then goes on; «Not now» brings the button back with no error', async () => {
  const refused = () =>
    fail(403, 'ai_consent_required', {
      providerKey: 'google',
      provider: 'google',
      aiSource: 'server',
    });
  answers = [refused, refused, () => Response.json(DONE)];
  render(app(DAY));
  await open();
  await tap();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await tap();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /^Allow/ }));
  await screen.findByText(/^1 of 2.dishes/);
  expect(asks()).toBe(3);
});

it('an error is an alert with its usual words; «Try again» asks again', async () => {
  answers = [
    () => fail(503, 'ai_unavailable'),
    () => fail(429, 'ai_quota_exceeded'),
    () => Response.json(DONE),
  ];
  render(app(DAY));
  await open();
  await tap();
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('AI didn’t respond');
  expect(alert.textContent).toContain('Your entries haven’t changed.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('The AI provider’s limit is reached. Try later');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText(/^1 of 2.dishes/);
});

it('focus stays in the card: error, «Try again», result', async () => {
  answers = [() => fail(503, 'ai_unavailable')];
  render(app(DAY));
  await open();
  const button = await screen.findByRole('button', ACTION);
  button.focus();
  fireEvent.click(button);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(document.activeElement).toBe(retry);

  const release = hold();
  page = [syncPage(2, [ESTIMATED])];
  fireEvent.click(retry);
  const busy = await screen.findByRole('button', { name: /^Estimating 2/ });
  expect(document.activeElement).toBe(busy);
  await release();
  const title = await screen.findByText(/^1 of 2.dishes/);
  expect(document.activeElement).toBe(
    title.closest('[role=status]')!.parentElement,
  );
});

it('sends the queue first; with an edit of the day unsent AI is not asked', async () => {
  render(app(DAY));
  await open();
  await screen.findByRole('button', ACTION);
  patch = () => fail(500, 'internal');
  const db = await openUserDb(USER.id);
  await act(() => patchMeal(db, 'm1', { mealType: 'dinner' }));
  db.close();
  await tap();
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Can’t reach the server');
  expect(alert.textContent).not.toContain('haven’t changed');
  expect(asks()).toBe(0);

  patch = () => Response.json({ ...MEALS[0], mealType: 'dinner' });
  sent = [];
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText(/^1 of 2.dishes/);
  expect(sent).toEqual(['PATCH /api/meals/1', 'POST /api/ai/day-micros']);
});

it('answered but not pulled is still a result, not an error', async () => {
  render(app(DAY));
  await open();
  await screen.findByRole('button', ACTION);
  const real = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).startsWith('/api/sync') && asks())
      throw new TypeError('offline');
    return real(url, init);
  });
  await tap();
  await screen.findByText(/^1 of 2.dishes/);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('offline the button is disabled with the reason under it', async () => {
  render(app(DAY));
  await open();
  await screen.findByRole('button', ACTION);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void dispatchEvent(new Event('offline')));
  expect(
    (await screen.findByRole<HTMLButtonElement>('button', ACTION)).disabled,
  ).toBe(true);
  expect(screen.getByText('You need to be online to ask AI.')).toBeTruthy();
  vi.restoreAllMocks();
});
