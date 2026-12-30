import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  type Split,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider, useMeals } from '../../data/DataContext';
import { emitChange } from '../../data/changes';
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
/** The user's own offers and their meals, as the server has them. */
let splits: Split[];
let meals: Meal[];
let hidden: Set<string>;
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
  splits = [];
  meals = [];
  hidden = new Set();
  answer = good;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
        more: false,
        meals,
        deletedMealClientIds: [],
        offers,
        splits,
      });
    if (!/^\/api\/(offers|splits)/.test(url))
      return new Promise<Response>(() => {});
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
  vi.useRealTimers();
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
                <SplitOffers today={today} units="metric" hidden={hidden} />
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
/** Can jump to a deadline; runs on by itself, or the local database hangs. */
const fakeClock = () =>
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
  });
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

it('a dish with parts goes by its name (ADR-0084 §9)', async () => {
  const partOf = { id: 'x', name: 'Siomay', illustration: 'plate' as const };
  await show([
    offer(1, {
      items: [
        dish({ name: 'Tofu', partOf }),
        dish({ name: 'Egg', partOf }),
        dish({ name: '' }),
      ],
    }),
  ]);
  expect(card().querySelector('.split-offer__names')!.textContent).toBe(
    'Siomay, Quick entry',
  );
});

it('«Details» show the dish and its parts under it (OCT-1429)', async () => {
  const partOf = { id: 'x', name: 'Siomay', illustration: 'plate' as const };
  await show([
    offer(1, {
      items: [
        dish({ name: 'Tofu', partOf }),
        dish({ name: 'Tea', kcal: 2, unit: 'ml' }),
        dish({ name: 'Egg', grams: 50, kcal: 80, partOf }),
      ],
    }),
  ]);
  press(/^Where to log/);
  const parts = within(screen.getByRole('dialog')).getByRole('list', {
    name: '2 parts',
  });
  expect(
    within(parts)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual([
    expect.stringMatching(/^Tofu500\skcal200\sg/),
    expect.stringMatching(/^Egg80\skcal50\sg/),
  ]);
  expect(parts.closest('.list__item')!.textContent).toMatch(
    /^Siomay580\skcal2 parts · 250\sg/,
  );
  expect(parts.closest('.list__item')!.nextSibling!.textContent).toMatch(
    /^Tea/,
  );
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
  fakeClock();
  await show([offer(1, { expiresAt: inHours(1) })]);
  act(() => void vi.advanceTimersByTime(3600_000));
  // Not at once: the card can be seen before its effect sets the timer.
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

it('the photo opens whole; one sent as a preview is shown as it is', async () => {
  const shown = () =>
    [...document.querySelectorAll('.viewer img')].map((i) =>
      i.getAttribute('src'),
    );
  const preview = '/api/photos/p1?size=preview&offer=1';
  for (const [full, src] of [
    [true, '/api/photos/p1?size=full'],
    [false, preview],
  ] as const) {
    await show([offer(1, { photo: { id: 'p1', full } })]);
    expect(shown()).toEqual([]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Open photo full screen' }),
    );
    expect(shown()).toEqual([preview, src]);
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();
  }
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

describe('news of the user’s own offers (OCT-1333)', () => {
  const dinner = (over: Partial<Meal> = {}): Meal =>
    ({
      id: 9,
      clientId: 'dinner',
      eatenAt: at(today, '08:20'),
      tzOffsetMin: 0,
      localDate: today,
      mealType: 'dinner',
      photo: null,
      editRev: 2,
      split: true,
      items: [
        { ...dish(), kcal: 501 },
        { ...dish({ name: 'Tuna salad' }), kcal: 155 },
      ],
      kcal: 656,
      ...over,
    }) as unknown as Meal;
  const split = (over: Partial<Split> = {}): Split => ({
    id: 70,
    mealClientId: 'dinner',
    toName: 'Sasha',
    dishName: null,
    status: 'declined',
    parts: 2,
    mine: 1,
    expiresAt: inHours(24),
    restored: false,
    seen: false,
    ...over,
  });
  /** Restores or closes the news as the server does. */
  const obey = ({ url }: Call) => {
    const [, , , id, action] = url.split('/');
    splits = splits.map((s) =>
      s.id !== Number(id)
        ? s
        : {
            ...s,
            status: s.status === 'pending' ? 'expired' : s.status,
            ...(action === 'seen' ? { seen: true } : { restored: true }),
          },
    );
    return Response.json({
      split: splits.find((s) => s.id === Number(id)),
      meal: meals[0],
    });
  };
  const refuse = (code: string, details?: object) => () =>
    Response.json({ error: { code, details } }, { status: 409 });
  const news = (name: RegExp | string = /Sasha · offer/) =>
    screen.findByRole('region', { name });
  const noNews = () =>
    waitFor(() =>
      expect(screen.queryByRole('region', { name: /· offer/ })).toBeNull(),
    );
  /** The sync has landed: the meal is on the device. */
  const synced = () =>
    waitFor(async () => expect(await db.count('meals')).toBe(1));
  const start = async (list: Split[], over: Partial<Meal> = {}) => {
    splits = list;
    meals = [dinner(over)];
    answer = obey;
    const shown = await show([]);
    await synced();
    return shown;
  };

  it.each([
    [{ status: 'declined' }, 'Sasha · offer declined'],
    [{ status: 'expired' }, 'Sasha · offer expired'],
    // The server has not swept it yet.
    [{ status: 'pending', expiresAt: inHours(-0.01) }, 'Sasha · offer expired'],
    [{ status: 'canceled', toName: null }, 'Deleted account · offer canceled'],
  ] as [Partial<Split>, string][])('%o: «%s»', async (over, title) => {
    await start([split(over)]);
    const text = (await news(title)).textContent;
    expect(text).toMatch(/Whole dinner/);
    expect(text).toMatch(/Your share is still in your diary: 656\s*kcal\./);
    expect(text).not.toMatch(/today/);
  });

  it.each([
    { status: 'pending' },
    { status: 'accepted' },
    { status: 'recalled' },
    { restored: true },
    { seen: true },
    { mealClientId: 'deleted' },
  ] as Partial<Split>[])('no card: %o', async (over) => {
    // The second one shows that the first was read.
    await start([split(over), split({ id: 71, toName: 'Lee' })]);
    await news('Lee · offer declined');
    expect(screen.getAllByRole('region')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull();
  });

  it('a passed deadline shows the news without a sync', async () => {
    fakeClock();
    await start([split({ status: 'pending', expiresAt: inHours(1) })]);
    await screen.findByText('dinner');
    expect(screen.queryByRole('region')).toBeNull();
    act(() => void vi.advanceTimersByTime(3600_000));
    await news('Sasha · offer expired');
    expect(calls).toEqual([]);
  });

  it('no card while the meal is being deleted', async () => {
    hidden = new Set(['dinner']);
    await start([split()]);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('one dish: its name, day and kcal; no number when the dish is not certain', async () => {
    await start(
      [
        split({ dishName: 'Tuna salad' }),
        split({ id: 71, dishName: 'Renamed' }),
      ],
      { localDate: yesterday },
    );
    expect((await news()).textContent).toMatch(
      /Tuna salad\s· yesterday.*diary: 155\s*kcal\./,
    );
    press('Leave as is');
    await waitFor(() =>
      expect(screen.getByRole('region').textContent).toMatch(
        /Renamed\s· yesterday.*in your diary\./,
      ),
    );
  });

  it('a dish with parts: its kcal; no number when a part has the same name', async () => {
    const partOf = { id: 'x', name: 'Rice plate', illustration: 'plate' };
    const parts = (name: string) =>
      [
        { ...dish({ name }), kcal: 100, partOf },
        { ...dish({ name: 'Egg' }), kcal: 80, partOf },
      ] as unknown as Meal['items'];
    await start([split({ dishName: 'Rice plate' })], { items: parts('Rice') });
    expect((await news()).textContent).toMatch(/diary: 180\s*kcal\./);
    cleanup();
    await clearLocal(USER);
    db = await openUserDb(USER);
    await start([split({ dishName: 'Rice plate' })], {
      items: parts('Rice plate'),
    });
    expect((await news()).textContent).toMatch(/in your diary\./);
  });

  it('«Take back what I gave»: one request for two taps, the card goes, the focus is on the title', async () => {
    await start([split()]);
    await news();
    press('Take back what I gave');
    press('Take back what I gave');
    await screen.findByText('What you gave is back in your diary');
    await noNews();
    expect(calls.map((c) => c.url)).toEqual(['/api/splits/70/restore']);
    expect(document.activeElement).toBe(title());
  });

  it.each([
    ['is the whole (OCT-1543)', {}, { split: false }],
    ['was the whole and is a part again (OCT-1544)', { whole: true }, {}],
  ])('recognized again, the entry %s: only «Leave as is»', async (_, s, m) => {
    await start([split(s)], m);
    const card = await news();
    expect(card.textContent).not.toContain('in your diary');
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Leave as is']);
    await act(async () => {
      await db.add('outbox', {
        kind: 'patchMeal',
        clientId: 'dinner',
        body: {},
        error: 'validation_failed',
      } as never);
      emitChange();
    });
    expect(card.textContent).not.toContain('take back');
    press('Leave as is');
    await noNews();
    expect(calls.map((c) => c.url)).toEqual(['/api/splits/70/seen']);
  });

  it('no card for an offer removed from the list (OCT-1537)', async () => {
    await start([
      split({ hidden: true, seen: true }),
      split({ id: 71, toName: 'Lee' }),
    ]);
    await news('Lee · offer declined');
    expect(screen.queryByText(/^Sasha · /)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull();
  });

  it('says that the part came back as a separate dish', async () => {
    await start([split()]);
    await news();
    answer = (call) => {
      meals = [dinner({ items: [...dinner().items, dinner().items[0]!] })];
      return obey(call);
    };
    press('Take back what I gave');
    await screen.findByText('What you gave was added separately');
  });

  it('«Leave as is»: the card goes for good, the meal stays as it was', async () => {
    await start([split({ status: 'pending', expiresAt: inHours(-0.01) })]);
    await news();
    press('Leave as is');
    await noNews();
    expect(calls.map((c) => c.url)).toEqual(['/api/splits/70/seen']);
    expect(document.activeElement).toBe(title());
    expect(await db.get('splits', 70)).toMatchObject({ seen: true });
    expect(await db.get('meals', 'dinner')).toEqual(dinner());
  });

  it('this device’s clock is ahead: the offer still waits on the server, so «Leave as is» says it failed', async () => {
    await start([split({ status: 'pending', expiresAt: inHours(-0.01) })]);
    await news();
    answer = () => Response.json({ split: splits[0], meal: meals[0] });
    press('Leave as is');
    await screen.findByText(/^Couldn’t save this/);
    const keep = screen.getByRole('button', { name: 'Leave as is' });
    expect(keep.getAttribute('aria-disabled')).toBeNull();
  });

  it.each([
    ['Leave as is', /^Couldn’t save this/],
    ['Take back what I gave', 'No answer from the server. Try again.'],
  ])('no answer to «%s»: says so, the card stays', async (name, text) => {
    await start([split()]);
    await news();
    answer = () => Promise.reject(new TypeError('offline'));
    press(name);
    await screen.findByText(text);
    await news();
    answer = obey;
    press(name);
    await noNews();
  });

  it.each([
    [
      refuse('split_closed', { status: 'declined', restored: true }),
      'Sasha · Taken back. Your entry hasn’t changed.',
    ],
    [refuse('split_meal_gone'), /^This meal has been deleted/],
  ])(
    'nothing left to restore: says why, the card goes',
    async (reply, text) => {
      await start([split()]);
      await news();
      answer = reply;
      press('Take back what I gave');
      await screen.findByText(text);
      await noNews();
      expect(document.activeElement).toBe(title());
    },
  );

  it('too many dishes in the meal: says why, the card stays for another try', async () => {
    await start([split()]);
    await news();
    answer = refuse('split_meal_full');
    press('Take back what I gave');
    await screen.findByText(/^This would make more than 50 dishes/);
    await news();
    answer = obey;
    press('Take back what I gave');
    await noNews();
  });

  const off = (name: string) =>
    (screen.getByRole('button', { name }) as HTMLButtonElement).disabled;

  it('offline: neither button works, and why', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await start([split()]);
    expect((await news()).textContent).toMatch(
      /You can change this once you’re online/,
    );
    expect(off('Take back what I gave')).toBe(true);
    expect(off('Leave as is')).toBe(true);
  });

  it.each([
    [{ error: 'validation_failed' }, /once this entry has synced/],
    [{ conflict: { kind: 'deleted', deletedAt: 0 } }, /which version to keep/],
  ])('unsent edits %o: only «Leave as is» works', async (over, text) => {
    await start([split()]);
    await news();
    await act(async () => {
      await db.add('outbox', {
        kind: 'patchMeal',
        clientId: 'dinner',
        body: {},
        ...over,
      } as never);
      emitChange();
    });
    await screen.findByText(text);
    expect(off('Take back what I gave')).toBe(true);
    expect(off('Leave as is')).toBe(false);
  });

  it('waits behind the offers to answer: one card, the rest in the sheet', async () => {
    splits = [split(), split({ id: 71, toName: 'Lee' })];
    meals = [dinner()];
    answer = (call) => (call.url.includes('/splits/') ? obey : good)(call);
    await show([offer(1)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Show 2 more' }));
    expect(screen.queryAllByRole('region', { hidden: true })).toHaveLength(4);
    const sheet = screen.getByRole('dialog', { name: 'Shared dishes' });
    const names = () =>
      within(sheet)
        .queryAllByRole('region')
        .map((r) => r.textContent!.slice(0, 5));
    expect(names()).toEqual(['Anna ', 'Sasha', 'Lee ·']);
    press('Accept', sheet);
    await waitFor(() => expect(names()).toEqual(['Sasha', 'Lee ·']));
    const first = within(sheet).getAllByRole('region')[0]!;
    expect(first.contains(document.activeElement)).toBe(true);
    press('Leave as is', first);
    await waitFor(() => expect(names()).toEqual(['Lee ·']));
    press('Take back what I gave', sheet);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(title());
  });
});
