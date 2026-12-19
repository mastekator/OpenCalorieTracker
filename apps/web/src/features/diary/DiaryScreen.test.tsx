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
  type AccountSettings,
  type Dose,
  type DrinkEntry,
  type Meal,
  type MeResponse,
  type Supplement,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { openUserDb } from '../../data/db';
import { DataProvider } from '../../data/DataContext';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CaptureProvider } from '../meals/CaptureContext';
import { localToday } from './day';
import { DiaryScreen } from './DiaryScreen';
import { UNDO_MS, UndoDeleteProvider } from './undoDelete';

const today = localToday();
const yesterday = addDays(today, -1);

const meal = (id: number, mealType: Meal['mealType'], hour: number): Meal => ({
  id,
  clientId: `m${id}`,
  eatenAt: `${yesterday}T${String(hour).padStart(2, '0')}:00:00.000Z`,
  tzOffsetMin: 0,
  localDate: yesterday,
  mealType,
  photo: null,
  recalcOffer: false,
  items: [{ name: 'Soup' }] as Meal['items'],
  kcal: 400,
  proteinG: 20,
  fatG: 10,
  carbsG: 50,
});

const USER = { id: 7, email: 'a@example.com' } as MeResponse;

let deletes: string[];

/** /api/sync answers with `meals` once, DELETE with 204; records DELETE urls. */
function serve(meals: Meal[]) {
  deletes = [];
  let first = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        deletes.push(url);
        return new Response(null, { status: 204 });
      }
      if (url === '/api/products/mine') return Response.json({ products: [] });
      const page = {
        rev: 1,
        more: false,
        meals: first ? meals : [],
        deletedMealClientIds: [],
      };
      first = false;
      return Response.json(page);
    }),
  );
}

function setup(path: string, meals: Meal[] = []) {
  serve(meals);
  const location = memoryLocation({ path, record: true });
  const view = render(
    <I18nProvider>
      <ToastProvider>
        <Router hook={location.hook}>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider user={USER}>
              <UndoDeleteProvider>
                <CaptureProvider>
                  <Route path="/diary/:date">
                    {({ date }) => <DiaryScreen date={date} />}
                  </Route>
                </CaptureProvider>
              </UndoDeleteProvider>
            </DataProvider>
          </SessionContext>
        </Router>
      </ToastProvider>
    </I18nProvider>,
  );
  return { location, ...view };
}

/** The page goes to the background (AC-2.7). */
function hide() {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'hidden',
  });
  document.dispatchEvent(new Event('visibilitychange'));
  delete (document as { visibilityState?: unknown }).visibilityState;
}

const settle = () => new Promise((r) => setTimeout(r, 50));

const deleteButton = (type: string) =>
  screen.findByRole('button', { name: `Delete ${type}` });

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await clearLocal(7);
});

