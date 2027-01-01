import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Link, Route, Switch } from 'wouter';
import {
  addDays,
  type AccountSettings,
  type DrinkEntry,
  type Meal,
  type MeResponse,
  type ProfileResponse,
} from '@oct/shared';
import { LeaveGuard } from '../../app/LeaveGuard';
import { SessionContext } from '../../app/SessionContext';
import { takeReturn } from '../../app/sourcesReturn';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded, unhurried } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiConsentProvider } from '../ai/AiConsent';
import { CaptureProvider, useCapture } from '../meals/CaptureContext';
import { MealEditExisting } from '../meals/MealEditScreen';
import { localToday } from './day';
import { DiaryScreen } from './DiaryScreen';
import { TodayScreen } from './TodayScreen';
import { UndoDeleteProvider } from './undoDelete';

const USER = { id: 1573, email: 'a@example.com' } as MeResponse;
const today = localToday();
const yesterday = addDays(today, -1);

const dish = (name: string, fatG: number, over = {}) => ({
  name,
  grams: 100,
  unit: 'g',
  kcal: 200,
  proteinG: 0,
  fatG,
  carbsG: 5,
  source: 'manual',
  aiProvider: null,
  aiModel: null,
  confidence: null,
  recipeId: null,
  barcode: null,
  illustration: 'grains',
  illustrationManual: false,
  micros: { ironMg: fatG / 10 },
  ...over,
});
const meal = (
  clientId: string,
  localDate: string,
  items: ReturnType<typeof dish>[],
) => {
  const sum = (k: 'kcal' | 'proteinG' | 'fatG' | 'carbsG') =>
    items.reduce((n, i) => n + i[k], 0);
  return {
    id: Number(clientId.slice(1)),
    clientId,
    eatenAt: new Date(`${localDate}T00:01:00`).toISOString(),
    tzOffsetMin: -new Date(`${localDate}T00:01:00`).getTimezoneOffset(),
    localDate,
    mealType: 'lunch',
    photo: null,
    recalcOffer: false,
    items,
    kcal: sum('kcal'),
    proteinG: sum('proteinG'),
    fatG: sum('fatG'),
    carbsG: sum('carbsG'),
  } as unknown as Meal;
};
const latte = (date: string) =>
  ({
    id: 9,
    clientId: 'latte',
    date,
    takenAt: new Date(`${date}T00:02:00`).toISOString(),
    tzOffsetMin: 0,
    drinkKey: 'juice',
    name: 'Latte',
    illustration: 'drinks',
    ml: 300,
    countsWater: false,
    kcal: 177,
    proteinG: 10,
    fatG: 9,
    carbsG: 14,
    micros: { ironMg: 0.9 },
    deleted: false,
  }) as unknown as DrinkEntry;

const dayMeals = (date: string) => [
  meal('m1', date, [dish('Omelette', 19), dish('Bread', 2)]),
  meal('m2', date, [dish('Soup', 6)]),
];

let profile: ProfileResponse | undefined;

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  profile = undefined;
  // Writes stay in the queue: the day counts what has not been sent.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
          profile,
        });
      if ((init?.method ?? 'GET') !== 'GET')
        throw new TypeError('Failed to fetch');
      return new Response(null, { status: 404 });
    }),
  );
});
afterEach(async () => {
  cleanup();
  takeReturn();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
  localStorage.clear();
});

const Camera = () => <button onClick={useCapture().camera}>Camera</button>;

