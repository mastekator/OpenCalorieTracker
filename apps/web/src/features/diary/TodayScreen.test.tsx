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
  actualExpenditure,
  type AccountSettings,
  type Meal,
  type MeResponse,
  type Profile,
  type ProfileRequest,
  type ProfileResponse,
} from '@oct/shared';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { SessionContext } from '../../app/SessionContext';
import { emitChange } from '../../data/changes';
import { setDeviceAi } from '../../data/deviceAi';
import { storeProfile } from '../../data/sync';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { renderLoaded } from '../../test-utils';
import { maintenancePlan } from '../profile/goalReached';
import { FRIDGE, RECIPES } from '../kitchen/fixtures';
import { KitchenView } from '../kitchen/KitchenScreen';
import { IDEAS } from '../ideas/fixtures';
import { TodayScreen } from './TodayScreen';
import { UndoDeleteProvider } from './undoDelete';
import { useToday } from './useToday';

const USER = { id: 7 } as MeResponse;

const meal = (clientId: string, localDate: string, hour: number): Meal => ({
  id: 1,
  clientId,
  eatenAt: `${localDate}T${String(hour).padStart(2, '0')}:00:00.000Z`,
  tzOffsetMin: 0,
  localDate,
  mealType: 'lunch',
  photo: null,
  recalcOffer: false,
  items: [{ name: `Dish ${clientId}` }] as Meal['items'],
  kcal: 500,
  proteinG: 20,
  fatG: 10,
  carbsG: 60,
});

const EMPTY_PROFILE = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
};
const profile = (kcal: number | null): ProfileResponse =>
  ({
    profile: EMPTY_PROFILE,
    manual: kcal && { kcal, proteinPct: 30, fatPct: 30, carbsPct: 40 },
    rev: 1,
  }) as ProfileResponse;

/** Sync brings `answer` as the profile; nothing else is asked for. */
function serve(answer: ProfileResponse) {
  const fetch = vi.fn(async (path: string) => {
    if (path.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
        profile: answer,
      });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function seed(...meals: Meal[]) {
  const db = await openUserDb(USER.id);
  for (const m of meals) await db.put('meals', m);
  db.close();
}

/** `browser`: wouter's own location on `window.history`, to check what lands in `history.state`. */
function renderToday(browser = false) {
  const location = memoryLocation({ path: '/', record: true });
  render(
    <I18nProvider>
      <Router {...(browser ? {} : { hook: location.hook })}>
        <SessionContext
          value={{
            user: USER,
            refresh: async () => {},
            signedIn: async () => {},
            logout: async () => {},
          }}
        >
          <DataProvider user={USER}>
            <ToastProvider>
              <UndoDeleteProvider>
                <TodayScreen />
              </UndoDeleteProvider>
            </ToastProvider>
          </DataProvider>
        </SessionContext>
      </Router>
    </I18nProvider>,
  );
  return location;
}

const mealNames = () =>
  screen
    .queryAllByText(/^Dish /)
    .map((el) => el.textContent?.replace('Dish ', ''));

beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  // Only Date: IndexedDB and React need real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 14, 12)); // Saturday
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
});

