import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import {
  addDays,
  NO_DIET,
  type Diet,
  type Meal,
  type MeResponse,
  type Offer,
  type OfferItem,
  type ProfileResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider, useMeals } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { pull } from '../../data/sync';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { SplitOffers } from './SplitOffers';

const USER = 63;
const today = localToday();
const yesterday = addDays(today, -1);
const at = (day: string, time: string) =>
  new Date(`${day}T${time}:00`).toISOString();
const inHours = (h: number) =>
  new Date(Date.now() + h * 3600_000).toISOString();

const dish = (over: Partial<OfferItem> = {}): OfferItem => ({
  name: 'Pizza',
  grams: 200,
  unit: null,
  kcal: 500,
  proteinG: 22,
  fatG: 18,
  carbsG: 62,
  micros: null,
  illustration: 'pizza',
  estimated: true,
  ...over,
});
const offer = (id: number, over: Partial<Offer> = {}): Offer => ({
  id,
  fromName: 'Anna',
  eatenAt: at(yesterday, '19:20'),
  mealType: 'dinner',
  prevDay: false,
  photo: null,
  expiresAt: inHours(24),
  items: [
    dish(),
    dish({ name: 'Tuna salad', grams: 125, kcal: 155, estimated: false }),
  ],
  ...over,
});
const mealOf = (id: number, body: Partial<Meal>) =>
  ({
    id,
    clientId: `offer-${id}`,
    items: [],
    kcal: 655,
    photo: null,
    ...body,
  }) as unknown as Meal;

type Call = { url: string; body?: Partial<Meal> };
let calls: Call[];
/** What the server says waits; every sync sends it. */
let offers: Offer[];
let answer: (call: Call) => Response | Promise<Response>;
let db: Db;

const closed = (status: string) =>
  Response.json(
    { error: { code: 'offer_closed', details: { status } } },
    { status: 409 },
  );
/** Accepts or declines as the server does. */
const good = ({ url, body }: Call) => {
  const id = Number(url.split('/')[3]);
  offers = offers.filter((o) => o.id !== id);
  return url.endsWith('/decline')
    ? new Response(null, { status: 204 })
    : Response.json(mealOf(id, body!), { status: 201 });
};

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  calls = [];
  offers = [];
  answer = good;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
        offers,
      });
    if (!url.startsWith('/api/offers')) return new Promise<Response>(() => {});
    const call = {
      url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    return answer(call);
  });
  db = await openUserDb(USER);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  db.close();
  await clearLocal(USER);
  localStorage.clear();
});

/** The diary beside the card: which meals the device has. */
function Meals() {
  const meals = [...(useMeals(yesterday) ?? []), ...(useMeals(today) ?? [])];
  return <output>{meals.map((m) => m.clientId).join()}</output>;
}