async function open(path: string, date: string, { micros = false } = {}) {
  const db = await openUserDb(USER.id);
  for (const m of dayMeals(date)) await db.put('meals', m);
  await db.put('drinkEntries', latte(date));
  await db.put(
    'kv',
    { units: 'metric', locale: 'en', microsEnabled: micros } as AccountSettings,
    'settings',
  );
  db.close();
  history.pushState(null, '', '/week');
  history.pushState(null, '', path);
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <LeaveGuard>
          <SessionContext
            value={{
              user: USER,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <AiConsentProvider>
              <DataProvider user={USER}>
                <UndoDeleteProvider>
                  <CaptureProvider>
                    <Link href="/">Tab today</Link>
                    <Link href="/week">Tab week</Link>
                    <Camera />
                    <Switch>
                      <Route path="/">
                        <TodayScreen />
                      </Route>
                      <Route path="/diary/:date">
                        {({ date }) => <DiaryScreen date={date} />}
                      </Route>
                      <Route path="/meal/:clientId">
                        {({ clientId }) => (
                          <MealEditExisting clientId={clientId} />
                        )}
                      </Route>
                      <Route>
                        <p>Elsewhere</p>
                      </Route>
                    </Switch>
                  </CaptureProvider>
                </UndoDeleteProvider>
              </DataProvider>
            </AiConsentProvider>
          </SessionContext>
        </LeaveGuard>
      </ToastProvider>
    </I18nProvider>,
  );
}

const sheet = (name: string | RegExp = /^Fat/) =>
  screen.findByRole('dialog', { name });
const noSheet = () => expect(document.querySelector('dialog[open]')).toBeNull();
const rows = (of: HTMLElement) =>
  within(of)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.list-row__label')!.firstChild!.textContent);

/** Opens «Fat» and the meal of its top dish. */
async function toMeal() {
  fireEvent.click(await screen.findByRole('button', { name: /^Fat: / }));
  fireEvent.click(
    within(await sheet()).getByRole('button', { name: /^Omelette/ }),
  );
  await weight();
}
const weight = () =>
  screen.findByRole('textbox', { name: 'Weight of Omelette' });
const edit = async (grams: string) => {
  const field = await weight();
  fireEvent.change(field, { target: { value: grams } });
  fireEvent.blur(field);
};
const back = () =>
  act(async () => {
    const landed = new Promise((r) =>
      // Capture: the leave guard may stop the event.
      addEventListener('popstate', r, { once: true, capture: true }),
    );
    history.back();
    await landed;
  });
const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('sources of a macro (OCT-1573)', () => {
  it.each([
    ['Protein', /^Protein$/, ['Latte']],
    ['Fat', /^Fat$/, ['Omelette', 'Latte', 'Soup', 'Bread']],
    ['Carbs', /^Carbs$/, ['Latte', 'Omelette', 'Bread', 'Soup']],
  ])('%s on Today opens its own sheet', async (name, title, expected) => {
    await open('/', today);
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`^${name}: `) }),
    );
    expect(rows(await sheet(title))).toEqual(expected);
  });

  it('the stat says the norm and what is over; without a norm only the grams', async () => {
    await open('/', today);
    expect(
      (await screen.findByRole('button', { name: /^Fat/ })).getAttribute(
        'aria-label',
      ),
    ).toBe('Fat: 36 g');
    cleanup();
    await clearLocal(USER.id);
    profile = {
      profile: {
        sex: null,
        birthDate: null,
        heightCm: null,
        weightKg: null,
        activity: null,
        goal: null,
        targetWeightKg: null,
        deadline: null,
      },
      manual: { kcal: 1000, proteinPct: 30, fatPct: 18, carbsPct: 52 },
      rev: 1,
    } as unknown as ProfileResponse;
    await open('/', today);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Fat: 36 of 20 g, 16 g over',
      }),
    );
    expect((await sheet()).textContent).toContain('36\u00a0g of 20\u00a0g');
  });

  it('from the diary: the date in the title; «Back» opens the sheet on the same row, closed it stays closed', async () => {
    await open(`/diary/${yesterday}`, yesterday);
    await toMeal();
    await back();
    const again = await sheet(/^Fat on /);
    expect(location.pathname).toBe(`/diary/${yesterday}`);
    expect(document.activeElement).toBe(
      within(again).getByRole('button', { name: /^Omelette/ }),
    );
    fireEvent.click(within(again).getByRole('button', { name: 'Close' }));
    noSheet();
    // The stat that opens it has the focus again.
    expect(document.activeElement).toBe(button(/^Fat: /));
    fireEvent.click(screen.getByText('Tab week'));
    await back();
    await screen.findByRole('button', { name: /^Fat: / });
    await settle();
    noSheet();
  });

  it('the meal’s own close goes back to the sheet; with edits it asks first', async () => {
    await open('/', today);
    await toMeal();
    fireEvent.click(button('Close'));
    await sheet();
    fireEvent.click(button(/^Omelette/));
    await edit('50');
    fireEvent.click(button('Close'));
    fireEvent.click(await screen.findByRole('button', { name: 'Don’t save' }));
    expect(rows(await sheet())[0]).toBe('Omelette');
  });

  it('«Done» of an unedited meal goes back to the sheet (OCT-1578)', async () => {
    await open('/', today);
    await toMeal();
    unhurried(() => fireEvent.click(button('Done')));
    expect(rows(await sheet())[0]).toBe('Omelette');
  });

  it('saving a new weight comes back to new numbers, unsent too', async () => {
    await open(`/diary/${today}`, today);
    await toMeal();
    await edit('10');
    fireEvent.click(button('Save'));
    const again = await sheet();
    // A meal of today returns to «/».
    expect(location.pathname).toBe('/');
    await waitFor(() =>
      expect(rows(again)).toEqual(['Latte', 'Soup', 'Bread', 'Omelette']),
    );
  });

  it('a deleted meal: the sheet without it, the title has the focus, «Undo» works over the sheet', async () => {
    await open('/', today);
    await toMeal();
    fireEvent.click(button('Delete entry'));
    const again = await sheet();
    expect(rows(again)).toEqual(['Latte', 'Soup']);
    expect(document.activeElement?.tagName).toBe('H2');
    fireEvent.click(await within(again).findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(rows(again)).toHaveLength(4));
  });

  it('a meal moved to another day is not in the sheet of the first one', async () => {
    await open('/', today);
    await toMeal();
    fireEvent.change(screen.getByLabelText('Date and time'), {
      target: { value: `${yesterday}T12:00` },
    });
    fireEvent.click(button('Save'));
    const again = await sheet();
    await waitFor(() => expect(rows(again)).toEqual(['Latte', 'Soup']));
  });

  it('«Open» after a move shows the other day without the sheet', async () => {
    const before = addDays(today, -2);
    await open(`/diary/${yesterday}`, yesterday);
    await toMeal();
    fireEvent.change(screen.getByLabelText('Date and time'), {
      target: { value: `${before}T12:00` },
    });
    fireEvent.click(button('Save'));
    const again = await sheet(/^Fat on /);
    fireEvent.click(await within(again).findByRole('button', { name: 'Open' }));
    expect(location.pathname).toBe(`/diary/${before}`);
    await settle();
    noSheet();
  });

  it.each(['Tab today', 'Tab week'])(
    'leaving by «%s» drops the list',
    async (tab) => {
      await open('/', today);
      await toMeal();
      fireEvent.click(screen.getByText(tab));
      await settle();
      noSheet();
      await back(); // the meal again
      await weight();
      await back();
      await screen.findByRole('button', { name: /^Fat: / });
      await settle();
      noSheet();
    },
  );

  it.each(['Tab week', 'Camera'])(
    '«%s» with «Save and leave» does not open the list',
    async (way) => {
      await open('/', today);
      await toMeal();
      await edit('50');
      fireEvent.click(screen.getByText(way));
      fireEvent.click(
        await screen.findByRole('button', { name: 'Save and leave' }),
      );
      await screen.findByRole('button', { name: /^Fat: / });
      await settle();
      expect(screen.queryByRole('dialog', { name: /^Fat/ })).toBeNull();
    },
  );

  it('«Back» with «Save and leave» opens the list', async () => {
    await open('/', today);
    await toMeal();
    await edit('10');
    await back();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save and leave' }),
    );
    await sheet();
  });

  it('history past the day drops the list', async () => {
    await open('/', today);
    await toMeal();
    await act(async () => {
      history.go(-2);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByText('Elsewhere')).toBeTruthy();
    expect(takeReturn()).toBeNull();
  });

  it('a drink opens over the sheet; deleted, its row goes and the title has the focus', async () => {
    await open('/', today);
    fireEvent.click(await screen.findByRole('button', { name: /^Fat: / }));
    const list = await sheet();
    const row = within(list).getByRole('button', { name: /^Latte/ });
    row.focus();
    fireEvent.click(row);
    const drink = await screen.findByRole('dialog', { name: 'Drink' });
    fireEvent.click(within(drink).getByRole('button', { name: 'Close' }));
    expect(list.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(row);

    fireEvent.click(row);
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Drink' })).getByRole(
        'button',
        { name: /^Delete/ },
      ),
    );
    await waitFor(() => expect(rows(list)).not.toContain('Latte'));
    expect(document.activeElement).toBe(within(list).getByText('Fat'));
    fireEvent.click(await within(list).findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(rows(list)).toContain('Latte'));
  });
});