describe('TodayScreen', () => {
  it('«Just kcal»: tile → 600 → Save is 3 taps; saved offline through the queue without AI, Undo removes it (OCT-592 §1)', async () => {
    const fetch = serve(profile(null));
    // Offline: every send fails at the network.
    fetch.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/sync'))
        return Response.json({
          rev: 1,
          more: false,
          meals: [],
          deletedMealClientIds: [],
          profile: profile(null),
        });
      throw new TypeError('Failed to fetch');
    });
    await seed();
    renderToday();
    fireEvent.click(await screen.findByRole('button', { name: 'Just kcal' }));
    const kcal = await screen.findByRole('textbox', { name: 'Kcal' });
    fireEvent.change(kcal, { target: { value: '600,4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Saved · 600 kcal')).toBeTruthy();
    const db = await openUserDb(USER.id);
    const [saved] = await db.getAll('meals');
    expect(saved).toMatchObject({
      localDate: '2026-11-14',
      mealType: 'lunch',
      items: [{ source: 'quick', kcal: 600, proteinG: 0, name: '' }],
    });
    // The queued POST went out (and failed offline); nothing asked the AI.
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/meals', expect.anything()),
    );
    expect(
      fetch.mock.calls.filter(([path]) => String(path).includes('/ai')),
    ).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect(await db.getAll('meals')).toEqual([]));
    db.close();
  });

  it('AI off on this device: a line under the date links to Settings → AI; on: no line (OCT-178 4.5)', async () => {
    serve(profile(null));
    await seed();
    setDeviceAi(USER.id, false);
    try {
      const location = renderToday();
      expect(
        await screen.findByText('AI is off on this device', { exact: false }),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
      expect(location.history.at(-1)).toBe('/settings/ai');
      act(() => setDeviceAi(USER.id, true));
      // The CI runner can re-render a beat later than act() returns.
      await waitFor(() =>
        expect(
          screen.queryByText('AI is off on this device', { exact: false }),
        ).toBeNull(),
      );
    } finally {
      setDeviceAi(USER.id, true);
    }
  });

  it('without a norm shows «Eaten today» and the invite to set one (AC-1.10)', async () => {
    serve(profile(null));
    await seed(meal('a', '2026-11-14', 9));
    renderToday();
    expect(await screen.findByText('Eaten today')).toBeTruthy();
    expect(
      screen.getByText('Set a daily goal to see what’s left'),
    ).toBeTruthy();
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it('shows the empty state on a day without meals (AC-1.11)', async () => {
    serve(profile(2000));
    renderToday();
    expect(await screen.findByText('Nothing logged yet')).toBeTruthy();
    expect(screen.getByText('Left')).toBeTruthy();
    expect(screen.getByText('2,000')).toBeTruthy();
  });

  it('lists today’s meals newest first, with the week line (AC-1.7, AC-3.9)', async () => {
    serve(profile(2000));
    await seed(
      meal('breakfast', '2026-11-14', 7),
      meal('dinner', '2026-11-14', 18),
      meal('lunch', '2026-11-14', 12),
      meal('yesterday', '2026-11-13', 12),
    );
    renderToday();
    await screen.findByText('Dish dinner');
    expect(mealNames()).toEqual(['dinner', 'lunch', 'breakfast']);
    // 2000 × 7 − 4 × 500
    expect(screen.getByText('12,000 kcal left this week')).toBeTruthy();
  });

  it('counts drink kcal in the day and the week with the water module off (ADR-0028 §5)', async () => {
    serve(profile(2000));
    await seed(meal('lunch', '2026-11-14', 12));
    const db = await openUserDb(USER.id);
    await db.put('drinkEntries', {
      clientId: '00000000-0000-4000-8000-0000000000d1',
      date: '2026-11-14',
      takenAt: '2026-11-14T10:00:00.000Z',
      drinkKey: 'juice',
      illustration: 'drinks',
      ml: 200,
      countsWater: true,
      kcal: 100,
      proteinG: 1,
      fatG: 0,
      carbsG: 20,
      deleted: false,
    });
    db.close();
    renderToday();
    await screen.findByText('Dish lunch');
    // 2000 − 500 − 100
    expect(screen.getByText('1,400')).toBeTruthy();
    expect(screen.getByText('13,400 kcal left this week')).toBeTruthy();
  });

  it('moves to the new day when the app comes back after midnight (AC-1.12)', async () => {
    serve(profile(2000));
    await seed(meal('sat', '2026-11-14', 9), meal('sun', '2026-11-15', 9));
    renderToday();
    await screen.findByText('Dish sat');
    expect(screen.getByText('Saturday, November 14')).toBeTruthy();

    vi.setSystemTime(new Date(2026, 10, 15, 0, 5));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('Dish sun')).toBeTruthy();
    expect(screen.queryByText('Dish sat')).toBeNull();
    expect(screen.getByText('Sunday, November 15')).toBeTruthy();
  });

  it('updates without a reload when the local copy changes (AC-1.3)', async () => {
    serve(profile(2000));
    renderToday();
    await screen.findByText('Nothing logged yet');
    await seed(meal('new', '2026-11-14', 13));
    act(emitChange);
    expect(await screen.findByText('Dish new')).toBeTruthy();
    expect(screen.queryByText('Nothing logged yet')).toBeNull();
  });

  it('shows a saved profile’s norm without a request (OCT-92)', async () => {
    const fetch = serve(profile(2000));
    renderToday();
    expect(await screen.findByText('2,000')).toBeTruthy();
    const calls = fetch.mock.calls.length;
    const db = await openUserDb(USER.id);
    await act(() => storeProfile(db, { ...profile(1800), rev: 2 }));
    db.close();
    expect(await screen.findByText('1,800')).toBeTruthy();
    // Only the pull after a profile save (OCT-225), no profile request.
    // The start-up product download may land in either window, so it is left out.
    expect(
      fetch.mock.calls
        .slice(calls)
        .map(([url]) => String(url).split('?')[0])
        .filter((url) => url !== '/api/products/mine'),
    ).toEqual(['/api/sync']);
  });

  it('«Burned» shows only with today’s total and leaves «Left» as it was (ADR-0048 §7, AC-7.8)', async () => {
    serve(profile(2000));
    await seed(meal('lunch', '2026-11-14', 12));
    renderToday();
    await screen.findByText('Dish lunch');
    const left = () =>
      document.querySelector('.remaining__number')?.textContent;
    expect(left()).toBe('1,500');
    expect(screen.queryByRole('button', { name: /^Burned/ })).toBeNull();

    const db = await openUserDb(USER.id);
    await db.put('energyDays', {
      date: '2026-11-13',
      activeKcal: 600,
      updatedAt: '2026-11-13T12:00:00.000Z',
    });
    await act(async () => emitChange());
    // Yesterday's total is not today's: still no line, never «0» (E-9.9).
    expect(screen.queryByRole('button', { name: /^Burned/ })).toBeNull();

    await db.put('energyDays', {
      date: '2026-11-14',
      activeKcal: 420,
      updatedAt: '2026-11-14T03:20:00.000Z',
    });
    db.close();
    await act(async () => emitChange());
    const row = await screen.findByRole('button', {
      name: /^Burned 420 kcal, from Health, updated at .+\. Details$/,
    });
    expect(left()).toBe('1,500');
    fireEvent.click(row);
    expect(
      await screen.findByText(/already counts the activity level/),
    ).toBeTruthy();
  });

  it('ends with the weight card; «Log weight» opens the weigh-in sheet (OCT-189 §1)', async () => {
    serve(profile(2000));
    renderToday();
    expect(await screen.findByText('Log your weight')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }));
    expect(await screen.findByRole('slider')).toBeTruthy();
  });

  it('«Goal reached» on the weight card: the maintenance plan of the check-in and the profile form, «Undo» reverts (ADR-0057 §5)', async () => {
    const today = '2026-11-14';
    const reached: Profile = {
      sex: 'male',
      birthDate: '1996-01-01',
      heightCm: 180,
      weightKg: 79.5,
      activity: 'moderate',
      goal: 'lose',
      targetWeightKg: 80,
      deadline: null,
    };
    // The trend up to yesterday at the weight: reached (ADR-0057 §5).
    const weighings = ['2026-11-11', '2026-11-12', '2026-11-13', today].map(
      (date) => ({ date, weightKg: 79.5 }),
    );
    const saved: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        if (path.startsWith('/api/sync'))
          return Response.json({
            rev: 1,
            more: false,
            meals: [],
            deletedMealClientIds: [],
            weighings: saved.length ? [] : weighings,
            profile: { profile: reached, manual: null, rev: 1 },
            // «Not now» lives in the synced settings.
            settings: { units: 'metric', locale: 'en', goalKeptAtKg: null },
          });
        if (path === '/api/profile' && init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as ProfileRequest;
          saved.push(body);
          return Response.json({ ...body, rev: saved.length + 1 });
        }
        return new Response(null, { status: 404 });
      }),
    );
    renderToday();
    // No expenditure yet: the manual target dropped, the maintenance formula (E-10).
    const plan = maintenancePlan(
      reached,
      actualExpenditure([], weighings, today),
      today,
    )!;
    expect(plan.suggestion).toBeNull();
    await screen.findByText(
      `Switch to “Maintain weight”? Your target will be ${plan.kcal.toLocaleString('en')} kcal.`,
    );
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Switch' })),
    );
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual({ profile: plan.profile, manual: null });
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await act(async () => fireEvent.click(undo));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]).toEqual({ profile: reached, manual: null });
  });
});

