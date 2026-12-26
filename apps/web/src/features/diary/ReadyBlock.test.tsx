import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { MeResponse } from '@oct/shared';
import {
  DataProvider,
  saveReadyDish,
  useDb,
  useReadyDishes,
  useRecipes,
} from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { deleteMeal } from '../../data/outbox';
import { clearLocal } from '../../data/user';
import { I18nProvider } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { OTHER_PILAF as OTHER, PILAF, PILAF_READY } from '../kitchen/fixtures';
import { logPortion } from '../kitchen/portion';
import { ReadyBlock } from './ReadyBlock';

let db: Db | undefined;
const patches: unknown[] = [];
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method !== 'PATCH' || !url.endsWith('/api/ready-dishes/7'))
    throw new TypeError('offline');
  const body = JSON.parse(String(init.body)) as {
    leftG?: number;
    discarded?: boolean;
  };
  patches.push(body);
  const dish = (await db!.get('readyDishes', 7))!;
  return Response.json({
    ...dish,
    ...(body.leftG !== undefined && { poolG: body.leftG }),
    ...(body.discarded !== undefined && {
      discardedAt: body.discarded ? '2026-11-18T09:00:00.000Z' : null,
    }),
  });
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  patches.length = 0;
  fetchMock.mockClear();
  await clearLocal(7);
});

/** The block as Today wires it: the local copy and the outbox. */
function Today({ online = true }: { online?: boolean }) {
  const local = useDb();
  const ready = useReadyDishes();
  const recipes = useRecipes();
  if (!ready) return null;
  return (
    <ReadyBlock
      ready={ready}
      title="Cooked at home"
      recipes={recipes}
      today="2026-11-18"
      online={online}
      onSave={(id, patch) => saveReadyDish(local, patch, id)}
      onLog={(item, when, photoId) => logPortion(local, item, when, photoId)}
      onUndoLog={(clientId) => deleteMeal(local, clientId)}
    />
  );
}

async function show(
  poolG?: number,
  { online = true, cookedAt = PILAF_READY.cookedAt } = {},
) {
  db = await openUserDb(7);
  await db.put('recipes', PILAF);
  if (poolG) await db.put('readyDishes', { ...PILAF_READY, poolG, cookedAt });
  // Only the ready-dish PATCH answers: meals stay in the outbox, «Left» counts them anyway.
  vi.stubGlobal('fetch', fetchMock);
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
          <Today online={online} />
          <p>loaded</p>
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByText('loaded');
}

// The text has no-break spaces; \s matches them.
const row = (left: RegExp) =>
  screen.findByRole('button', {
    name: new RegExp(
      `^Homemade pilaf, ${left.source} left, .+\\. Log a serving$`,
    ),
  });

