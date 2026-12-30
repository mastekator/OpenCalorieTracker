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
import {
  WATER_GOAL_ML,
  type AccountSettings,
  type Drink,
  type DrinkEntry,
  type MeResponse,
} from '@oct/shared';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { emitChange } from '../../data/changes';
import { openUserDb, type Op, type StoredDrinkEntry } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { en } from '../../i18n/locales/en';
import { ToastProvider } from '../../ui/Toast/Toast';
import { TodayScreen } from '../diary/TodayScreen';
import { UndoDeleteProvider } from '../diary/undoDelete';
import { requestDialogClose } from '../../ui/useModalDialog';
import { PILAF, SHAKE } from '../kitchen/fixtures';
import { amountMl } from './AmountSheet';
import { HOLD_MS, levelY, SPARKS_KEY, WaterCard } from './WaterCard';

// One-shot failure of a local write: a full storage, say (OCT-573).
const fail = vi.hoisted(() => ({ entry: false }));
vi.mock('../../data/outbox', async (original) => {
  const real = await original<typeof import('../../data/outbox')>();
  return {
    ...real,
    createDrinkEntry: (...a: Parameters<typeof real.createDrinkEntry>) => {
      if (!fail.entry) return real.createDrinkEntry(...a);
      fail.entry = false;
      return Promise.reject(new Error('QuotaExceededError'));
    },
  };
});

// One test runs as the app build.
const native = vi.hoisted(() => ({ on: false }));
vi.mock('../../native/flag', () => ({
  get NATIVE() {
    return native.on;
  },
}));

const USER = { id: 7 } as MeResponse;
const TODAY = '2026-11-14';

const entry = (over: Partial<DrinkEntry>): DrinkEntry => ({
  clientId: '00000000-0000-4000-8000-0000000000d1',
  date: TODAY,
  takenAt: '2026-11-14T10:00:00.000Z',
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

const drink = (id: number, name: string): Drink => ({
  id,
  name,
  illustration: 'drinks',
  kcal: 43,
  proteinG: 0.5,
  fatG: 0,
  carbsG: 3.6,
  countsWater: false,
  photoId: null,
  defaultMl: null,
  deleted: false,
});

/** Sync brings nothing; a drink entry POST echoes the entry (or fails offline), DELETE succeeds. */
function serve({ offline = false } = {}) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    if (path === '/api/drinks' && init?.method === 'POST')
      return Response.json({ ...body, id: 9, deleted: false }, { status: 201 });
    if (path === '/api/drinks/3' && init?.method === 'PATCH')
      return Response.json({ ...drink(3, 'Beer'), ...body });
    if (offline && path.startsWith('/api/drink-entries'))
      throw new TypeError('Failed to fetch');
    if (path.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
      });
    if (path === '/api/drink-entries' && init?.method === 'POST')
      return Response.json(
        entry({ ...JSON.parse(init.body as string), kcal: 0 }),
        { status: 201 },
      );
    if (path.startsWith('/api/drink-entries/'))
      return new Response(null, { status: 204 });
    if (path === '/api/account/settings' && init?.method === 'PATCH')
      return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function seed(
  waterEnabled: boolean,
  entries: DrinkEntry[] = [],
  drinks: Drink[] = [],
) {
  const db = await openUserDb(USER.id);
  await db.put(
    'kv',
    { units: 'metric', locale: 'en', waterEnabled } as AccountSettings,
    'settings',
  );
  for (const e of entries) await db.put('drinkEntries', e);
  for (const d of drinks) await db.put('drinks', d);
  db.close();
}

/** The row's tiles by name, «Your drink» last. */
const row = () =>
  [
    ...screen
      .getByRole('list', { name: /^Drinks: a tap/ })
      .querySelectorAll('.drink-tile'),
  ].map((b) => b.getAttribute('aria-label')!.split(',')[0]);

function renderToday() {
  render(
    <I18nProvider>
      <ToastProvider>
        <Router hook={memoryLocation({ path: '/' }).hook}>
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
                <TodayScreen />
              </UndoDeleteProvider>
            </DataProvider>
          </SessionContext>
        </Router>
      </ToastProvider>
    </I18nProvider>,
  );
}

const localEntries = async () => {
  const db = await openUserDb(USER.id);
  const all = await db.getAll('drinkEntries');
  db.close();
  return all;
};

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 14, 12));
});
afterEach(async () => {
  cleanup();
  native.on = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.removeItem(SPARKS_KEY);
  await clearLocal(USER.id);
});

