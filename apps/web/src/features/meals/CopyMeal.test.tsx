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
import { Route, Router, Switch } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import {
  addDays,
  type Meal,
  type MealInput,
  type MeResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { UndoDeleteProvider } from '../diary/undoDelete';
import { MealEditExisting } from './MealEditScreen';

// copyMeals failing the next `n` times: the target meal gone meanwhile (ADR-0044 §2).
const fail = vi.hoisted(() => ({ copy: 0 }));
vi.mock('../../data/outbox', async (original) => {
  const real = await original<typeof import('../../data/outbox')>();
  return {
    ...real,
    copyMeals: (...a: Parameters<typeof real.copyMeals>) => {
      if (!fail.copy) return real.copyMeals(...a);
      fail.copy--;
      return Promise.reject(new Error('copy target is gone'));
    },
  };
});

const today = localToday();
const yesterday = addDays(today, -1);
const twoAgo = addDays(today, -2);

const dish = (name: string) => ({
  name,
  grams: 200,
  unit: 'g' as const,
  kcal: 250,
  proteinG: 10,
  fatG: 4,
  carbsG: 50,
  source: 'manual' as const,
  aiProvider: null,
  aiModel: null,
  confidence: null,
  recipeId: null,
  barcode: null,
  illustration: 'grains' as const,
  illustrationManual: false,
});

const meal = (clientId: string, localDate: string, name: string): Meal => ({
  id: clientId === 'src' ? 5 : 6,
  clientId,
  eatenAt: new Date(`${localDate}T19:55`).toISOString(),
  tzOffsetMin: -new Date(`${localDate}T19:55`).getTimezoneOffset(),
  localDate,
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: [dish(name)],
  kcal: 250,
  proteinG: 10,
  fatG: 4,
  carbsG: 50,
});

const source = meal('src', twoAgo, 'Buckwheat');
let sent: { method: string; url: string }[];

function setup(meals: Meal[], path = '/meal/src') {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url.startsWith('/api/meals')) {
        sent.push({ method, url });
        const body = JSON.parse(String(init?.body)) as Partial<MealInput>;
        const known = meals.find((m) => url.endsWith(`/${m.id}`));
        // The server's copy of what was sent, in the shape it answers with.
        return Response.json({
          ...(known ?? source),
          ...body,
          id: known?.id ?? 77,
          items: (body.items ?? known?.items ?? []).map((i) => ({
            ...dish(i.name),
            ...i,
          })),
        });
      }
      if (url === '/api/dishes/previous') return Response.json([null]);
      if (!url.startsWith('/api/sync'))
        throw new Error(`unexpected fetch ${method} ${url}`);
      return Response.json({
        rev: 1,
        more: false,
        meals: url === '/api/sync?since=0' ? meals : [],
        deletedMealClientIds: [],
      });
    }),
  );
  const at = memoryLocation({ path, record: true });
  render(
    <I18nProvider>
      <ToastProvider>
        <Router hook={at.hook}>
          <SessionContext
            value={{
              user: null,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <DataProvider
              user={{ id: 9, email: 'a@example.com' } as MeResponse}
            >
              <UndoDeleteProvider>
                <Switch>
                  <Route path="/meal/:clientId">
                    {({ clientId }) => <MealEditExisting clientId={clientId} />}
                  </Route>
                  <Route path="/diary/:date">
                    {({ date }) => <p>Diary {date}</p>}
                  </Route>
                  <Route>
                    <p>Today page</p>
                  </Route>
                </Switch>
              </UndoDeleteProvider>
            </DataProvider>
          </SessionContext>
        </Router>
      </ToastProvider>
    </I18nProvider>,
  );
  return at;
}

const dayMeals = async (date: string) => {
  const db = await openUserDb(9);
  const meals = await db.getAllFromIndex('meals', 'localDate', date);
  db.close();
  return meals;
};

async function openSheet() {
  fireEvent.click(await screen.findByRole('button', { name: 'Meal actions' }));
  fireEvent.click(await screen.findByText('Copy to…'));
  await screen.findByRole('heading', { name: 'Copy dinner' });
}

const copyButton = () => screen.getByRole('button', { name: /^Copy to / });

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  fail.copy = 0;
  vi.unstubAllGlobals();
  await clearLocal(9);
});