describe('TodayScreen: «What to eat?» (ADR-0054 §3)', () => {
  const READY = {
    recognition: 'ready',
    interview: 'ready',
    providerName: 'Test',
    baseUrlHost: null,
    refineLimit: null,
  };
  const ask = () =>
    screen.queryByRole('button', {
      name: 'What to eat? Meal ideas for what’s left',
    });
  async function seedAi(status: object | null, ...meals: Meal[]) {
    await seed(...meals);
    const db = await openUserDb(USER.id);
    if (status) await db.put('kv', status as never, 'aiStatus');
    db.close();
  }
  const yesterday: Meal = {
    ...meal('y', '2026-11-13', 12),
    items: [
      {
        name: 'Buckwheat with chicken',
        grams: 250,
        kcal: 380,
        proteinG: 30,
        fatG: 9,
        carbsG: 44,
        source: 'manual',
      },
    ] as Meal['items'],
  };

  it('AI set up: the sheet offers a dish eaten before, «Log» opens a draft with it', async () => {
    serve(profile(2000));
    await seedAi(READY, yesterday);
    const location = renderToday();
    await waitFor(() => expect(ask()).not.toBeNull());
    fireEvent.click(ask()!);
    expect(await screen.findByText('From your dishes')).toBeTruthy();
    expect(screen.getByText('You had it')).toBeTruthy();
    expect(screen.getByText(/^Left 2,000/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Log: Buckwheat with chicken' }),
    );
    expect(location.history.at(-1)).toBe('/meal/new/edit');
  });

  it('a dish with parts is offered once and logged with its parts (OCT-1425)', async () => {
    serve(profile(2000));
    const part = (name: string) => ({
      ...yesterday.items[0]!,
      name,
      partOf: {
        id: 'old',
        name: 'Siomay',
        illustration: 'plate' as const,
        illustrationManual: false,
      },
    });
    await seedAi(READY, { ...yesterday, items: [part('Tofu'), part('Egg')] });
    try {
      renderToday(true);
      await waitFor(() => expect(ask()).not.toBeNull());
      fireEvent.click(ask()!);
      const log = await screen.findByRole('button', { name: 'Log: Siomay' });
      expect(screen.queryByText('Tofu')).toBeNull();
      fireEvent.click(log);
      expect(
        (
          history.state as { draft: { original: { name: string } }[] }
        ).draft.map((d) => d.original.name),
      ).toEqual(['Tofu', 'Egg']);
    } finally {
      history.replaceState(null, '', '/');
    }
  });

  it('another meal in the sheet changes «From your dishes» at once, without a request (ADR-0080 §5)', async () => {
    const fetch = serve(profile(2000));
    const eaten = (
      id: string,
      mealType: Meal['mealType'],
      names: string[],
    ) => ({
      ...yesterday,
      ...meal(id, '2026-11-13', 12),
      mealType,
      items: names.map((name) => ({ ...yesterday.items[0]!, name })),
    });
    await seedAi(
      READY,
      eaten('b', 'breakfast', ['Oats', 'Eggs', 'Toast']),
      eaten('d', 'dinner', ['Steak', 'Pasta', 'Pilaf']),
    );
    renderToday();
    await waitFor(() => expect(ask()).not.toBeNull());
    fireEvent.click(ask()!);
    await screen.findByText('From your dishes');
    const asked = () =>
      fetch.mock.calls.filter((c) => c[0] === '/api/ai/meal-ideas').length;
    await waitFor(() => expect(asked()).toBe(1));
    const pick = (value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name: 'Meal' }), {
        target: { value },
      });
    pick('breakfast');
    expect(screen.getByText('Oats')).toBeTruthy();
    expect(screen.queryByText('Steak')).toBeNull();
    pick('dinner');
    expect(screen.getByText('Steak')).toBeTruthy();
    expect(screen.queryByText('Oats')).toBeNull();
    expect(asked()).toBe(1);
  });

  it('no history: the sheet without «From your dishes»', async () => {
    serve(profile(2000));
    await seedAi(READY);
    renderToday();
    await waitFor(() => expect(ask()).not.toBeNull());
    fireEvent.click(ask()!);
    expect(await screen.findByRole('textbox', { name: 'Wish' })).toBeTruthy();
    expect(screen.queryByText('From your dishes')).toBeNull();
  });

  it('«fridge_empty»: «Add foods» instead of «Try again» opens Kitchen › Fridge in place of «?ideas» (OCT-873)', async () => {
    const fetch = serve(profile(2000));
    const answer = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (path: string) =>
      path === '/api/ai/meal-ideas'
        ? Response.json({ error: { code: 'fridge_empty' } }, { status: 422 })
        : answer(path),
    );
    await seedAi(READY);
    history.replaceState(null, '', '/?ideas');
    renderToday(true);
    const add = await screen.findByRole('button', { name: 'Add foods' });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    const entries = history.length;
    fireEvent.click(add);
    expect(location.pathname + location.search).toBe('/kitchen');
    expect(history.length).toBe(entries);
    cleanup();
    await renderLoaded(
      <I18nProvider>
        <KitchenView
          recipes={RECIPES}
          fridge={{
            items: FRIDGE,
            online: true,
            search: async () => [],
            units: 'metric',
            onSave: vi.fn(),
            onAddMany: vi.fn(),
            onDelete: vi.fn(),
          }}
        />
      </I18nProvider>,
    );
    expect(screen.getByText('At home · 9')).toBeTruthy();
    history.replaceState(null, '', '/');
  });

  it('«Update ideas» asks again with the edited wish (OCT-1207)', async () => {
    const fetch = serve(profile(2000));
    const answer = fetch.getMockImplementation()!;
    let reply: (r: Response) => void = () => {};
    fetch.mockImplementation(async (path: string) =>
      path === '/api/ai/meal-ideas'
        ? new Promise<Response>((r) => (reply = r))
        : answer(path),
    );
    await seedAi(READY);
    history.replaceState(null, '', '/?ideas');
    renderToday(true);
    await waitFor(() => expect(asked()).toHaveLength(1));
    reply(Response.json({ ideas: IDEAS }));
    expect(await screen.findByText(IDEAS[0]!.name)).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Wish' }), {
      target: { value: 'Mie ayam bakso' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update ideas' }));
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(JSON.parse(asked()[1]![1].body as string)).toMatchObject({
      wish: 'Mie ayam bakso',
    });
    expect(await screen.findByText('Coming up with 3 ideas…')).toBeTruthy();
    reply(Response.json({ ideas: IDEAS }));
    history.replaceState(null, '', '/');

    function asked() {
      return fetch.mock.calls.filter(
        (c) => c[0] === '/api/ai/meal-ideas',
      ) as unknown as [string, RequestInit][];
    }
  });

  it('AI not set up: no button', async () => {
    serve(profile(2000));
    await seedAi({ ...READY, recognition: 'not_configured' });
    renderToday();
    expect(await screen.findByText('Left')).toBeTruthy();
    expect(ask()).toBeNull();
  });
});