describe('Water on Today (OCT-147)', () => {
  it('logs 250 ml with one tap, toasts it, and «Undo» takes it back', async () => {
    const fetch = serve();
    await seed(true);
    renderToday();
    // No entry yet: the hint.
    expect(
      await screen.findByText(
        'Tap a drink to log it. Hold to choose the amount or add it to favorites.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Tea, add 250\sml$/ }));

    expect(await screen.findByText('+250 ml · Tea')).toBeTruthy();
    await screen.findByText('of 2,000 ml · 13% of the goal');
    expect((await localEntries()).map((e) => [e.drinkKey, e.ml])).toEqual([
      ['tea', 250],
    ]);
    expect(screen.queryByText(/^Tap a drink/)).toBeNull();
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/drink-entries',
        expect.objectContaining({ method: 'POST' }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await screen.findByText('of 2,000 ml · 0% of the goal');
    expect(await localEntries()).toEqual([]);
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/drink-entries\//),
        expect.objectContaining({ method: 'DELETE' }),
      ),
    );
  });

  it('a failed log says so instead of the «+250 ml» toast (OCT-573)', async () => {
    serve();
    await seed(true);
    renderToday();
    fail.entry = true;
    fireEvent.click(
      await screen.findByRole('button', { name: /^Tea, add 250\sml$/ }),
    );
    expect(
      await screen.findByText('Couldn’t save the drink. Try again'),
    ).toBeTruthy();
    expect(screen.queryByText('+250 ml · Tea')).toBeNull();
    expect(await localEntries()).toEqual([]);
  });

  it('shows kcal drinks as one row among the meals, opening in place (AC-3.5)', async () => {
    serve();
    await seed(true, [
      entry({}),
      entry({
        clientId: '00000000-0000-4000-8000-0000000000d2',
        drinkKey: 'juice',
        illustration: 'drinks',
        kcal: 113,
      }),
    ]);
    renderToday();
    const row = await screen.findByRole('button', { name: /^Drinks/ });
    expect(row.textContent).toContain('Juice');
    expect(row.textContent).toContain('113');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row);
    const juice = document.querySelector('.drinks-row__entry')!;
    expect(juice.textContent).toContain(' 250\u00a0ml');
    // Water has no kcal: not in the row.
    expect(juice.parentElement!.textContent).not.toContain('Water');
  });

  it('a hold of 500 ms opens the menu, its click logs nothing; «500 ml» logs 500', async () => {
    serve();
    await seed(true);
    renderToday();
    const tea = await screen.findByRole('button', { name: /^Tea, add/ });
    fireEvent.pointerDown(tea, { button: 0, clientX: 5, clientY: 5 });
    await new Promise((r) => setTimeout(r, HOLD_MS - 200));
    expect(screen.queryByRole('menu')).toBeNull();
    await screen.findByRole('menu', {}, { timeout: 1000 });
    fireEvent.pointerUp(tea);
    fireEvent.click(tea, { detail: 1 });
    expect(await localEntries()).toEqual([]);

    fireEvent.click(screen.getByRole('menuitem', { name: /^500\sml$/ }));
    expect(await screen.findByText('+500 ml · Tea')).toBeTruthy();
    expect((await localEntries()).map((e) => [e.drinkKey, e.ml])).toEqual([
      ['tea', 500],
    ]);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('a short tap still logs 250 ml, a move cancels the hold', async () => {
    serve();
    await seed(true);
    renderToday();
    const tea = await screen.findByRole('button', { name: /^Tea, add/ });
    fireEvent.pointerDown(tea, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(tea, { clientX: 40, clientY: 5 });
    await new Promise((r) => setTimeout(r, HOLD_MS + 100));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.pointerUp(tea);
    fireEvent.click(tea, { detail: 1 });
    expect(await screen.findByText('+250 ml · Tea')).toBeTruthy();
  });

  it('the context menu opens it too; «Other amount» checks the range and logs ml', async () => {
    serve();
    await seed(true);
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Juice, add/ }),
    );
    // kcal of each amount, per 100 ml in the head.
    expect(screen.getByText('Juice · 45 kcal per 100 ml')).toBeTruthy();
    expect(
      screen.getByRole('menuitem', { name: /^250\sml 113\skcal$/ }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Other amount…' }));

    const field = await screen.findByRole('textbox', { name: 'Amount' });
    const add = () => screen.getByRole('button', { name: 'Add' });
    expect(screen.getByText('From 10 ml to 2,000 ml')).toBeTruthy();
    expect(field.getAttribute('aria-invalid')).not.toBe('true');
    expect((add() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: '2500' } });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect((add() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: '300' } });
    expect(screen.getByText('135 kcal')).toBeTruthy();
    fireEvent.click(add());
    expect(await screen.findByText('+300 ml · Juice · 135 kcal')).toBeTruthy();
    expect((await localEntries()).map((e) => [e.drinkKey, e.ml])).toEqual([
      ['juice', 300],
    ]);
  });

  it('the tile is a plain button with a hold hint; «more» is reachable by role and opens the menu (OCT-574)', async () => {
    serve();
    await seed(true);
    renderToday();
    const tile = await screen.findByRole('button', { name: /^Juice, add/ });
    expect(tile.hasAttribute('aria-haspopup')).toBe(false);
    expect(tile.getAttribute('aria-keyshortcuts')).toBe('Shift+F10');
    expect(tile.getAttribute('aria-description')).toBe(
      'Press and hold for another amount',
    );
    const more = screen.getByRole('button', {
      name: 'Juice: choose the amount',
    });
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    fireEvent.click(more);
    expect(screen.getByText('Juice · 45 kcal per 100 ml')).toBeTruthy();
  });

  it('«Hide from the row» hides a built-in; water has no such item', async () => {
    serve();
    await seed(true);
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Water, add/ }),
    );
    expect(
      screen.queryByRole('menuitem', { name: 'Hide from the row' }),
    ).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.keyDown(screen.getByRole('button', { name: /^Tea, add/ }), {
      key: 'F10',
      shiftKey: true,
    });
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Hide from the row' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Tea, add/ })).toBeNull(),
    );
    const db = await openUserDb(USER.id);
    const settings = (await db.get('kv', 'settings')) as AccountSettings;
    db.close();
    expect(settings.hiddenDrinks).toEqual(['tea']);
  });

  it('«Add to favorites» lifts a drink after water in the order starred; «Remove» puts it back (OCT-638)', async () => {
    const fetch = serve();
    await seed(true);
    renderToday();
    const star = async (name: string, item: string) => {
      fireEvent.contextMenu(
        await screen.findByRole('button', { name: new RegExp(`^${name},`) }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: item }));
    };
    const start = (await screen.findAllByRole('button', { name: /, add/ }))
      .length;
    expect(row()[1]).not.toBe('Juice');

    await star('Juice', 'Add to favorites');
    await screen.findByRole('button', { name: /^Juice, favorite, add/ });
    expect(row().slice(0, 2)).toEqual(['Water', 'Juice']);
    await star('Tea', 'Add to favorites');
    await screen.findByRole('button', { name: /^Tea, favorite, add/ });
    expect(row().slice(0, 3)).toEqual(['Water', 'Juice', 'Tea']);

    await star('Juice', 'Remove from favorites');
    await waitFor(() => expect(row().slice(0, 2)).toEqual(['Water', 'Tea']));
    expect(screen.getAllByRole('button', { name: /, add/ })).toHaveLength(
      start,
    );
    const db = await openUserDb(USER.id);
    const settings = (await db.get('kv', 'settings')) as AccountSettings;
    db.close();
    expect(settings.favoriteDrinks).toEqual(['tea']);
    await waitFor(() =>
      expect(
        fetch.mock.calls
          .filter(([path]) => path === '/api/account/settings')
          .map(([, init]) => JSON.parse(init!.body as string).favoriteDrinks)
          .at(-1),
      ).toEqual(['tea']),
    );

    // Water stays first: it has no star item.
    fireEvent.contextMenu(screen.getByRole('button', { name: /^Water, add/ }));
    expect(
      screen.queryByRole('menuitem', { name: 'Add to favorites' }),
    ).toBeNull();
  });

  it('20 favourites: «Add to favorites» is gone, «Remove» stays; a deleted one frees its slot (OCT-638)', async () => {
    serve();
    const own = Array.from({ length: 19 }, (_, i) =>
      drink(i + 1, `Own ${i + 1}`),
    );
    await seed(true, [], own);
    const db = await openUserDb(USER.id);
    const keys = [
      'tea',
      ...Array.from({ length: 19 }, (_, i) => `custom:${i + 1}`),
    ];
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: 'en',
        waterEnabled: true,
        favoriteDrinks: keys,
      } as AccountSettings,
      'settings',
    );
    db.close();
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Juice, add/ }),
    );
    expect(
      screen.queryByRole('menuitem', { name: 'Add to favorites' }),
    ).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.contextMenu(
      screen.getByRole('button', { name: /^Tea, favorite/ }),
    );
    expect(
      screen.getByRole('menuitem', { name: 'Remove from favorites' }),
    ).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    cleanup();
    const db2 = await openUserDb(USER.id);
    await db2.put('drinks', { ...own[0]!, deleted: true });
    db2.close();
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Juice, add/ }),
    );
    expect(
      screen.getByRole('menuitem', { name: 'Add to favorites' }),
    ).toBeTruthy();
  });

  it('a photo drink 3 times: «Save to my drinks?»; closing is kept per name, «Save» opens the drink form (OCT-638)', async () => {
    serve();
    const photo = (n: number, name: string, date = TODAY) =>
      entry({
        clientId: `00000000-0000-4000-8000-00000000${String(n).padStart(4, '0')}`,
        date,
        takenAt: `${date}T0${n % 10}:00:00.000Z`,
        drinkKey: null,
        name,
        illustration: 'drinks',
        ml: 300,
        countsWater: true,
        kcal: 180,
        proteinG: 6,
        fatG: 9,
        carbsG: 18,
      });
    await seed(true, [
      photo(1, 'Flat white', '2026-11-01'),
      photo(2, 'Flat white', '2026-11-05'),
      photo(3, 'Flat white'),
      photo(4, 'Coconut latte', '2026-11-02'),
      photo(5, 'Coconut latte', '2026-11-10'),
      photo(6, 'Coconut latte'),
      photo(7, 'Mint tea'),
      photo(8, 'Mint tea'),
    ]);
    renderToday();
    const tip = () =>
      screen.queryByText('Save to my drinks?')?.closest('.banner') as
        HTMLElement | null | undefined;
    await waitFor(() => expect(tip()).toBeTruthy());
    const first = tip()!.textContent!.includes('Flat white')
      ? 'Flat white'
      : 'Coconut latte';
    const second = first === 'Flat white' ? 'Coconut latte' : 'Flat white';
    fireEvent.click(
      within(tip()!).getByRole('button', { name: 'Dismiss tip' }),
    );
    await waitFor(() => expect(tip()?.textContent).toContain(second));

    // Closed for good: a new render shows the second name, never the first.
    cleanup();
    renderToday();
    await waitFor(() => expect(tip()?.textContent).toContain(second));
    expect(tip()!.textContent).not.toContain(first);

    fireEvent.click(within(tip()!).getByRole('button', { name: 'Save' }));
    expect(
      ((await screen.findByLabelText('Name')) as HTMLInputElement).value,
    ).toBe(second);
    // 180 kcal in 300 ml: 60 per 100 ml.
    expect((screen.getByLabelText(/^Calories/) as HTMLInputElement).value).toBe(
      '60',
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }),
    );
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());

    // Mint tea twice only; with both others closed there is no tip.
    fireEvent.click(
      within(tip()!).getByRole('button', { name: 'Dismiss tip' }),
    );
    await waitFor(() => expect(tip()).toBeFalsy());
    for (const n of [first, second])
      localStorage.removeItem(`oct.drinkHint.${n.toLowerCase()}`);
  });

  it('«Edit drink» opens an own drink with its values; saving renames the tile', async () => {
    const fetch = serve();
    await seed(true, [], [drink(3, 'Beer')]);
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Tea, add/ }),
    );
    expect(screen.queryByRole('menuitem', { name: 'Edit drink' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.contextMenu(screen.getByRole('button', { name: /^Beer, not/ }));
    expect(
      screen.queryByRole('menuitem', { name: 'Hide from the row' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit drink' }));
    const name = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(name.value).toBe('Beer');
    expect((screen.getByLabelText('Calories') as HTMLInputElement).value).toBe(
      '43',
    );
    fireEvent.change(name, { target: { value: 'Lager' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByRole('button', { name: /^Lager, not/ }),
    ).toBeTruthy();
    expect(row().at(-2)).toBe('Lager');
    expect(fetch).toHaveBeenCalledWith(
      '/api/drinks/3',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('a drink recipe joins the row: a tap logs one serving, the menu opens the recipe (ADR-0046 §4)', async () => {
    serve();
    await seed(true);
    const db = await openUserDb(USER.id);
    await db.put('recipes', { ...SHAKE, isDrink: true });
    await db.put('recipes', { ...PILAF });
    db.close();
    renderToday();
    const tile = await screen.findByRole('button', {
      name: /^Protein shake, recipe, one serving, add 350\sml$/,
    });
    expect(row()).not.toContain('Homemade pilaf');
    fireEvent.click(tile);
    expect(await screen.findByText(/^\+350 ml · Protein shake/)).toBeTruthy();
    expect((await localEntries()).map((e) => [e.drinkKey, e.ml])).toEqual([
      ['recipe:4', 350],
    ]);

    fireEvent.contextMenu(tile);
    expect(screen.getByRole('menuitem', { name: 'Open recipe' })).toBeTruthy();
    expect(
      screen.getByRole('menuitem', { name: 'Add to favorites' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('menuitem', { name: 'Hide from the row' }),
    ).toBeNull();
  });

  it('«Your drink» at the end of the row creates a drink, which joins the row', async () => {
    serve();
    await seed(true, [], [drink(3, 'Beer')]);
    renderToday();
    fireEvent.click(await screen.findByRole('button', { name: 'Your drink' }));
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'My latte' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    // No entries yet: after the built-ins and older own drinks (drinkRowOrder).
    await waitFor(() =>
      expect(row().slice(-3)).toEqual(['Beer', 'My latte', 'Your drink']),
    );
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('an own drink: a tap logs its default amount, else 250; its photo on the tile and in «Water today» (ADR-0046 §4)', async () => {
    serve();
    await seed(
      true,
      [
        entry({
          drinkKey: 'custom:3',
          name: 'Beer',
          illustration: 'drinks',
          kcal: 100,
        }),
        // Its drink is deleted: the snapshot's name and the illustration.
        entry({
          clientId: '00000000-0000-4000-8000-0000000000d2',
          drinkKey: 'custom:8',
          name: 'Old kvass',
          illustration: 'drinks',
          kcal: 50,
        }),
      ],
      [
        { ...drink(3, 'Beer'), photoId: 'beer.jpg', defaultMl: 330 },
        drink(5, 'Kvass'),
      ],
    );
    renderToday();
    const beer = await screen.findByRole('button', {
      name: /^Beer, not counted as water, add 330\sml$/,
    });
    expect(beer.querySelector('img')!.getAttribute('src')).toBe(
      '/api/photos/beer.jpg',
    );
    const kvass = screen.getByRole('button', { name: /^Kvass, not.*250\sml$/ });
    expect(kvass.querySelector('img')).toBeNull();
    expect(kvass.querySelector('.dish-illo')).toBeTruthy();

    fireEvent.click(beer);
    fireEvent.click(kvass);
    await waitFor(async () =>
      expect(
        (await localEntries())
          .filter((e) => e.date === TODAY && e.drinkKey !== 'custom:8')
          .map((e) => [e.drinkKey, e.ml])
          .sort(),
      ).toEqual([
        ['custom:3', 250],
        ['custom:3', 330],
        ['custom:5', 250],
      ]),
    );

    fireEvent.click(screen.getByRole('button', { name: /of 2,000\sml/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Water today' });
    const art = (name: string) =>
      within(sheet)
        .getAllByText(name)[0]!
        .closest('.water-day__entry')!
        .querySelector('img');
    expect(art('Beer')!.getAttribute('src')).toBe('/api/photos/beer.jpg');
    expect(art('Old kvass')).toBeNull();
  });

  it('«Water today»: «Save to my drinks» on a photo entry opens the form from its snapshot, no photo (OCT-660)', async () => {
    const fetch = serve();
    await seed(true, [
      entry({}),
      entry({
        clientId: '00000000-0000-4000-8000-0000000000d2',
        drinkKey: null,
        name: 'Coconut latte',
        illustration: 'drinks',
        ml: 350,
        kcal: 210,
        proteinG: 3.5,
        fatG: 11,
        carbsG: 15,
      }),
    ]);
    renderToday();
    fireEvent.click(
      await screen.findByRole('button', { name: /of 2,000\sml/ }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Water today' });
    // Only the photo entry: water from the row has nothing to save.
    const [button, ...more] = within(sheet).getAllByRole('button', {
      name: 'Save to my drinks: Coconut latte',
    });
    expect(more).toEqual([]);
    // WCAG 2.5.3: the name starts with the whole visible text, then the drink.
    expect(button!.textContent).toBe(en.water.save_drink);
    expect(button!.getAttribute('aria-label')).toMatch(
      new RegExp(`^${en.water.save_drink}.*Coconut latte`),
    );
    fireEvent.click(button!);
    const form = await screen.findByRole('dialog', { name: 'To my drinks' });
    expect(
      (within(form).getByLabelText('Name') as HTMLInputElement).value,
    ).toBe('Coconut latte');
    // 210 kcal in 350 ml: 60 per 100 ml.
    expect(
      (within(form).getByLabelText(/^Calories/) as HTMLInputElement).value,
    ).toBe('60');
    expect(form.querySelector('img')).toBeNull();
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved to my drinks')).toBeTruthy();
    const post = fetch.mock.calls.find(
      ([path, init]) => path === '/api/drinks' && init?.method === 'POST',
    )!;
    expect(JSON.parse(post[1]!.body as string)).toMatchObject({
      name: 'Coconut latte',
      kcal: 60,
      fatG: 3.1,
      defaultMl: 350,
      photoId: null,
    });
    await waitFor(() => expect(row()).toContain('Coconut latte'));
  });

  it('deleting from the row offers «Undo», which puts the drink back in its place', async () => {
    const fetch = serve();
    await seed(true, [], [drink(3, 'Beer'), drink(5, 'Kvass')]);
    renderToday();
    await screen.findByRole('button', { name: /^Beer, not/ });
    const before = row();
    fireEvent.contextMenu(screen.getByRole('button', { name: /^Beer, not/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit drink' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete drink' }),
    );
    await waitFor(() => expect(row()).not.toContain('Beer'));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(row()).toEqual(before));
    expect(fetch.mock.calls.some(([p]) => p === '/api/drinks/3')).toBe(false);
  });

  it('«In my drinks» replaces the button of a saved name, back once the drink is deleted; no tip', async () => {
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const long = `${'Coconut latte with oat milk and vanilla '}${'and cinnamon '.repeat(3)}`;
    const photo = (n: number, name: string) =>
      entry({
        clientId: `00000000-0000-4000-8000-0000000000e${n}`,
        drinkKey: null,
        name,
        kcal: 210,
      });
    await seed(
      true,
      [
        ...[1, 2, 3].map((n) => photo(n, 'COCONUT  latte')),
        photo(4, long),
        photo(5, 'Mocha'),
        entry({}),
      ],
      [drink(3, 'Coconut latte'), drink(4, long.slice(0, 40).trim())],
    );
    renderToday();
    fireEvent.click(
      await screen.findByRole('button', { name: /of 2,000\sml/ }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Water today' });
    // Three by name, one by its first 40 characters; water from the row has neither.
    expect(within(sheet).getAllByText('In my drinks')).toHaveLength(4);
    expect(
      within(sheet)
        .getAllByRole('button', { name: /^Save to my drinks/ })
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Save to my drinks: Mocha']);
    expect(screen.queryByText('Save to my drinks?')).toBeNull();
  });

  it('a name just deleted is free at once: its delete goes first and «Undo» is gone', async () => {
    const real = serve();
    let gone = () => {};
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      if (path.startsWith('/api/drinks')) sent.push(`${init!.method} ${path}`);
      if (init?.method === 'DELETE')
        await new Promise<void>((done) => (gone = done));
      return real(path, init);
    });
    await seed(
      true,
      [entry({ drinkKey: null, name: 'Beer', kcal: 100 })],
      [drink(3, 'Beer')],
    );
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Beer, not/ }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit drink' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete drink' }),
    );
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /of 2,000\sml/ }));
    // The caption is a button again while «Undo» is still offered.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save to my drinks: Beer' }),
    );
    const form = await screen.findByRole('dialog', { name: 'To my drinks' });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toEqual(['DELETE /api/drinks/3']));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(),
    );
    // Not before the delete is through.
    await act(async () => {});
    expect(sent).toHaveLength(1);
    gone();
    expect(await screen.findByText('Saved to my drinks')).toBeTruthy();
    expect(sent).toEqual(['DELETE /api/drinks/3', 'POST /api/drinks']);
    await waitFor(() => expect(row()).toContain('Beer'));
  });

  it('offline: an own drink from the row cannot be saved or deleted, with the reason', async () => {
    serve();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await seed(true, [], [drink(3, 'Beer')]);
    renderToday();
    fireEvent.contextMenu(
      await screen.findByRole('button', { name: /^Beer, not/ }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit drink' }));
    const save = (await screen.findByRole('button', {
      name: 'Save',
    })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Delete drink',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.getByText(
        'Without a connection you can log drinks, but not create or change them.',
      ),
    ).toBeTruthy();
  });

  it('«Water today» offline: an unsent entry deletes with «Undo», a sent one cannot', async () => {
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await seed(true, [entry({})]);
    renderToday();
    fireEvent.click(await screen.findByRole('button', { name: /^Tea, add/ }));
    await screen.findByText('+250 ml · Tea');
    fireEvent.click(screen.getByRole('button', { name: /of 2,000\sml/ }));

    const sheet = await screen.findByRole('dialog', { name: 'Water today' });
    const sent = within(sheet).getByRole('button', {
      name: /^Delete: Water,/,
    });
    expect(sent.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(sent);
    expect(
      within(sheet).getByRole('button', { name: /^Delete: Water,/ }),
    ).toBeTruthy();
    expect(
      within(sheet).getByText(
        /Entries logged offline can be edited or deleted/,
      ),
    ).toBeTruthy();

    const tea = await within(sheet).findByRole('button', {
      name: /^Delete: Tea,/,
    });
    await waitFor(() =>
      expect(within(sheet).getByText('waiting to sync')).toBeTruthy(),
    );
    // As logged from a shot that waits for the network (ADR-0091 §4).
    const db = await openUserDb(USER.id);
    const photoKey = 'drinkPhoto:1';
    const logged = (await db.getAll('drinkEntries')).find(
      (e) => e.drinkKey === 'tea',
    )!;
    await db.put('drinkEntries', { ...logged, photoKey });
    const [create] = await db.getAll('outbox');
    await db.put('outbox', { ...create, photoKey } as Op);
    await db.put(
      'photos',
      { data: new ArrayBuffer(1), type: 'image/jpeg' },
      photoKey,
    );
    fireEvent.click(tea);
    await waitFor(() =>
      expect(
        within(sheet).queryByRole('button', { name: /^Delete: Tea,/ }),
      ).toBeNull(),
    );
    expect(await screen.findByText('Deleted')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await within(sheet).findByRole('button', { name: /^Delete: Tea,/ });
    // Back with its photo, though it is the only entry of the shot (AC-3.3).
    expect(await db.get('drinkEntries', logged.clientId)).toMatchObject({
      photoKey,
    });
    expect(await db.count('photos')).toBe(1);

    // Delete again and let the window end: the entry leaves the local copy offline.
    fireEvent.click(
      within(sheet).getByRole('button', { name: /^Delete: Tea,/ }),
    );
    await waitFor(() =>
      expect(
        within(sheet).queryByRole('button', { name: /^Delete: Tea,/ }),
      ).toBeNull(),
    );
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(async () =>
      expect((await localEntries()).map((e) => e.drinkKey)).toEqual(['water']),
    );
    expect(await db.count('photos')).toBe(0);
    db.close();
  });

  it('«Water today»: a tap on an unsent entry edits it offline; a sent one is locked (OCT-793)', async () => {
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    // Refused there, so not sent yet: it goes again with the edit.
    const tea = entry({
      clientId: '00000000-0000-4000-8000-0000000000d2',
      drinkKey: 'tea',
      illustration: 'drinks',
    });
    await seed(true, [entry({}), tea]);
    const db = await openUserDb(USER.id);
    await db.add('outbox', {
      kind: 'createDrinkEntry',
      clientId: `drink:${tea.clientId}`,
      body: {
        clientId: tea.clientId,
        drinkKey: 'tea',
        ml: 250,
        date: TODAY,
        takenAt: tea.takenAt,
      },
      sent: true,
      error: 'date_in_future',
    });
    db.close();
    renderToday();
    fireEvent.click(
      await screen.findByRole('button', { name: /of 2,000\sml/ }),
    );
    const day = await screen.findByRole('dialog', { name: 'Water today' });

    fireEvent.click(
      await within(day).findByRole('button', { name: /^Edit: Water,/ }),
    );
    let edit = await screen.findByRole('dialog', { name: 'Drink' });
    await within(edit).findByText(
      'Sent entries can be edited once you’re back online',
    );
    fireEvent.click(within(edit).getByRole('button', { name: 'Close' }));

    fireEvent.click(within(day).getByRole('button', { name: /^Edit: Tea,/ }));
    edit = await screen.findByRole('dialog', { name: 'Drink' });
    const amount = within(edit).getByRole('textbox', { name: 'Amount' });
    // Unlocked once the queue is read.
    await waitFor(() => expect(amount.matches(':disabled')).toBe(false));
    fireEvent.change(amount, { target: { value: '330' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Entry updated')).toBeTruthy();
    await within(day).findByRole('button', { name: /^Edit: Tea, .*330\sml$/ });
  });

  it('the app, «Water today»: an entry waiting to sync can’t be edited offline, but can be deleted (OCT-734)', async () => {
    native.on = true;
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const tea = entry({ drinkKey: 'tea', illustration: 'drinks' });
    const water = entry({
      clientId: '00000000-0000-4000-8000-0000000000d2',
    });
    await seed(true, [tea, water]);
    const db = await openUserDb(USER.id);
    await db.add('outbox', {
      kind: 'createDrinkEntry',
      clientId: `drink:${tea.clientId}`,
      body: {
        clientId: tea.clientId,
        drinkKey: 'tea',
        ml: 250,
        date: TODAY,
        takenAt: tea.takenAt,
      },
      // The background runner has it.
      sent: true,
    });
    db.close();
    renderToday();
    fireEvent.click(
      await screen.findByRole('button', { name: /of 2,000\sml/ }),
    );
    const day = await screen.findByRole('dialog', { name: 'Water today' });
    within(day).getByText(
      'Entries logged offline can be deleted right away. Editing waits until you’re back online.',
    );

    // A sent one: nothing can change.
    fireEvent.click(
      await within(day).findByRole('button', { name: /^Edit: Water,/ }),
    );
    let edit = await screen.findByRole('dialog', { name: 'Drink' });
    await within(edit).findByText(
      'Sent entries can be edited once you’re back online',
    );
    expect(
      within(edit)
        .getByRole('button', { name: 'Delete entry' })
        .matches(':disabled'),
    ).toBe(true);
    fireEvent.click(within(edit).getByRole('button', { name: 'Close' }));

    fireEvent.click(within(day).getByRole('button', { name: /^Edit: Tea,/ }));
    edit = await screen.findByRole('dialog', { name: 'Drink' });
    await within(edit).findByText(
      'This entry can be edited once it’s synced. You can delete it now.',
    );
    expect(
      within(edit)
        .getByRole('textbox', { name: 'Amount' })
        .matches(':disabled'),
    ).toBe(true);
    fireEvent.click(within(edit).getByRole('button', { name: 'Delete entry' }));
    await waitFor(() =>
      expect(
        within(day).queryByRole('button', { name: /^Edit: Tea,/ }),
      ).toBeNull(),
    );
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(async () =>
      expect((await localEntries()).map((e) => e.drinkKey)).toEqual(['water']),
    );
  });

  it('«Water today»: an entry the server refused says «not saved» and deletes offline (OCT-573)', async () => {
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const refused = entry({ drinkKey: 'tea', illustration: 'drinks' });
    await seed(true, [refused]);
    const db = await openUserDb(USER.id);
    await db.add('outbox', {
      kind: 'createDrinkEntry',
      clientId: `drink:${refused.clientId}`,
      body: {
        clientId: refused.clientId,
        drinkKey: 'tea',
        ml: 250,
        date: TODAY,
        takenAt: refused.takenAt,
      },
      sent: true,
      error: 'date_in_future',
    });
    db.close();
    renderToday();
    fireEvent.click(
      await screen.findByRole('button', { name: /of 2,000\sml/ }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Water today' });
    expect(await within(sheet).findByText('not saved')).toBeTruthy();
    expect(
      within(sheet)
        .getByRole('button', { name: /^Delete: Tea,/ })
        .getAttribute('aria-disabled'),
    ).toBeNull();
  });

  it('with the module off shows no card and no drinks row, the kcal stay in the total', async () => {
    serve();
    await seed(false, [entry({ drinkKey: 'juice', kcal: 113 })]);
    renderToday();
    await screen.findByText('Nothing logged yet');
    expect(screen.queryByRole('region', { name: 'Water' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Drinks/ })).toBeNull();
    expect(screen.getByText('113')).toBeTruthy();
  });
});

describe('amountMl', () => {
  it('takes 10–2000 ml, fl oz by the shown bounds, always whole ml', () => {
    expect(amountMl('', 'metric')).toBeUndefined();
    expect(amountMl('9', 'metric')).toBeNull();
    expect(amountMl('10', 'metric')).toBe(10);
    expect(amountMl('2000', 'metric')).toBe(2000);
    expect(amountMl('2001', 'metric')).toBeNull();
    expect(amountMl('abc', 'metric')).toBeNull();
    expect(amountMl('10', 'us')).toBe(296);
    expect(amountMl('8,5', 'us')).toBe(251);
    expect(amountMl('0.3', 'us')).toBe(10);
    expect(amountMl('67.6', 'us')).toBe(1999);
    expect(amountMl('0.2', 'us')).toBeNull();
    expect(amountMl('68', 'us')).toBeNull();
  });

  it('takes the water goal bounds, clamped in ml', () => {
    expect(amountMl('499', 'metric', WATER_GOAL_ML)).toBeNull();
    expect(amountMl('6000', 'metric', WATER_GOAL_ML)).toBe(6000);
    // 16.9 fl oz is 499.8 ml: clamped, or the server answers 400.
    expect(amountMl('16.9', 'us', WATER_GOAL_ML)).toBe(500);
    expect(amountMl('202.9', 'us', WATER_GOAL_ML)).toBe(6000);
    expect(amountMl('16.8', 'us', WATER_GOAL_ML)).toBeNull();
  });
});

describe('WaterCard', () => {
  const props = {
    today: TODAY,
    goalMl: 2000,
    units: 'metric' as const,
    drinks: [
      {
        key: 'water',
        name: 'Water',
        illustration: 'drinks-water' as const,
        countsWater: true,
        per100: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
      },
    ],
    hint: false,
    onLog: () => {},
    onOther: () => {},
    onHide: () => {},
    onEdit: () => {},
    onAdd: () => {},
    onOpenDay: () => {},
    onFavorite: () => {},
    favoritesFull: false,
  };
  const level = () =>
    screen.getByTestId('water-level').getAttribute('style') ?? '';

  it('fills the glass by the share of the goal, full past it', async () => {
    const view = render(
      <I18nProvider>
        <WaterCard {...props} ml={750} />
      </I18nProvider>,
    );
    expect(
      await screen.findByText('of 2,000 ml · 38% of the goal'),
    ).toBeTruthy();
    expect(level()).toContain(`translateY(${levelY(38)}px)`);
    expect(screen.queryByText('Goal reached')).toBeNull();

    view.rerender(
      <I18nProvider>
        <WaterCard {...props} ml={2600} />
      </I18nProvider>,
    );
    expect(screen.getByText('of 2,000 ml · 130% of the goal')).toBeTruthy();
    expect(level()).toContain(`translateY(${levelY(100)}px)`);
    expect(screen.getByText('Goal reached')).toBeTruthy();
    expect(localStorage.getItem(SPARKS_KEY)).toBe(TODAY);
  });

  it('the tip: the shot of its last meal, «Dismiss tip»; a favourite has a star', async () => {
    render(
      <I18nProvider>
        <WaterCard
          {...props}
          ml={0}
          drinks={[{ ...props.drinks[0]!, favorite: true }]}
          tip={{
            name: 'Coconut latte',
            photoId: 'shot.jpg',
            onSave: () => {},
            onClose: () => {},
          }}
        />
      </I18nProvider>,
    );
    const tip = (await screen.findByText('Save to my drinks?')).closest(
      '.banner',
    )!;
    expect(tip.querySelector('img')!.getAttribute('src')).toBe(
      '/api/photos/shot.jpg',
    );
    expect(
      within(tip as HTMLElement).getByRole('button', { name: 'Dismiss tip' }),
    ).toBeTruthy();
    expect(
      document.querySelector('.drink-tile .drink-tile__star'),
    ).toBeTruthy();
  });

  it('keeps ru digit groups in the large number (OCT-569)', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    const view = render(
      <I18nProvider>
        <WaterCard {...props} ml={1500} />
      </I18nProvider>,
    );
    const big = async () => {
      const el = await screen.findByText((_, e) =>
        Boolean(e?.classList.contains('water-card__big')),
      );
      return [
        el.firstChild?.textContent,
        el.querySelector('.water-card__unit')?.textContent,
      ];
    };
    await screen.findByText('мл');
    expect(await big()).toEqual(['1\u00a0500', 'мл']);
    view.rerender(
      <I18nProvider>
        <WaterCard {...props} ml={2000} />
      </I18nProvider>,
    );
    expect(await big()).toEqual(['2\u00a0000', 'мл']);
    view.rerender(
      <I18nProvider>
        <WaterCard {...props} ml={500} />
      </I18nProvider>,
    );
    expect(await big()).toEqual(['500', 'мл']);
  });

  it('scrolls the drinks row sideways with the wheel, fading while more is left (OCT-564)', async () => {
    render(
      <I18nProvider>
        <WaterCard {...props} ml={750} />
      </I18nProvider>,
    );
    const row = await screen.findByRole('list');
    // jsdom has no layout: a 300 px row of 500 px of tiles.
    Object.defineProperties(row, {
      clientWidth: { value: 300 },
      scrollWidth: { value: 500 },
      scrollLeft: { value: 0, writable: true },
    });
    const wheel = (init: WheelEventInit) => {
      const e = new WheelEvent('wheel', { cancelable: true, ...init });
      row.dispatchEvent(e);
      return e.defaultPrevented;
    };
    act(() => void row.dispatchEvent(new Event('scroll')));
    expect(row.classList.contains('water-card__drinks--more')).toBe(true);

    expect(wheel({ deltaY: -40 })).toBe(false); // at the start: the page scrolls
    expect(wheel({ deltaY: 40, ctrlKey: true })).toBe(false); // pinch zoom
    expect(wheel({ deltaX: 40, deltaY: 10 })).toBe(false); // trackpad swipe
    act(() => void expect(wheel({ deltaY: 40 })).toBe(true));
    expect(row.scrollLeft).toBe(40);

    act(() => {
      row.scrollLeft = 199.5;
      row.dispatchEvent(new Event('scroll'));
    });
    expect(row.classList.contains('water-card__drinks--more')).toBe(false);
    expect(wheel({ deltaY: 40 })).toBe(false); // at the end: the page scrolls
    expect(row.scrollLeft).toBe(199.5);
  });

  it('shows fl oz with US units', async () => {
    render(
      <I18nProvider>
        <WaterCard {...props} ml={750} units="us" />
      </I18nProvider>,
    );
    expect(await screen.findByText('25.4')).toBeTruthy();
    expect(screen.getByText('of 67.6 fl oz · 38% of the goal')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Water, add 8\.5\sfl oz$/ }),
    ).toBeTruthy();
  });
});

describe('The shot of a drink entry (ADR-0091 §5)', () => {
  const SHOT = { id: 'shot', full: true };
  const own = { ...drink(3, 'Oat latte'), photoId: 'own' };
  const latte = (n: number, over: Partial<StoredDrinkEntry> = {}) =>
    entry({
      clientId: `00000000-0000-4000-8000-0000000000e${n}`,
      drinkKey: 'custom:3',
      name: `Latte ${n}`,
      illustration: 'coffee',
      kcal: 90,
      ...over,
    });
  const change = async (
    write: (db: Awaited<ReturnType<typeof openUserDb>>) => Promise<unknown>,
  ) => {
    const db = await openUserDb(USER.id);
    await write(db);
    db.close();
    await act(async () => emitChange());
  };
  const water = () => screen.findByRole('button', { name: /of 2,000\sml/ });
  const openDay = async () => {
    fireEvent.click(await water());
    return screen.findByRole('dialog', { name: 'Water today' });
  };
  const openEntry = async (n: number) => {
    const day = await openDay();
    fireEvent.click(
      await within(day).findByRole('button', {
        name: new RegExp(`^Edit: Latte ${n},`),
      }),
    );
    return screen.findByRole('dialog', { name: 'Drink' });
  };
  const thumb = (row: Element) =>
    row.querySelector('img.drink-thumb')?.getAttribute('src');

  it('in both lists: the shot, then the own drink’s photo; the illustration when it did not load', async () => {
    serve();
    await seed(true, [latte(1, { photo: SHOT }), latte(2)], [own]);
    renderToday();
    const day = await openDay();
    const row = (list: Element, n: number) =>
      [...list.querySelectorAll('li')].find((li) =>
        li.textContent!.includes(`Latte ${n}`),
      )!;
    await waitFor(() => {
      expect(thumb(row(day, 1))).toBe('/api/photos/shot');
      expect(thumb(row(day, 2))).toBe('/api/photos/own');
    });
    fireEvent.click(within(day).getByRole('button', { name: 'Close' }));

    const group = screen.getByRole('button', { name: /^Drinks/ });
    fireEvent.click(group);
    expect(thumb(group)).toBe('/api/photos/shot');
    const list = document.querySelector('.drinks-row__entries')!;
    expect(thumb(row(list, 1))).toBe('/api/photos/shot');
    // No shot of its own: its column stays empty.
    expect(row(list, 2).querySelector('.drinks-row__shot')).toBeNull();
    fireEvent.error(row(list, 1).querySelector('img')!);
    expect(thumb(row(list, 1))).toBeUndefined();
    expect(
      row(list, 1).querySelector('.drinks-row__shot')!.childElementCount,
    ).toBe(1);
  });

  it('the module off and on again: the shot is back (E-1.5)', async () => {
    serve();
    await seed(true, [latte(1, { photo: SHOT })]);
    renderToday();
    await screen.findByRole('button', { name: /^Drinks/ });
    const turn = (waterEnabled: boolean) =>
      change(async (db) =>
        db.put(
          'kv',
          {
            ...((await db.get('kv', 'settings')) as AccountSettings),
            waterEnabled,
          },
          'settings',
        ),
      );
    await turn(false);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Drinks/ })).toBeNull(),
    );
    await turn(true);
    expect(thumb(await screen.findByRole('button', { name: /^Drinks/ }))).toBe(
      '/api/photos/shot',
    );
  });

  it('not sent yet: opens full screen, closes alone, and stays while the sheet is open', async () => {
    serve({ offline: true });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let n = 0;
    const create = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:${++n}`);
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const photoKey = 'drinkPhoto:1';
    const waiting = latte(1, { photoKey });
    await seed(true, [waiting]);
    const seeded = await openUserDb(USER.id);
    await seeded.put(
      'photos',
      { data: new ArrayBuffer(1), type: 'image/jpeg' },
      photoKey,
    );
    const { clientId, date, takenAt, ml } = waiting;
    await seeded.add('outbox', {
      kind: 'createDrinkEntry',
      clientId: `drink:${clientId}`,
      body: { clientId, date, takenAt, ml, drinkKey: 'custom:3' },
      photoKey,
      sent: true,
      error: 'date_in_future',
    });
    seeded.close();
    renderToday();
    const sheet = await openEntry(1);
    const amount = within(sheet).getByRole('textbox', { name: 'Amount' });
    await waitFor(() => expect(amount.matches(':disabled')).toBe(false));
    fireEvent.change(amount, { target: { value: '330' } });

    const photo = await within(sheet).findByRole('button', {
      name: 'Open photo full screen: Latte 1',
    });
    const src = photo.querySelector('img')!.getAttribute('src')!;
    expect(src).toMatch(/^blob:/);
    const viewer = () =>
      screen.queryByRole('dialog', { name: 'Drink photo: Latte 1' });
    for (const close of [
      () => fireEvent.keyDown(viewer()!, { key: 'Escape' }),
      () => act(() => void requestDialogClose()),
      () =>
        fireEvent.click(
          within(viewer()!).getByRole('button', { name: 'Close photo' }),
        ),
    ]) {
      photo.focus();
      fireEvent.click(photo);
      expect(viewer()!.textContent).toMatch(/^Latte 1, /);
      // The original itself, not «The full photo was deleted».
      expect(
        [...viewer()!.querySelectorAll('img')].map((i) =>
          i.getAttribute('src'),
        ),
      ).toEqual([src, src]);
      expect(within(viewer()!).queryByRole('note')).toBeNull();
      close();
      expect(viewer()).toBeNull();
      expect(document.activeElement).toBe(photo);
      expect((amount as HTMLInputElement).value).toBe('330');
    }

    // The upload ends with the sheet and the viewer open.
    fireEvent.click(photo);
    await change(async (db) => {
      await db.delete('photos', photoKey);
      await db.put('drinkEntries', latte(1, { photo: SHOT }));
    });
    const day = screen.getByRole('dialog', { name: 'Water today' });
    await waitFor(() => expect(thumb(day)).toBe('/api/photos/shot'));
    expect(photo.querySelector('img')!.getAttribute('src')).toBe(src);
    expect(viewer()!.querySelector('img')!.getAttribute('src')).toBe(src);
    expect(revoke).not.toHaveBeenCalledWith(src);
    fireEvent.keyDown(viewer()!, { key: 'Escape' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(revoke).toHaveBeenCalledWith(src);
    // Nothing made for a list or the sheet is left behind.
    fireEvent.click(within(day).getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(revoke.mock.calls.map(([url]) => url).sort()).toEqual(
        create.mock.results.map((r) => r.value as string).sort(),
      ),
    );
  });
});