describe('«Copy to…» of a meal (OCT-617)', () => {
  it('joins a dinner already on the day; «Undo» gives it its dishes back', async () => {
    setup([source, meal('dst', yesterday, 'Soup')]);
    await openSheet();
    expect(
      screen
        .getByRole('button', { name: /^Today/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      within(screen.getByRole('dialog', { name: 'Copy dinner' }))
        .getByRole('radio', { name: 'Dinner' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.queryByText(/already has dinner/)).toBeNull();
    // No day after today (OCT-611): no «Tomorrow», the picker stops at today.
    expect(screen.queryByRole('button', { name: /^Tomorrow/ })).toBeNull();
    expect((screen.getByLabelText('Other day') as HTMLInputElement).max).toBe(
      today,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Yesterday/ }));
    expect(
      await screen.findByText(
        'This day already has dinner — the dishes will be added to it',
      ),
    ).toBeTruthy();
    await act(async () => fireEvent.click(copyButton()));
    expect(await screen.findByText(/^Dinner copied to /)).toBeTruthy();
    expect((await dayMeals(yesterday))[0]!.items.map((i) => i.name)).toEqual([
      'Soup',
      'Buckwheat',
    ]);
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Undo' })),
    );
    expect(await screen.findByText('Copy undone')).toBeTruthy();
    await waitFor(async () =>
      expect((await dayMeals(yesterday))[0]!.items.map((i) => i.name)).toEqual([
        'Soup',
      ]),
    );
    await waitFor(() =>
      expect(sent.filter((s) => s.method === 'PATCH').length).toBeGreaterThan(
        0,
      ),
    );
  });

  it('«Other day» still picks the day of the meal itself', async () => {
    setup([source]);
    await openSheet();
    const other = screen.getByLabelText('Other day') as HTMLInputElement;
    fireEvent.change(other, { target: { value: twoAgo } });
    expect(other.value).toBe(twoAgo);
    expect((copyButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('a double tap makes one copy; «Open» goes to the day', async () => {
    const at = setup([source]);
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: /^Yesterday/ }));
    await act(async () => {
      fireEvent.click(copyButton());
      fireEvent.click(copyButton());
    });
    await screen.findByText(/^Dinner copied to /);
    const copies = await dayMeals(yesterday);
    expect(copies).toHaveLength(1);
    expect(copies[0]!.items.map((i) => i.name)).toEqual(['Buckwheat']);
    await waitFor(() =>
      expect(sent).toContainEqual({ method: 'POST', url: '/api/meals' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(at.history.at(-1)).toBe(`/diary/${yesterday}`);
  });

  it('an edit of the copy takes «Undo» away', async () => {
    const at = setup([source]);
    await openSheet();
    await act(async () => fireEvent.click(copyButton()));
    await screen.findByText(/^Dinner copied to /);
    const [copy] = await dayMeals(today);
    await waitFor(() =>
      expect(sent).toContainEqual({ method: 'POST', url: '/api/meals' }),
    );
    act(() => at.navigate(`/meal/${copy!.clientId}`));
    // The copy's screen, not the source's still on its way out.
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Date and time') as HTMLInputElement).value,
      ).toMatch(new RegExp(`^${today}`)),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save' })),
    );
    await waitFor(() => expect(screen.queryByText(/copied to/)).toBeNull());
    await waitFor(() =>
      expect(sent.some((s) => s.method === 'PATCH')).toBe(true),
    );
  });

  it('plans again once when the target is gone; a second failure copies nothing', async () => {
    setup([source]);
    await openSheet();
    fail.copy = 1;
    await act(async () => fireEvent.click(copyButton()));
    await screen.findByText(/^Dinner copied to /);
    expect(await dayMeals(today)).toHaveLength(1);
    await waitFor(() =>
      expect(sent).toContainEqual({ method: 'POST', url: '/api/meals' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Meal actions' }));
    fireEvent.click(await screen.findByText('Copy to…'));
    fail.copy = 2;
    await act(async () => fireEvent.click(copyButton()));
    expect(await screen.findByText('Couldn’t copy. Try again.')).toBeTruthy();
    expect(await dayMeals(today)).toHaveLength(1);
  });
});