describe('TodayScreen micronutrients (OCT-818)', () => {
  const withFiber = (clientId: string, fiberG: number): Meal => {
    const m = meal(clientId, '2026-11-14', 9);
    return {
      ...m,
      items: [
        {
          name: `Dish ${clientId}`,
          kcal: 500,
          grams: 250,
          unit: 'g',
          micros: { fiberG },
        },
      ] as Meal['items'],
    };
  };
  async function seedModule(microsEnabled: boolean) {
    const db = await openUserDb(USER.id);
    await db.put(
      'kv',
      { units: 'metric', locale: 'en', microsEnabled } as AccountSettings,
      'settings',
    );
    db.close();
  }

  it('module off: no line on Today', async () => {
    serve(profile(2000));
    await seedModule(false);
    await seed(withFiber('a', 10));
    renderToday();
    expect(await screen.findByText('Dish a')).toBeTruthy();
    expect(screen.queryByText('Fiber and micronutrients')).toBeNull();
    expect(document.querySelector('.micros-line')).toBeNull();
  });

  it('counts the local meals: the line, the sheet, top sources and the meal', async () => {
    // The sync page brings no meals: the total comes from the device's copy (ADR-0053 §5).
    serve(profile(2000));
    await seedModule(true);
    await seed(withFiber('a', 10));
    const location = renderToday();
    const line = await screen.findByRole('button', {
      name: /^Fiber and micronutrients/,
    });
    expect(line.textContent).toContain('Fiber 10 of 25\u00a0g\u00a0· 40%');
    fireEvent.click(line);
    const sheet = await screen.findByRole('dialog', {
      name: 'Micronutrients today',
    });
    expect(sheet.textContent).toContain('Too little data');
    fireEvent.click(
      within(sheet).getByRole('button', { name: /^Fiber(?! and)/ }),
    );
    expect(await screen.findByText('Top sources')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Dish a/ }));
    await waitFor(() => expect(location.history.at(-1)).toBe('/meal/a'));
  });
});

describe('useToday', () => {
  function Today() {
    return <p>{useToday()}</p>;
  }

  it('moves on at local midnight by itself', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 14, 23, 59, 30));
    render(<Today />);
    expect(screen.getByText('2026-11-14')).toBeTruthy();
    act(() => vi.advanceTimersByTime(29_000));
    expect(screen.getByText('2026-11-14')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText('2026-11-15')).toBeTruthy();
    // and the next night too
    act(() => vi.advanceTimersByTime(24 * 3_600_000));
    expect(screen.getByText('2026-11-16')).toBeTruthy();
  });
});
