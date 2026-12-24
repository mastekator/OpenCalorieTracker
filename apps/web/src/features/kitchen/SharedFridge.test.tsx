import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { FridgeItem, MeResponse, Person } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { storePerson } from '../../data/people';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FRIDGE } from './fixtures';
import { KitchenScreen } from './KitchenScreen';

const USER = 43;
const person = (id: number, name: string, theirs = true): Person => ({
  id,
  name,
  shares: { dishes: true },
  sharesWithMe: { dishes: true, fridge: theirs },
  lastSharedAt: null,
});
const ANNA = person(1, 'Anna');
const BOB = person(2, 'Bob');
const item = (
  id: number,
  name: string,
  addedBy: FridgeItem['addedBy'] = 'me',
): FridgeItem => ({ ...FRIDGE[0]!, id, name, fridgeRev: 1, addedBy });
const MILK = item(11, 'Milk', 1);
const RICE = item(12, 'Rice', null);

let db: Db;
let people: Person[];
let calls: string[];
/** Answers first; nothing: the defaults below. */
let answer: (url: string, method: string) => Response | undefined;

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
  calls = [];
  people = [ANNA];
  answer = () => undefined;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.includes('fridge')) calls.push(`${method} ${url}`);
    const own = answer(url, method);
    if (own) return own;
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [],
        deletedMealClientIds: [],
        people,
      });
    if (url.includes('/shared?'))
      return Response.json({
        fridge: {
          cursor: 5,
          items: url.endsWith('=0') ? [MILK, RICE] : [],
          ready: [],
        },
      });
    return Response.json({ error: { code: 'internal' } }, { status: 500 });
  });
  db = await openUserDb(USER);
  await db.put('kv', 1, 'fullSyncAt');
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  db.close();
  await clearLocal(USER);
  history.replaceState(null, '', '/');
});

const show = async () => {
  render(
    <I18nProvider>
      <ToastProvider>
        <DataProvider user={{ id: USER, email: 'a@example.com' } as MeResponse}>
          <KitchenScreen />
        </DataProvider>
      </ToastProvider>
    </I18nProvider>,
  );
  await act(() => loadDict('en'));
};
const chosen = async (name: string) =>
  waitFor(() =>
    expect(
      screen.getByRole('radio', { name }).getAttribute('aria-checked'),
    ).toBe('true'),
  );
const row = (name: RegExp) => screen.findByRole('button', { name });

it('the own one is empty and there is one other: it opens, with who added what; «Mine» is remembered', async () => {
  await show();
  await chosen('Anna');
  expect(await row(/^Milk, .*Added by: Anna$/)).toBeTruthy();
  expect(await row(/^Rice, .*per 100 g$/)).toBeTruthy();
  expect(screen.queryByText('Cooking, last 7 days')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
  await chosen('Mine');
  expect(await screen.findByText('Your fridge is empty')).toBeTruthy();
  cleanup();
  await show();
  await chosen('Mine');
});

it.each<[string, Person[], boolean]>([
  ['something in the own one', [ANNA], true],
  ['two others', [ANNA, BOB], false],
])('«Mine» opens: %s', async (_, linked, own) => {
  people = linked;
  if (own) await db.put('fridgeItems', item(1, 'Apples'));
  await show();
  await chosen('Mine');
  expect(screen.queryByText('Milk')).toBeNull();
});

it('nobody shares: no choice', async () => {
  people = [person(1, 'Anna', false)];
  await db.put('fridgeItems', item(1, 'Apples'));
  await show();
  await row(/^Apples/);
  expect(screen.queryByRole('radiogroup', { name: 'Whose fridge' })).toBeNull();
  expect(screen.queryByText('You run it together')).toBeNull();
});

it('before the first full sync the own fridge is not taken for empty', async () => {
  await db.delete('kv', 'fullSyncAt');
  await db.put('kv', [ANNA], 'people');
  answer = (url) =>
    url.startsWith('/api/sync')
      ? new Response(null, { status: 500 })
      : undefined;
  await show();
  await chosen('Mine');
});

it('removing goes to that fridge, «Undo» brings the item back', async () => {
  answer = (url, method) =>
    method === 'DELETE'
      ? new Response(null, { status: 204 })
      : url.includes('/restore')
        ? Response.json({ ...MILK, fridgeRev: 9 })
        : undefined;
  await show();
  await row(/^Milk/);
  fireEvent.click(screen.getByRole('button', { name: 'Actions: Milk' }));
  fireEvent.click(await screen.findByText('Delete item'));
  await screen.findByText('Removed: Milk');
  // The list re-reads the device database, so the toast can come first.
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /^Milk/ })).toBeNull(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await row(/^Milk/);
  expect(calls.slice(-2)).toEqual([
    'DELETE /api/fridge/items/11?person=1',
    'POST /api/fridge/items/11/restore?person=1',
  ]);
});

it('closed while an item is open: «Mine» behind, and the edit never goes into the own fridge', async () => {
  answer = (_, method) =>
    method === 'PUT'
      ? Response.json({ error: { code: 'not_found' } }, { status: 404 })
      : undefined;
  await show();
  fireEvent.click(await row(/^Milk/));
  const name = await screen.findByLabelText('Name');
  expect(screen.getByText('Added by: Anna')).toBeTruthy();
  fireEvent.change(name, { target: { value: 'Oat milk' } });
  people = [];
  await act(() => storePerson(db, 1, null));
  await screen.findByText('Your fridge is empty');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(/no longer open to you/);
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe(
    'Oat milk',
  );
  expect(calls.filter((c) => c.startsWith('PUT'))).toEqual([
    'PUT /api/fridge/items/11?person=1',
  ]);
  expect(await db.count('fridgeItems')).toBe(0);
});

it('the first load failed: «Try again» brings the list, «Mine» still works', async () => {
  let down = true;
  answer = (url) =>
    down && url.includes('/shared?')
      ? new Response(null, { status: 500 })
      : undefined;
  await show();
  await screen.findByText('Couldn’t load the fridge');
  await new Promise((r) => setTimeout(r, 50));
  // One from the sync and at most one from the screen, no loop.
  expect(calls.length).toBeLessThanOrEqual(2);
  down = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await row(/^Milk/);
});