describe('DiaryScreen', () => {
  it('on today «›» is disabled', async () => {
    setup(`/diary/${today}`);
    expect(
      (await screen.findByRole('button', { name: 'Next day' })).hasAttribute(
        'disabled',
      ),
    ).toBe(true);
    expect(await screen.findByText('No entries')).toBeTruthy();
  });

  it('a future or malformed address opens today', async () => {
    const { location } = setup(`/diary/${addDays(today, 1)}`);
    await waitFor(() =>
      expect(location.history.at(-1)).toBe(`/diary/${today}`),
    );
    cleanup();
    const second = setup('/diary/foo');
    await waitFor(() =>
      expect(second.location.history.at(-1)).toBe(`/diary/${today}`),
    );
  });

  it('lists the day early to late under a meal count, ← and → turn the day', async () => {
    const { location } = setup(`/diary/${yesterday}`, [
      meal(2, 'dinner', 19),
      meal(1, 'breakfast', 8),
    ]);
    expect(await screen.findByText('2 meals')).toBeTruthy();
    const rows = screen.getAllByRole('button', { name: /^Delete/ });
    expect(rows.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Delete Breakfast',
      'Delete Dinner',
    ]);
    expect(screen.getByText('800 kcal')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(location.history.at(-1)).toBe(`/diary/${today}`);
  });

  it('«Undo» brings the meal back and sends no DELETE', async () => {
    setup(`/diary/${yesterday}`, [meal(1, 'lunch', 12)]);
    fireEvent.click(await deleteButton('Lunch'));
    expect(screen.queryByRole('button', { name: 'Delete Lunch' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await deleteButton('Lunch')).toBeTruthy();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => vi.advanceTimersByTime(UNDO_MS));
    vi.useRealTimers();
    // Hiding the app does not delete it either.
    hide();
    await settle();
    expect(deletes).toEqual([]);
  });

  it('without «Undo» one DELETE goes after 5 s; hiding and leaving later add none', async () => {
    const { location } = setup(`/diary/${yesterday}`, [meal(1, 'lunch', 12)]);
    const button = await deleteButton('Lunch');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(button);
    act(() => vi.advanceTimersByTime(UNDO_MS - 1));
    expect(deletes).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    vi.useRealTimers();
    await waitFor(() => expect(deletes).toEqual(['/api/meals/1']));
    hide();
    act(() => location.navigate('/'));
    await settle();
    expect(deletes).toHaveLength(1);
  });

  it('going to the background sends it before the 5 s are up, once', async () => {
    const { location } = setup(`/diary/${yesterday}`, [meal(1, 'lunch', 12)]);
    fireEvent.click(await deleteButton('Lunch'));
    hide();
    await waitFor(() => expect(deletes).toEqual(['/api/meals/1']));
    act(() => location.navigate('/'));
    await settle();
    expect(deletes).toHaveLength(1);
  });

  it('leaving the screen keeps the undo window: one DELETE after 5 s', async () => {
    const { location } = setup(`/diary/${yesterday}`, [meal(1, 'lunch', 12)]);
    const button = await deleteButton('Lunch');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(button);
    act(() => location.navigate('/'));
    expect(deletes).toEqual([]);
    act(() => vi.advanceTimersByTime(UNDO_MS));
    vi.useRealTimers();
    await waitFor(() => expect(deletes).toEqual(['/api/meals/1']));
    hide();
    await settle();
    expect(deletes).toHaveLength(1);
  });

  it('deleting the last meal shows the empty day (E-2.1)', async () => {
    setup(`/diary/${yesterday}`, [meal(1, 'lunch', 12)]);
    fireEvent.click(await deleteButton('Lunch'));
    expect(await screen.findByText('No entries')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Add an entry for this day' }),
    ).toBeTruthy();
  });
});

const drinkEntry = (
  n: number,
  hour: number,
  over: Partial<DrinkEntry> = {},
): DrinkEntry => ({
  clientId: `00000000-0000-4000-8000-00000000000${n}`,
  date: yesterday,
  takenAt: `${yesterday}T${String(hour).padStart(2, '0')}:00:00.000Z`,
  drinkKey: 'water',
  illustration: 'drinks-water',
  ml: 250,
  countsWater: true,
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  deleted: false,
  ...over,
});

/** Settings, water goals and the day's drink entries in the local copy. */
async function seedWater(
  waterEnabled: boolean,
  entries: DrinkEntry[],
  { units = 'metric', locale = 'en' }: Partial<AccountSettings> = {},
) {
  localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  const db = await openUserDb(USER.id);
  await db.put(
    'kv',
    { units, locale, waterEnabled } as AccountSettings,
    'settings',
  );
  await db.put('waterGoals', { fromDate: addDays(today, -30), goalMl: 2500 });
  await db.put('waterGoals', { fromDate: today, goalMl: 3000 });
  for (const e of entries) await db.put('drinkEntries', e);
  db.close();
}

const ENTRIES = [
  drinkEntry(1, 12, {
    drinkKey: 'juice',
    illustration: 'drinks',
    ml: 200,
    countsWater: false,
    kcal: 90,
  }),
  // 0 kcal: water only, not in the «Drinks» row.
  drinkEntry(2, 13),
];

describe('DiaryScreen water (OCT-147 4.3–4.4)', () => {
  it('a past day shows its own goal from the history, the line opens its entries', async () => {
    await seedWater(true, ENTRIES);
    setup(`/diary/${yesterday}`);
    const line = await screen.findByRole('button', {
      name: 'Water: 250 of 2,500\u00a0ml',
    });
    fireEvent.click(line);
    const sheet = await screen.findByRole('dialog', { name: /^Water on / });
    expect(sheet.textContent).toContain('Juice');
  });

  it.each([
    ['en', 'metric', 'Water: 250 of 2,500\u00a0ml'],
    ['en', 'us', 'Water: 8.5 of 84.5\u00a0fl oz'],
    ['ru', 'metric', 'Вода: 250 из 2\u00a0500\u00a0мл'],
    ['ru', 'us', 'Вода: 8,5 из 84,5\u00a0fl oz'],
  ] as const)(
    'the water line names the unit once (%s, %s)',
    async (locale, units, line) => {
      await seedWater(true, ENTRIES, { locale, units });
      setup(`/diary/${yesterday}`);
      const button = await screen.findByRole('button', {
        name: /^(Water|Вода):/,
      });
      expect(button.textContent).toBe(line);
    },
  );

  it.each([
    ['en', 'Meals'],
    ['ru', 'Приёмы пищи'],
  ] as const)(
    'a day with only drinks titles the list without «0» (%s)',
    async (locale, title) => {
      await seedWater(true, ENTRIES, { locale });
      setup(`/diary/${yesterday}`);
      await screen.findByRole('button', { name: /^(Drinks|Напитки)/ });
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.queryByText(/^0 /)).toBeNull();
    },
  );

  it('«Drinks» stands by the last kcal drink among the meals, without 0 kcal ones, and opens', async () => {
    await seedWater(true, ENTRIES);
    setup(`/diary/${yesterday}`, [
      meal(1, 'breakfast', 8),
      meal(2, 'dinner', 18),
    ]);
    const drinks = await screen.findByRole('button', { name: /^Drinks/ });
    const rows = [...document.querySelectorAll('.list__item')];
    expect(rows.findIndex((r) => r.contains(drinks))).toBe(1);
    expect(drinks.textContent).toContain('90');
    expect(drinks.textContent).not.toContain('Water');
    expect(drinks.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(drinks);
    expect(drinks.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelectorAll('.drinks-row__entry')).toHaveLength(1);
  });

  it('with the module off there are no water rows, the drink kcal stay in the total', async () => {
    await seedWater(false, ENTRIES);
    setup(`/diary/${yesterday}`, [meal(1, 'breakfast', 8)]);
    await screen.findByText('490 kcal');
    expect(screen.queryByRole('button', { name: /^Drinks/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Water:/ })).toBeNull();
  });
});

const supplement = (id: number, p: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 1,
  note: null,
  barcode: null,
  position: id,
  activeFrom: addDays(today, -30),
  stoppedOn: null,
  rev: 1,
  ...p,
});
const DOSE: Dose = {
  clientId: '00000000-0000-4000-8000-0000000000d1',
  supplementId: 2,
  date: yesterday,
  takenAt: `${yesterday}T08:00:00.000Z`,
  // The dose as taken that day, not the supplement's current one.
  doseAmount: 2,
  doseUnit: 'tablet',
  deleted: false,
};