async function show(list: Offer[], diet?: Diet) {
  offers = list;
  if (diet) await db.put('kv', { rev: 1, diet } as ProfileResponse, 'profile');
  const user = { id: USER, locale: 'en', name: 'Alex' } as MeResponse;
  const { hook, history, navigate } = memoryLocation({
    path: '/',
    record: true,
  });
  render(
    <Router hook={hook}>
      <I18nProvider>
        <ToastProvider>
          <SessionContext
            value={{
              user,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={user}>
              <h1 tabIndex={-1}>Today</h1>
              <Route path="/">
                <SplitOffers today={today} units="metric" />
              </Route>
              <Meals />
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>
    </Router>,
  );
  if (list.length)
    await screen.findByRole('region', { name: `Offer: ${list[0]!.fromName}` });
  return { history, navigate };
}
const press = (name: string | RegExp, root: HTMLElement = document.body) =>
  fireEvent.click(within(root).getByRole('button', { name }));
const card = () => screen.getByRole('region', { name: /^Offer/ });
const gone = () =>
  waitFor(() =>
    expect(screen.queryByRole('region', { name: /^Offer/ })).toBeNull(),
  );

it('shows only the given part and logs it in one tap, as it is', async () => {
  const { history } = await show([offer(1)]);
  expect(card().textContent).toMatch(/Anna is sharing with you/);
  expect(card().textContent).toMatch(/Pizza, Tuna salad/);
  expect(card().textContent).toMatch(/655\s*kcal · 325\s*g/);
  expect(card().textContent).toMatch(/Dinner\s*· yesterday, 7:20/);
  expect(card().textContent).not.toMatch(/restrictions/);
  const button = screen.getByRole('button', { name: 'Accept' });
  fireEvent.click(button);
  fireEvent.click(button); // a double tap is one request
  await screen.findByText('Logged: dinner, yesterday');
  expect(calls).toEqual([
    {
      url: '/api/offers/1/accept',
      body: {
        eatenAt: at(yesterday, '19:20'),
        tzOffsetMin: expect.any(Number),
        localDate: yesterday,
        mealType: 'dinner',
      },
    },
  ]);
  expect(card).toThrow();
  press('Open');
  expect(history.at(-1)).toBe('/meal/offer-1');
});

it('the day and the meal can be changed first', async () => {
  await show([offer(1, { eatenAt: at(yesterday, '00:01') })]);
  // 00:01 is a night meal: its day or the one before.
  press(/^Where to log it/);
  const sheet = screen.getByRole('dialog', {
    name: 'Anna is sharing with you',
  });
  expect(sheet.textContent).toMatch(/Estimated from a photo\./);
  expect(within(sheet).getAllByRole('radio', { checked: true })).toHaveLength(
    2,
  );
  fireEvent.click(within(sheet).getByRole('radio', { name: /late meal/ }));
  fireEvent.click(within(sheet).getByRole('radio', { name: 'Snack' }));
  press('Accept', sheet);
  await gone();
  expect(calls[0]!.body).toMatchObject({
    eatenAt: at(yesterday, '00:01'),
    localDate: addDays(yesterday, -1),
    mealType: 'snack',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('a night meal of the sender’s previous day is set to it in advance', async () => {
  await show([offer(1, { eatenAt: at(today, '00:00'), prevDay: true })]);
  expect(card().textContent).toMatch(/yesterday, 12:00\sAM \(late\)/);
});

it('a day meal takes a day from the calendar', async () => {
  await show([offer(1)]);
  press(/^Where to log it/);
  const sheet = screen.getByRole('dialog');
  press(/^Yesterday, /, sheet);
  press(/^Today/, sheet);
  press('Accept', sheet);
  await gone();
  expect(calls[0]!.body).toMatchObject({ localDate: today });
  expect(Date.parse(calls[0]!.body!.eatenAt!)).toBeLessThanOrEqual(Date.now());
});

it('declining asks first', async () => {
  await show([offer(1)]);
  press('Decline');
  const ask = screen.getByRole('alertdialog');
  expect(ask.textContent).toMatch(/Anna will see that you declined/);
  press('Cancel', ask);
  expect(calls).toEqual([]);
  press('Decline');
  press('Decline', screen.getByRole('alertdialog'));
  await gone();
  expect(calls.map((c) => c.url)).toEqual(['/api/offers/1/decline']);
});

it.each([
  ['recalled', 'Offer withdrawn'],
  ['expired', 'Offer expired'],
  ['canceled', 'Offer canceled'],
  ['declined', 'Already declined'],
])('%s while on screen: says so and logs nothing', async (status, title) => {
  await show([offer(1)]);
  answer = () => {
    offers = [];
    return closed(status);
  };
  press('Accept');
  await screen.findByText(title);
  // The sync has dropped the offer by now; the card stays until «Got it».
  await act(() => pull(db));
  expect(card().textContent).toContain(title);
  expect(await db.count('meals')).toBe(0);
  press('Got it');
  expect(card).toThrow();
});

it('an offer the server does not know any more is canceled', async () => {
  await show([offer(1)]);
  answer = () =>
    Response.json({ error: { code: 'not_found' } }, { status: 404 });
  press('Accept');
  await screen.findByText('Offer canceled');
});

it('declined on another device already: declining again is no news', async () => {
  await show([offer(1)]);
  answer = () => {
    offers = [];
    return closed('declined');
  };
  press('Decline');
  press('Decline', screen.getByRole('alertdialog'));
  await gone();
});

it('accepted on another device: opens that meal (AC-E.6)', async () => {
  const { history } = await show([offer(1)]);
  answer = ({ body }) => {
    offers = [];
    return Response.json(mealOf(1, body!), { status: 200 });
  };
  press('Accept');
  await screen.findByText('Already accepted');
  press('Open entry');
  expect(history.at(-1)).toBe('/meal/offer-1');
});

it('no answer: the choice stays, and a repeat of an accept that went through is simply logged', async () => {
  await show([offer(1)]);
  press(/^Where to log it/);
  fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
  press('Close');
  answer = () => Promise.reject(new TypeError('offline'));
  press('Accept');
  await screen.findByText(/^Couldn’t accept/);
  // It did go through: the sync drops the offer, the card waits for the user.
  offers = [];
  await act(() => pull(db));
  expect(card().textContent).toMatch(/Lunch/);
  // The first try's meal comes back, with its own day.
  answer = () =>
    Response.json(mealOf(1, { mealType: 'lunch', localDate: today }), {
      status: 200,
    });
  press('Accept');
  await screen.findByText('Logged: lunch, today');
  expect(calls[1]!.body).toMatchObject({ mealType: 'lunch' });
});

it('one card for many, the oldest; the rest in a sheet, answered one by one', async () => {
  await show([offer(1), offer(2, { fromName: 'Mom' })]);
  expect(screen.getAllByRole('region', { name: /^Offer/ })).toHaveLength(1);
  press('1 more offer');
  const sheet = screen.getByRole('dialog', { name: 'Offers' });
  const mom = within(sheet).getByRole('region', { name: 'Offer: Mom' });
  press('Accept', mom);
  await waitFor(() =>
    expect(
      within(sheet).queryByRole('region', { name: 'Offer: Mom' }),
    ).toBeNull(),
  );
  expect(calls[0]!.url).toBe('/api/offers/2/accept');
  press('Accept', within(sheet).getByRole('region', { name: 'Offer: Anna' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('a passed deadline hides the offer without a sync', async () => {
  await show([
    offer(1, { expiresAt: new Date(Date.now() + 400).toISOString() }),
  ]);
  await gone();
  expect(calls).toEqual([]);
});

it('withdrawn before any tap: the card and its sheet just go', async () => {
  await show([offer(1)]);
  press(/^Where to log it/);
  offers = [];
  await act(() => pull(db));
  await gone();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('says the dish was not checked only to who has restrictions (AC-H.3)', async () => {
  await show([offer(1)], { ...NO_DIET, type: 'vegan' });
  await screen.findByText('Not checked against your dietary restrictions.');
});

it('offline: seen with the illustration, no answering, and why', async () => {
  const shown = offer(1, { photo: { id: 'p1', full: true } });
  await show([shown]);
  const img = () => card().querySelector('img');
  expect(img()!.getAttribute('src')).toBe(
    '/api/photos/p1?size=preview&offer=1',
  );
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));
  expect(img()).toBeNull();
  for (const name of ['Accept', 'Decline'])
    expect(screen.getByRole('button', { name })).toHaveProperty(
      'disabled',
      true,
    );
  expect(card().textContent).toMatch(/reply once you’re online/);
});

const title = () => screen.getByRole('heading', { level: 1 });
const recalled = () => closed('recalled');

it('«Got it» moves the focus to the next offer, on the screen and in the sheet', async () => {
  answer = recalled;
  await show([
    offer(1),
    offer(2, { fromName: 'Mom' }),
    offer(3, { fromName: 'Lee' }),
  ]);
  press('Accept');
  await screen.findByText('Offer withdrawn');
  press('Got it');
  expect(card().contains(document.activeElement)).toBe(true);
  expect(card().getAttribute('aria-label')).toBe('Offer: Mom');

  press('1 more offer');
  const sheet = screen.getByRole('dialog', { name: 'Offers' });
  press('Accept', within(sheet).getByRole('region', { name: 'Offer: Mom' }));
  await within(sheet).findByText('Offer withdrawn');
  press('Got it', sheet);
  expect(
    within(sheet)
      .getByRole('region', { name: 'Offer: Lee' })
      .contains(document.activeElement),
  ).toBe(true);
});

it.each(['Accept', 'Decline', 'Got it'])(
  'the last offer gone with «%s»: the focus is on the title',
  async (name) => {
    if (name === 'Got it') answer = recalled;
    await show([offer(1)]);
    press(name === 'Decline' ? name : 'Accept');
    if (name === 'Decline') press(name, screen.getByRole('alertdialog'));
    if (name === 'Got it') {
      await screen.findByText('Offer withdrawn');
      press(name);
    }
    await gone();
    expect(document.activeElement).toBe(title());
  },
);

it('the last offer accepted in the sheet: it closes, the focus is on the title', async () => {
  await show([offer(1), offer(2, { fromName: 'Mom' })]);
  const more = screen.getByRole('button', { name: '1 more offer' });
  more.focus();
  fireEvent.click(more);
  const sheet = screen.getByRole('dialog', { name: 'Offers' });
  press('Accept', within(sheet).getByRole('region', { name: 'Offer: Anna' }));
  await waitFor(() =>
    expect(within(sheet).getAllByRole('region')).toHaveLength(1),
  );
  press('Accept', within(sheet).getByRole('region', { name: 'Offer: Mom' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(title());
});

it('scrolls to the title after a key, not after a tap', async () => {
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  await show([offer(1)]);
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Accept' }));
  press('Accept');
  await gone();
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  cleanup();
  await show([offer(2)]);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Accept' }));
  press('Accept');
  await gone();
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: false });
});

it('answered after the user left the screen: the focus stays', async () => {
  const { navigate } = await show([offer(1)]);
  let reply = () => {};
  answer = (call) =>
    new Promise((resolve) => (reply = () => resolve(good(call))));
  press('Accept');
  await waitFor(() => expect(calls).toHaveLength(1));
  act(() => navigate('/week'));
  expect(card).toThrow();
  reply();
  await screen.findByText('Logged: dinner, yesterday');
  expect(document.activeElement).not.toBe(title());
});
