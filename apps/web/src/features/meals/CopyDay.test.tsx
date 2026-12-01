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
  type MealType,
  type MeResponse,
} from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { localToday } from '../diary/day';
import { DiaryScreen } from '../diary/DiaryScreen';
import { UndoDeleteProvider } from '../diary/undoDelete';
import { MealEditExisting } from './MealEditScreen';

const today = localToday();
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

let n = 0;
const meal = (localDate: string, mealType: MealType, name: string): Meal => ({
  id: ++n,
  clientId: `m${n}`,
  eatenAt: new Date(
    `${localDate}T${mealType === 'dinner' ? 19 : '08'}:30`,
  ).toISOString(),
  tzOffsetMin: -new Date(`${localDate}T12:00`).getTimezoneOffset(),
  localDate,
  mealType,
  photo: null,
  recalcOffer: false,
  items: [dish(name)],
  kcal: 250,
  proteinG: 10,
  fatG: 4,
  carbsG: 50,
});

let sent: { method: string; url: string }[];
// No network: a write throws, as fetch does offline.
const net = { off: false };

function setup(meals: Meal[], date = twoAgo) {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url.startsWith('/api/meals')) {
        if (net.off) throw new TypeError('Failed to fetch');
        sent.push({ method, url });
        const body = JSON.parse(String(init?.body)) as Partial<MealInput>;
        const known = meals.find((m) => url.endsWith(`/${m.id}`));
        return Response.json({
          ...(known ?? meals[0]),
          ...body,
          id: known?.id ?? 100 + sent.length,
          items: (body.items ?? known?.items ?? []).map((i) => ({
            ...dish(i.name),
            ...i,
          })),
        });
      }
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
  const at = memoryLocation({ path: `/diary/${date}` });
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
                    {({ date }) => <DiaryScreen date={date} />}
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

const names = async (date: string) =>
  (await dayMeals(date))
    .flatMap((m) => m.items.map((i) => `${m.mealType}:${i.name}`))
    .sort();

async function openSheet() {
  fireEvent.click(await screen.findByRole('button', { name: 'Copy day' }));
  return screen.findByRole('dialog', { name: 'Copy day' });
}

const copyButton = () => screen.getByRole('button', { name: /^Copy 2 meals/ });

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(async () => {
  cleanup();
  net.off = false;
  vi.unstubAllGlobals();
  await clearLocal(9);
});

describe('«Copy day» (OCT-618)', () => {
  const day = () => [
    meal(twoAgo, 'breakfast', 'Oatmeal'),
    meal(twoAgo, 'dinner', 'Buckwheat'),
  ];

  it('confirms with the totals, copies into the same meals; «Undo» takes the whole copy back', async () => {
    setup([...day(), meal(today, 'dinner', 'Soup')]);
    const sheet = await openSheet();
    // The summary: the day, its meals and kcal.
    expect(within(sheet).getByText('2 meals')).toBeTruthy();
    expect(within(sheet).getByText('500 kcal')).toBeTruthy();
    // The day itself is no tile; the next day back takes its place.
    const weekday = (d: string) =>
      new Intl.DateTimeFormat('en', {
        weekday: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${d}T00:00:00Z`));
    const tiles = within(
      within(sheet).getByRole('group', { name: 'Which day' }),
    ).getAllByRole('button');
    expect(tiles).toHaveLength(5);
    expect(tiles.map((b) => b.textContent)).not.toContainEqual(
      expect.stringContaining(weekday(twoAgo)),
    );
    expect(tiles[4]!.textContent).toContain(weekday(addDays(today, -5)));
    expect(tiles[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(
      await within(sheet).findByText(
        /^This day already has 250 kcal — it will be 750 kcal\./,
      ),
    ).toBeTruthy();

    await act(async () => fireEvent.click(copyButton()));
    expect(await screen.findByText(/^2 meals copied to /)).toBeTruthy();
    expect(await names(today)).toEqual([
      'breakfast:Oatmeal',
      'dinner:Buckwheat',
      'dinner:Soup',
    ]);
    // The source day is as it was.
    expect(await names(twoAgo)).toEqual([
      'breakfast:Oatmeal',
      'dinner:Buckwheat',
    ]);

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Undo' })),
    );
    expect(await screen.findByText('Copy undone')).toBeTruthy();
    await waitFor(async () =>
      expect(await names(today)).toEqual(['dinner:Soup']),
    );
    await waitFor(() =>
      expect(sent.filter((s) => s.method !== 'GET').length).toBeGreaterThan(0),
    );
  });

  it('an edit of the second meal the copy touched takes «Undo» away (OCT-668)', async () => {
    // Breakfast is created, dinner joins today's Soup: the edit is of the joined one.
    const soup = meal(today, 'dinner', 'Soup');
    const at = setup([...day(), soup]);
    await openSheet();
    await act(async () => fireEvent.click(copyButton()));
    await screen.findByText(/^2 meals copied to /);
    await waitFor(() =>
      expect(sent.filter((s) => s.method !== 'GET').length).toBe(2),
    );
    act(() => at.navigate(`/meal/${soup.clientId}`));
    fireEvent.click(await screen.findByRole('radio', { name: 'Lunch' }));
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save' })),
    );
    await waitFor(() => expect(screen.queryByText(/copied to/)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    await waitFor(() =>
      expect(sent.filter((s) => s.method === 'PATCH').length).toBe(2),
    );
  });

  it('an empty target says «same meals»; «Other day» never picks the day itself', async () => {
    setup(day());
    const sheet = await openSheet();
    expect(
      await within(sheet).findByText('Dishes go into the same meals.'),
    ).toBeTruthy();
    const picked = within(sheet)
      .getAllByRole('button', { pressed: true })
      .map((b) => b.textContent);
    const other = within(sheet).getByLabelText('Other day') as HTMLInputElement;
    fireEvent.change(other, { target: { value: twoAgo } });
    expect(other.value).not.toBe(twoAgo);
    expect(
      within(sheet)
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent),
    ).toEqual(picked);
    expect((copyButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('copying today: the picker stops at yesterday, a later day lands there', async () => {
    setup(
      [meal(today, 'breakfast', 'Oatmeal'), meal(today, 'dinner', 'Buckwheat')],
      today,
    );
    const sheet = await openSheet();
    const other = within(sheet).getByLabelText('Other day') as HTMLInputElement;
    expect(other.max).toBe(addDays(today, -1));
    fireEvent.change(other, { target: { value: addDays(today, 3) } });
    expect(
      within(sheet)
        .getByRole('button', { name: /^Yesterday/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('copies offline: the whole copy waits in the queue', async () => {
    setup(day());
    const sheet = await openSheet();
    await within(sheet).findByText('Dishes go into the same meals.');
    net.off = true;
    fireEvent.click(within(sheet).getByRole('button', { name: /^Yesterday/ }));
    await act(async () => fireEvent.click(copyButton()));
    await screen.findByText(/^2 meals copied to /);
    expect(await names(addDays(today, -1))).toEqual([
      'breakfast:Oatmeal',
      'dinner:Buckwheat',
    ]);
    const db = await openUserDb(9);
    expect((await db.getAll('outbox')).length).toBeGreaterThan(0);
    db.close();
    expect(sent).toEqual([]);
  });

  it('a day without meals has no «Copy day»', async () => {
    setup(day(), addDays(today, -1));
    await screen.findByText('No entries');
    expect(screen.queryByRole('button', { name: 'Copy day' })).toBeNull();
  });
});