describe('«Cooked at home» on Today (ADR-0047 §5)', () => {
  it('no leftovers, no block', async () => {
    await show();
    await waitFor(() =>
      expect(screen.queryByText('Cooked at home')).toBeNull(),
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a tap opens the sheet; logging offline subtracts at once, Undo gives it back', async () => {
    await show(2100);
    expect(await screen.findByText('Cooked at home')).toBeTruthy();
    expect(screen.getByText(/≈\s6 servings · 2,100\sg · /)).toBeTruthy();
    fireEvent.click(await row(/≈\s6 servings\u00a0· 2,100\sg/));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await row(/≈\s5 servings\u00a0· 1,750\sg/);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await row(/≈\s6 servings\u00a0· 2,100\sg/);
  });

  it('more than is left: left is 0 and the row goes away', async () => {
    await show(50);
    fireEvent.click(await row(/<\s½ serving\u00a0· 50\sg/));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await waitFor(() =>
      expect(screen.queryByText('Cooked at home')).toBeNull(),
    );
    const meals = await db!.getAll('meals');
    expect(meals[0]!.items[0]).toMatchObject({ grams: 350, readyDishId: 7 });
  });

  it('«Throw out» hides the row at once; «Undo» brings it back (AC-7)', async () => {
    await show(2100);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    fireEvent.click(await screen.findByText('Throw out leftovers'));
    await waitFor(() =>
      expect(screen.queryByText('Cooked at home')).toBeNull(),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await row(/≈\s6 servings\u00a0· 2,100\sg/);
    expect(patches).toEqual([{ discarded: true }, { discarded: false }]);
  });

  it('«Change leftovers» saves grams, logs nothing; 0 removes the row', async () => {
    await show(2100);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    fireEvent.click(await screen.findByText('Change leftovers'));
    const field = await screen.findByRole('textbox', { name: 'Left' });
    fireEvent.change(field, { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await row(/≈\s2 servings\u00a0· 700\sg/);
    expect(await db!.getAll('meals')).toEqual([]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    fireEvent.click(await screen.findByText('Change leftovers'));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Left' }), {
      target: { value: '0' },
    });
    expect(
      screen.getByText(/^Nothing left\s— the row goes away$/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.queryByText('Cooked at home')).toBeNull(),
    );
    expect(patches).toEqual([
      { leftG: 700, basePoolG: 2100 },
      { leftG: 0, basePoolG: 700 },
    ]);
    expect(await db!.getAll('meals')).toEqual([]);
  });

  it('«Change leftovers» over a pool changed meanwhile: the new value or the typed one, saved over the new pool', async () => {
    await show(2100);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    fireEvent.click(await screen.findByText('Change leftovers'));
    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: 'Left',
    });
    fireEvent.change(field, { target: { value: '700' } });
    fetchMock.mockImplementationOnce(async () =>
      Response.json(
        {
          error: {
            code: 'fridge_conflict',
            details: { ...PILAF_READY, poolG: 1400 },
          },
        },
        { status: 409 },
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const now = await screen.findByRole('radio', {
      name: /^In the fridge now\s1,400\sg$/,
    });
    expect(now.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Back to editing' }));
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: 'Left' }).value,
    ).toBe('700');
    fetchMock.mockImplementationOnce(async () =>
      Response.json(
        {
          error: {
            code: 'fridge_conflict',
            details: { ...PILAF_READY, poolG: 1400 },
          },
        },
        { status: 409 },
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(
      await screen.findByRole('radio', { name: /^Your value\s700\sg$/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await row(/≈\s2 servings\u00a0· 700\sg/);
    expect(patches).toEqual([{ leftG: 700, basePoolG: 1400 }]);
  });

  it('offline: «Change» and «Throw out» are disabled with the reason', async () => {
    await show(2100, { online: false });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    const throwOut = (await screen.findByText('Throw out leftovers')).closest(
      'button',
    )!;
    expect(throwOut.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getAllByText('Needs a connection')).toHaveLength(2);
    fireEvent.click(throwOut);
    fireEvent.click(screen.getByText('Change leftovers'));
    expect(screen.queryByText('How much is left')).toBeNull();
    expect(patches).toEqual([]);
    await row(/≈\s6 servings\u00a0· 2,100\sg/);
  });

  it('older than 3 days: «Standing for n days — check it»; with a recipe, «Open recipe»', async () => {
    await show(2100, { cookedAt: '2026-11-10T08:00:00.000Z' });
    expect(
      await screen.findByText(/^Standing for \d+ days\s— check it$/),
    ).toBeTruthy();
    // VoiceOver hears the date and the note too.
    expect(
      screen.getByRole('button', {
        name: /^Homemade pilaf, .+ left, .+\. Standing for \d+ days\s— check it\. Log a serving$/,
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions: Homemade pilaf' }),
    );
    expect(await screen.findByText('Open recipe')).toBeTruthy();
  });

  it.each([
    ['open to the user', [OTHER], `/kitchen/people/1/${OTHER.id}`],
    ['not open', [], null],
  ])(
    '«Open recipe» of another person’s recipe that is %s (AC-C.31)',
    async (_, others, path) => {
      render(
        <I18nProvider>
          <ToastProvider>
            <ReadyBlock
              ready={[
                { dish: { ...PILAF_READY, recipeId: OTHER.id }, leftG: 500 },
              ]}
              title="Cooked"
              recipes={[PILAF]}
              others={others}
              today="2026-11-18"
              online
              onSave={async () => {}}
            />
          </ToastProvider>
        </I18nProvider>,
      );
      fireEvent.click(
        await screen.findByRole('button', { name: 'Actions: Homemade pilaf' }),
      );
      await screen.findByText('Change leftovers');
      const open = screen.queryByText('Open recipe');
      if (!path) return expect(open).toBeNull();
      fireEvent.click(open!);
      expect(location.pathname).toBe(path);
      history.replaceState(null, '', '/');
    },
  );
});
