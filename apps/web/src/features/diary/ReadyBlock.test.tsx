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
  useDb,
  useReadyDishes,
  useRecipes,
} from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { deleteMeal } from '../../data/outbox';
import { clearLocal } from '../../data/user';
import { I18nProvider } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { PILAF, PILAF_READY } from '../kitchen/fixtures';
import { logPortion } from '../kitchen/portion';
import { ReadyBlock } from './ReadyBlock';

let db: Db | undefined;
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db?.close();
  db = undefined;
  await clearLocal(7);
});

/** The block as Today wires it: the local copy and the outbox. */
function Today() {
  const local = useDb();
  const ready = useReadyDishes();
  const recipes = useRecipes();
  if (!ready) return null;
  return (
    <ReadyBlock
      ready={ready}
      recipes={recipes}
      today="2026-11-18"
      onLog={(item, when, photoId) => logPortion(local, item, when, photoId)}
      onUndoLog={(clientId) => deleteMeal(local, clientId)}
    />
  );
}

async function show(initialG?: number) {
  db = await openUserDb(7);
  await db.put('recipes', PILAF);
  if (initialG) await db.put('readyDishes', { ...PILAF_READY, initialG });
  // Offline: the meal stays in the outbox, «Left» counts it anyway.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={{ id: 7, email: 'a@example.com' } as MeResponse}>
          <Today />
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
    name: new RegExp(`^Homemade pilaf, ${left.source} left\\. Log a serving$`),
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
    fireEvent.click(await row(/≈\s6 servings · 2,100\sg/));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await row(/≈\s5 servings · 1,750\sg/);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await row(/≈\s6 servings · 2,100\sg/);
  });

  it('more than is left: left is 0 and the row goes away', async () => {
    await show(50);
    fireEvent.click(await row(/<\s½ serving · 50\sg/));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await waitFor(() =>
      expect(screen.queryByText('Cooked at home')).toBeNull(),
    );
    const meals = await db!.getAll('meals');
    expect(meals[0]!.items[0]).toMatchObject({ grams: 350, readyDishId: 7 });
  });
});