describe('sources of a micronutrient (OCT-1573)', () => {
  async function toMealFromIron() {
    await open('/', today, { micros: true });
    fireEvent.click(
      await screen.findByRole('button', { name: /^Fiber and micro/ }),
    );
    fireEvent.click(
      within(
        await screen.findByRole('dialog', { name: 'Micronutrients today' }),
      ).getByRole('button', { name: /^Iron/ }),
    );
    fireEvent.click(
      within(await sheet('Iron')).getByRole('button', { name: /^Omelette/ }),
    );
    await weight();
  }

  it('«Back» and a save open the same nutrient again', async () => {
    await toMealFromIron();
    await back();
    const again = await sheet('Iron');
    const row = within(again).getByRole('button', { name: /^Omelette/ });
    expect(document.activeElement).toBe(row);
    fireEvent.click(row);
    await edit('10');
    fireEvent.click(button('Save'));
    await waitFor(async () =>
      expect(rows(await sheet('Iron'))[0]).toBe('Latte'),
    );
  });

  it('a tab drops it', async () => {
    await toMealFromIron();
    fireEvent.click(screen.getByText('Tab today'));
    await settle();
    noSheet();
  });

  it('a drink keeps the sheet under it', async () => {
    await toMealFromIron();
    await back();
    const list = await sheet('Iron');
    fireEvent.click(within(list).getByRole('button', { name: /^Latte/ }));
    await screen.findByRole('dialog', { name: 'Drink' });
    expect(list.hasAttribute('open')).toBe(true);
  });
});