/** S1 active, S2 stopped before yesterday with a dose yesterday, S3 starts today. */
async function seedSupplements(supplementsEnabled: boolean) {
  const db = await openUserDb(USER.id);
  await db.put(
    'kv',
    { units: 'metric', locale: 'en', supplementsEnabled } as AccountSettings,
    'settings',
  );
  await db.put('supplements', supplement(1));
  await db.put('supplements', supplement(2, { stoppedOn: addDays(today, -5) }));
  await db.put('supplements', supplement(3, { activeFrom: today }));
  await db.put('supplementDoses', DOSE);
  db.close();
}

/** Records POST bodies to /api/supplement-doses and DELETE urls; everything else an empty sync page. */
function serveDoses() {
  const posts: Dose[] = [];
  deletes = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        deletes.push(url);
        return new Response(null, { status: 204 });
      }
      if (init?.method === 'POST' && url === '/api/supplement-doses') {
        const body = JSON.parse(init.body as string) as Dose;
        posts.push(body);
        return Response.json({
          ...body,
          doseAmount: 1,
          doseUnit: 'capsule',
          deleted: false,
        });
      }
      if (url === '/api/products/mine') return Response.json({ products: [] });
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
      });
    }),
  );
  return posts;
}

describe('DiaryScreen supplements (OCT-144 5.4–5.5)', () => {
  it("the line counts the day's supplements, the sheet lists only those active then", async () => {
    await seedSupplements(true);
    setup(`/diary/${yesterday}`);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Supplements: 1 of 2' }),
    );
    const sheet = await screen.findByRole('dialog', {
      name: /^Supplements\u00a0· /,
    });
    expect(sheet.textContent).toContain('1 of 2 doses');
    expect(sheet.textContent).toContain('S1');
    expect(sheet.textContent).toContain('2\u00a0tablets');
    expect(sheet.textContent).not.toContain('S3');
  });

  it('«+» logs a dose on that day, «−» removes the last one', async () => {
    await seedSupplements(true);
    setup(`/diary/${yesterday}`);
    const posts = serveDoses();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Supplements: 1 of 2' }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a dose: S1' }),
    );
    await screen.findByRole('button', { name: 'Supplements: 2 of 2' });
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]!.date).toBe(yesterday);
    // That day locally, at the current time.
    expect(new Date(posts[0]!.takenAt).getDate()).toBe(
      Number(yesterday.slice(8)),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove a dose: S2' }));
    // S2 is stopped: without its dose it is no longer that day's.
    await screen.findByRole('button', { name: 'Supplements: 1 of 1' });
    await waitFor(() =>
      expect(deletes).toEqual([`/api/supplement-doses/${DOSE.clientId}`]),
    );
  });

  it('with the module off there is no line, even with doses (AC-1.3)', async () => {
    await seedSupplements(false);
    setup(`/diary/${yesterday}`);
    await settle();
    expect(screen.queryByRole('button', { name: /^Supplements:/ })).toBeNull();
  });

  it('a day with no supplements active has no line', async () => {
    await seedSupplements(true);
    setup(`/diary/${addDays(today, -40)}`);
    await settle();
    expect(screen.queryByRole('button', { name: /^Supplements:/ })).toBeNull();
  });
});

describe('DiaryScreen micronutrients (OCT-818)', () => {
  async function seedModule(microsEnabled: boolean) {
    const db = await openUserDb(USER.id);
    await db.put(
      'kv',
      { units: 'metric', locale: 'en', microsEnabled } as AccountSettings,
      'settings',
    );
    db.close();
  }
  const fiber = (fiberG: number): Meal => ({
    ...meal(1, 'lunch', 13),
    items: [{ name: 'Soup', kcal: 400, micros: { fiberG } }] as Meal['items'],
  });

  it('module off: no line and no empty slot in the day total', async () => {
    await seedModule(false);
    setup(`/diary/${yesterday}`, [fiber(5)]);
    expect(await screen.findByText('Soup')).toBeTruthy();
    expect(screen.queryByText('Fiber and micronutrients')).toBeNull();
    expect(document.querySelector('.micros-line')).toBeNull();
  });

  it('module on: the line in the day total, the sheet titled with the day', async () => {
    await seedModule(true);
    setup(`/diary/${yesterday}`, [fiber(5)]);
    fireEvent.click(
      await screen.findByRole('button', { name: /^Fiber and micronutrients/ }),
    );
    expect(
      await screen.findByRole('dialog', { name: /^Micronutrients on / }),
    ).toBeTruthy();
  });

  it.each([true, false])(
    'a past day counts a mark with a composition only with supplements on too (%s)',
    async (supplementsEnabled) => {
      const db = await openUserDb(USER.id);
      await db.put(
        'kv',
        {
          units: 'metric',
          locale: 'en',
          microsEnabled: true,
          supplementsEnabled,
        } as AccountSettings,
        'settings',
      );
      await db.put('supplements', supplement(1, { name: 'Vitamin D3' }));
      await db.put('supplementDoses', {
        ...DOSE,
        supplementId: 1,
        composition: [{ key: 'vitDMcg', amount: 25, unit: 'mcg' }],
      });
      db.close();
      setup(`/diary/${yesterday}`, [fiber(5)]);
      fireEvent.click(
        await screen.findByRole('button', {
          name: /^Fiber and micronutrients/,
        }),
      );
      const sheet = await screen.findByRole('dialog', {
        name: /^Micronutrients on /,
      });
      const d = within(sheet).queryByRole('button', { name: /^Vitamin D/ });
      if (supplementsEnabled)
        expect(d?.textContent).toContain(
          'from food —\u00a0· from supplements 25',
        );
      else expect(d).toBeNull();
      expect(
        sheet.textContent?.includes('Vitamins and supplements not included.'),
      ).toBe(!supplementsEnabled);
    },
  );
});
