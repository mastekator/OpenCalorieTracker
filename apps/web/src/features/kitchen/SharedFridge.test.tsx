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
import type { FridgeItem, MeResponse, Person, ReadyDish } from '@oct/shared';
import { ApiError } from '../../api/client';
import { emitChange } from '../../data/changes';
import { DataProvider } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { storePerson } from '../../data/people';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { IDEAS } from '../ideas/fixtures';
import { FRIDGE, PILAF, READY_LEFT } from './fixtures';
import { KitchenScreen } from './KitchenScreen';
import { MoveSheet, type MoveCounts } from './MoveSheet';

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
/** Cooked dishes in Anna's fridge. */
let ready: ReadyDish[];

beforeEach(async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
  calls = [];
  people = [ANNA];
  ready = [];
  answer = () => undefined;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.includes('fridge')) calls.push(`${method} ${url}`);
    const own = answer(url, method);
    if (own) return own;
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: Number(url.split('=')[1]) + 1, // every answer may bring something new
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
          ready,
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
  expect(screen.getByText('Cooking, last 7 days')).toBeTruthy();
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

const fail = (status: number, code: string) =>
  Response.json({ error: { code } }, { status });
const dish = (id: number, daysAgo: number) => ({
  ...READY_LEFT[0]!.dish,
  id,
  poolG: 500,
  discardedAt: null,
  cookedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
});
/** Two items and two dishes of the user's own, one cooked too long ago to go; Anna's fridge is open. */
const openMove = async () => {
  await db.put('fridgeItems', item(1, 'Apples'));
  await db.put('fridgeItems', { ...item(2, 'Oats'), qty: 0 });
  await db.put('readyDishes', dish(1, 2));
  await db.put('readyDishes', dish(2, 31));
  await db.put('kv', 1, 'fridgeChoice');
  await show();
  fireEvent.click(await row(/^Move mine here\s?2 items, 1 cooked dish$/));
  return screen.findByRole('dialog', { name: 'Move mine here?' });
};
const move = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Move' }));

it('«Move mine here»: what goes, then a message with «Undo», which says what came back', async () => {
  answer = (url) =>
    url.includes('/transfer/undo')
      ? Response.json({ items: 1, dishes: 0 })
      : url.includes('/transfer')
        ? Response.json({ items: 2, dishes: 1 })
        : undefined;
  const sheet = await openMove();
  expect(sheet.textContent).toMatch(/Items2.*Cooked dishes1/);
  expect(sheet.textContent).toContain('Anna can change and remove it too.');
  move();
  await screen.findByText('Moved: 2 items, 1 cooked dish');
  expect(screen.queryByRole('dialog', { name: 'Move mine here?' })).toBeNull();
  // The row and then «Undo» go away: focus is on the chosen fridge.
  const anna = screen.getByRole('radio', { name: 'Anna' });
  expect(document.activeElement).toBe(anna);
  const undo = screen.getByRole('button', { name: 'Undo' });
  undo.focus();
  fireEvent.click(undo);
  expect(document.activeElement).toBe(anna);
  await screen.findByText('Back in your fridge: 1 item');
});

/** Their fridge is open to the user, and the user's to them. */
const opened = (p: Person): Person => ({
  ...p,
  shares: { dishes: true, fridge: true },
});
const CARL = opened(person(3, 'Carl', false));

it.each<[string, Person[], RegExp | null]>([
  ['nobody else', [ANNA, BOB], null],
  ['opened to each other', [opened(ANNA)], null],
  ['a third person', [ANNA, CARL], /^Carl also uses your fridge/],
  [
    'opened to each other and a third person',
    [opened(ANNA), CARL],
    /^Carl also uses your fridge/,
  ],
  [
    'two more, one with the same name',
    [opened(ANNA), CARL, { ...CARL, id: 4, name: 'Anna' }],
    /^(Carl and Anna|Anna and Carl) also use your fridge/,
  ],
])(
  '«Move mine here» says who else loses what is moved: %s (OCT-1396)',
  async (_, linked, text) => {
    people = linked;
    const sheet = await openMove();
    expect(sheet.textContent).toContain('Anna can change and remove it too.');
    if (text) expect(within(sheet).getByText(text)).toBeTruthy();
    else expect(sheet.textContent).not.toContain('your fridge.');
  },
);

it('«Undo» of a transfer is offered for 6 seconds', async () => {
  answer = (url) =>
    url.includes('/transfer')
      ? Response.json({ items: 2, dishes: 1 })
      : undefined;
  await openMove();
  const timer = vi.spyOn(globalThis, 'setTimeout');
  move();
  await screen.findByRole('button', { name: 'Undo' });
  await waitFor(() =>
    expect(timer.mock.calls.map(([, ms]) => ms)).toContain(6000),
  );
  timer.mockRestore();
});

it('the answer is lost: the counts stay as sent while the own list empties, dishes first', async () => {
  const sheet = (counts: MoveCounts) => (
    <I18nProvider>
      <MoveSheet
        name="Anna"
        losing={['Bob']}
        counts={counts}
        free={2}
        online
        onMove={() => Promise.reject(new ApiError(0, 'network'))}
        onMine={() => {}}
        onClose={() => {}}
      />
    </I18nProvider>
  );
  const { rerender } = render(sheet({ items: 2, dishes: 1 }));
  await act(() => loadDict('en'));
  move();
  await screen.findByText(/nothing is moved twice/);
  expect(screen.getByText(/^Bob also uses your fridge/)).toBeTruthy();
  for (const items of [2, 0]) {
    rerender(sheet({ items, dishes: 0 }));
    expect(screen.getByRole('dialog').textContent).toMatch(
      /Items2.*Cooked dishes1/,
    );
  }
});

it.each([
  ['limit_reached', 409, /isn’t enough room in your fridge/],
  ['not_found', 404, /no longer open to you/],
  ['internal', 500, /^Couldn’t undo the move/],
])('the undo failed: %s', async (code, status, text) => {
  answer = (url) =>
    url.includes('/transfer/undo')
      ? fail(status, code)
      : url.includes('/transfer')
        ? Response.json({ items: 2, dishes: 1 })
        : undefined;
  await openMove();
  move();
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await screen.findByText(text);
});

it('the transfer failed: the sheet stays with the reason', async () => {
  answer = (url) =>
    url.includes('/transfer') ? fail(500, 'internal') : undefined;
  await openMove();
  move();
  await screen.findByText(/^Couldn’t move\. Everything is still/);
  answer = (url) => {
    if (url.includes('/transfer')) throw new TypeError('offline');
    return undefined;
  };
  move();
  await screen.findByText(/nothing is moved twice/);
});

it('the fridge was closed during the transfer: everything is still in the own one', async () => {
  people = [ANNA, CARL];
  await openMove();
  answer = (url) => {
    if (!url.includes('/transfer')) return undefined;
    people = [person(1, 'Anna', false), CARL];
    return fail(404, 'not_found');
  };
  expect(screen.getByText(/^Carl also uses your fridge/)).toBeTruthy();
  move();
  await screen.findByText(/^This fridge is no longer open to you\./);
  expect(screen.queryByText(/^Carl also uses your fridge/)).toBeNull();
  await row(/^Apples/);
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
  expect(await db.count('fridgeItems')).toBe(2);
});

it('it does not fit: how many places are left, and the way to the own fridge', async () => {
  people = [ANNA, CARL];
  answer = (url) =>
    url.includes('/shared?')
      ? Response.json({
          fridge: {
            cursor: 5,
            items: url.endsWith('=0')
              ? Array.from({ length: 999 }, (_, n) => item(n + 100, `X${n}`))
              : [],
            ready: [],
          },
        })
      : undefined;
  await openMove();
  await screen.findByText(/places left here: 1, and you have 2 items/);
  expect(screen.queryByText(/^Carl also uses your fridge/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open my fridge' }));
  await chosen('Mine');
  expect(document.activeElement).toBe(
    screen.getByRole('radio', { name: 'Mine' }),
  );
  expect(calls.some((c) => c.includes('/transfer'))).toBe(false);
});

it('nothing of the own to move: no row', async () => {
  await show();
  await chosen('Anna');
  await row(/^Milk/);
  expect(screen.queryByText('Move mine here')).toBeNull();
});

it('fridges opened to each other: a hint in «Mine» until «Got it», again for another person', async () => {
  const mutual = (p: Person) => ({
    ...p,
    shares: { dishes: true, fridge: true },
  });
  people = [mutual(ANNA), BOB];
  await db.put('fridgeItems', item(1, 'Apples'));
  await show();
  const hint = /^You’ve shared your fridges with each other/;
  await screen.findByText(hint);
  fireEvent.click(screen.getByRole('radio', { name: 'Anna' }));
  await waitFor(() => expect(screen.queryByText(hint)).toBeNull());
  fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Got it' }));
  await waitFor(() => expect(screen.queryByText(hint)).toBeNull());
  expect(document.activeElement).toBe(
    screen.getByRole('radio', { name: 'Mine' }),
  );
  people = [mutual(ANNA), mutual(BOB)];
  await act(() => storePerson(db, 2, mutual(BOB)));
  await screen.findByText(hint);
});

it('the only cooked dish is eaten up while its leftovers are edited: the choice still opens', async () => {
  await db.put('readyDishes', dish(1, 2));
  await show();
  fireEvent.click(await screen.findByRole('radio', { name: 'Recipes' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Actions: / }));
  fireEvent.click(await screen.findByText('Change leftovers'));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Left' }), {
    target: { value: '300' },
  });
  answer = (url) =>
    url.includes('/ready-dishes/1')
      ? Response.json(
          {
            error: {
              code: 'fridge_conflict',
              details: { ...dish(1, 2), poolG: 0 },
            },
          },
          { status: 409 },
        )
      : undefined;
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('radio', { name: /^In the fridge now\s0\sg$/ });
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /^Actions: / })).toBeNull(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Back to editing' }));
  expect(
    screen.getByRole<HTMLInputElement>('textbox', { name: 'Left' }).value,
  ).toBe('300');
});

it('nothing at home but a cooked dish of one’s own: «Mine» opens (AC-C.2)', async () => {
  await db.put('readyDishes', dish(1, 2));
  await show();
  await chosen('Mine');
});

it('cooked dishes of another person’s fridge: first on its tab, with who cooked; the recipes tab says whose', async () => {
  ready = [
    // Her recipe that is open to the user: there is no screen for it yet.
    { ...dish(5, 1), recipeId: 77, addedBy: 1 },
    { ...dish(6, 0), name: 'Curry', addedBy: 'me' },
  ];
  await db.put('readyDishes', { ...dish(1, 2), name: 'My soup' });
  await db.put('kv', 1, 'fridgeChoice');
  await show();
  const hers = await row(/^Borscht, .*Cooked by: Anna\. /);
  expect((await row(/^Curry, /)).getAttribute('aria-label')).not.toContain(
    'Cooked by',
  );
  const milk = await row(/^Milk/);
  expect(
    hers.compareDocumentPosition(milk) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Cooked' })).toBeTruthy();
  expect(screen.getByText(/^Leftovers are shared/)).toBeTruthy();
  expect(screen.queryByText('My soup')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Actions: Borscht' }));
  expect(await screen.findByText('Changes for everyone')).toBeTruthy();
  expect(screen.getByText('Disappears for everyone')).toBeTruthy();
  expect(screen.queryByText('Open recipe')).toBeNull();
  const sent: string[] = [];
  answer = (url, method) => {
    if (!url.startsWith('/api/ready-dishes')) return undefined;
    sent.push(`${method} ${url}`);
    return Response.json({
      ...ready[0]!,
      discardedAt: sent.length === 1 ? new Date().toISOString() : null,
    });
  };
  fireEvent.click(screen.getByText('Throw out leftovers'));
  await waitFor(() => expect(screen.queryByText('Borscht')).toBeNull());
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await row(/^Borscht, /);
  expect(sent).toEqual(Array(2).fill('PATCH /api/ready-dishes/5?person=1'));

  fireEvent.click(screen.getByRole('radio', { name: 'Recipes' }));
  await screen.findByRole('heading', { name: /^Cooked\s·\sAnna$/ });
});

it('«Can cook»: both titles say whose fridge is checked, only for another person’s (OCT-1398)', async () => {
  const uses = (id: number, name: string, ...ingredients: string[]) => ({
    ...PILAF,
    id,
    name,
    ingredients: ingredients.map((i) => ({
      ...PILAF.ingredients[0]!,
      name: i,
    })),
  });
  await db.put('recipes', uses(31, 'Porridge', 'Rice'));
  await db.put('recipes', uses(32, 'Pudding', 'Rice', 'Feta'));
  await db.put('fridgeItems', { ...RICE, qty: 5000, unit: 'g' });
  await db.put('kv', 1, 'fridgeChoice');
  answer = (url) =>
    url.includes('/shared?')
      ? Response.json({
          fridge: {
            cursor: 5,
            items: url.endsWith('=0')
              ? [{ ...RICE, qty: 5000, unit: 'g' }]
              : [],
            ready,
          },
        })
      : undefined;
  await show();
  await chosen('Anna');
  await row(/^Rice/);
  const titles = () =>
    [...document.querySelectorAll('.kitchen__cook-title')].map((e) =>
      e.textContent!.replace(/\s/g, ' '),
    );
  const canCook = async () => {
    fireEvent.click(screen.getByRole('radio', { name: 'Recipes' }));
    fireEvent.click(await screen.findByRole('radio', { name: /^Can cook/ }));
  };
  await canCook();
  expect(titles()).toEqual([
    'Everything’s at home · Anna',
    'Almost — 1–2 missing · Anna',
  ]);

  fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Mine' }));
  await chosen('Mine');
  await row(/^Rice/);
  await canCook();
  expect(titles()).toEqual(['Everything’s at home', 'Almost — 1–2 missing']);
});

it('the own fridge: cooked dishes are on its tab only when others use it', async () => {
  await db.put('readyDishes', { ...dish(1, 2), addedBy: 1 });
  await show();
  await chosen('Mine');
  await screen.findByText('Your fridge is empty');
  expect(screen.queryByText('Borscht')).toBeNull();
  const open = { ...ANNA, shares: { dishes: true, fridge: true } };
  people = [open];
  await act(() => storePerson(db, 1, open));
  await row(/^Borscht, .*Cooked by: Anna/);
});

it('closed while the leftovers are edited: a message and the typed value stay', async () => {
  ready = [dish(5, 1)];
  await show();
  fireEvent.click(await row(/^Actions: Borscht/));
  fireEvent.click(await screen.findByText('Change leftovers'));
  const left = () =>
    screen.getByRole<HTMLInputElement>('textbox', { name: 'Left' });
  await screen.findByRole('textbox', { name: 'Left' });
  fireEvent.change(left(), { target: { value: '300' } });
  people = [person(1, 'Anna', false)];
  answer = (url) =>
    url.startsWith('/api/ready-dishes')
      ? fail(404, 'not_found')
      : url.includes('/shared?')
        ? fail(404, 'not_found')
        : undefined;
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText(/no longer open to you/);
  await waitFor(() =>
    expect(screen.queryByRole('radio', { name: 'Anna' })).toBeNull(),
  );
  expect(left().value).toBe('300');
  expect(await db.count('readyDishes')).toBe(0);
});

it('the dish is gone while a serving is typed: it can still be logged', async () => {
  ready = [dish(5, 1)];
  await show();
  fireEvent.click(await row(/^Borscht, /));
  const grams = () =>
    screen.getByRole<HTMLInputElement>('textbox', { name: /Grams|Weight/ });
  await screen.findByRole('button', { name: /^Log to / });
  fireEvent.change(grams(), { target: { value: '120' } });
  people = [person(1, 'Anna', false)];
  await act(() => storePerson(db, 1, people[0]!));
  await screen.findByText(/^This dish is no longer in cooked/);
  expect(grams().value).toBe('120');
  fireEvent.click(screen.getByRole('button', { name: /^Log to / }));
  await waitFor(async () =>
    expect((await db.getAll('meals'))[0]?.items[0]).toMatchObject({
      name: 'Borscht',
      grams: 120,
    }),
  );
});

it.each([
  [
    { items: 4, dishes: 1 },
    'You got a copy of what you added: 4 items, 1 cooked dish. Cooked dishes are on the Recipes tab. Remove what you don’t need.',
  ],
  [
    { items: 4, dishes: 0 },
    'What you added was copied here: 4 items. Remove what you don’t need.',
  ],
  [
    { items: 0, dishes: 0 },
    'You hadn’t added anything there, so there was nothing to copy.',
  ],
])(
  'a shared fridge ended: a message in «Mine» until «Got it» (AC-C.28), %o',
  async (fridgeEnded, text) => {
    people = [];
    await db.put('fridgeItems', item(1, 'Apples'));
    await db.put('kv', { locale: 'en', fridgeEnded } as never, 'settings');
    await show();
    expect(await screen.findByText('The shared fridge is closed')).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() =>
      expect(screen.queryByText('The shared fridge is closed')).toBeNull(),
    );
    expect(document.activeElement?.textContent).toBe('Fridge');
    expect((await db.getAll('outbox')).map((o) => o.kind)).toEqual([
      'patchSettings',
    ]);
    expect(await db.get('kv', 'settings')).toMatchObject({ fridgeEnded: null });
  },
);

it('the message about an ended fridge is not in another person’s one', async () => {
  await db.put(
    'kv',
    { locale: 'en', fridgeEnded: { items: 1, dishes: 0 } } as never,
    'settings',
  );
  await show();
  await chosen('Anna');
  expect(screen.queryByText('The shared fridge is closed')).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
  expect(await screen.findByText('The shared fridge is closed')).toBeTruthy();
});

it('the fridge opened again: the message goes by itself, «Mine» stays chosen (OCT-1531)', async () => {
  people = [];
  await db.put('fridgeItems', item(1, 'Apples'));
  await db.put(
    'kv',
    { locale: 'en', fridgeEnded: { items: 0, dishes: 0 } } as never,
    'settings',
  );
  await show();
  await screen.findByText('The shared fridge is closed');
  // What a sync page with the reopened fridge stores.
  people = [ANNA];
  await act(async () => {
    await db.put(
      'kv',
      { locale: 'en', fridgeEnded: null } as never,
      'settings',
    );
    await storePerson(db, 1, ANNA);
    emitChange();
  });
  await chosen('Mine');
  expect(screen.getByRole('radio', { name: 'Anna' })).toBeTruthy();
  expect(screen.queryByText('The shared fridge is closed')).toBeNull();
});

describe('ideas from the chosen fridge (OCT-1373)', () => {
  let bodies: Record<string, unknown>[];
  beforeEach(async () => {
    bodies = [];
    await db.put(
      'kv',
      { recognition: 'ready', interview: 'ready' } as never,
      'aiStatus',
    );
    // The own one: 2 at home; Anna's: 2 too, one of them ran out.
    await db.put('fridgeItems', item(1, 'Apples'));
    await db.put('fridgeItems', item(2, 'Eggs'));
    await db.put('kv', 1, 'fridgeChoice');
    const base = fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/ai/status')
        return Response.json({
          recognition: 'ready',
          interview: 'ready',
          providerName: 'Test',
          baseUrlHost: null,
          refineLimit: null,
        });
      if (url === '/api/ai/meal-ideas') {
        bodies.push(JSON.parse(init!.body as string));
        const own = answer(url, 'POST');
        return own ?? Response.json({ ideas: IDEAS });
      }
      if (url === '/api/profile')
        return Response.json({ profile: {}, norm: null });
      return base(url, init);
    });
  });
  const which = () =>
    within(screen.getByRole('radiogroup', { name: 'Which fridge?' }));
  const openIdeas = async () => {
    fireEvent.click(
      (
        await screen.findAllByRole('button', { name: 'Ideas from what I have' })
      )[0]!,
    );
    await screen.findByText(IDEAS[0]!.name);
  };

  it('asks for its person; another one chosen in the sheet applies everywhere and asks only on «Update ideas»', async () => {
    await show();
    await row(/^Milk/);
    await openIdeas();
    expect(bodies.map((b) => b.fromFridge)).toEqual([{ person: 1 }]);
    expect(screen.getByText('AI ideas · from a shared fridge')).toBeTruthy();
    expect(
      screen.getByRole('checkbox', { name: 'From fridge\u00a0· 2' }),
    ).toBeTruthy();

    fireEvent.click(await row(/^Fridge\s*Anna$/));
    expect(
      screen.getByText(
        'Applies everywhere: Kitchen, Today, cooking and ideas.',
      ),
    ).toBeTruthy();
    await db.delete('fridgeItems', 2);
    fireEvent.click(which().getByRole('radio', { name: /^Mine/ }));
    const whose = await row(/^Fridge\s*Mine$/);
    expect(document.activeElement).toBe(whose);
    await screen.findByRole('checkbox', { name: 'From fridge\u00a0· 1' });
    // Still Anna's ideas, and called so.
    expect(screen.getByText('AI ideas · from a shared fridge')).toBeTruthy();
    expect(await db.get('kv', 'fridgeChoice')).toBe('mine');
    expect(bodies).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Update ideas' }));
    await screen.findByText('AI ideas · from your foods');
    expect(bodies.map((b) => b.fromFridge)).toEqual([{ person: 1 }, true]);
  });

  it('closed meanwhile: a message, the own one is not taken instead', async () => {
    await show();
    await row(/^Milk/);
    await openIdeas();
    people = [person(1, 'Anna', false)];
    answer = (url) =>
      url === '/api/ai/meal-ideas' ? fail(404, 'not_found') : undefined;
    fireEvent.click(screen.getByRole('button', { name: 'More ideas' }));
    await screen.findByText(/no longer open to you/);
    // The sync took the fridge away; the sheet is still about Anna's.
    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: 'Anna' })).toBeNull(),
    );
    fireEvent.click(await row(/^Fridge\s*Anna$/));
    expect(
      which()
        .getByRole('radio', { name: /^Mine/ })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(bodies.map((b) => b.fromFridge)).toEqual([
      { person: 1 },
      { person: 1 },
    ]);
  });

  it('closed, then the own one is chosen: the message and the row go, the focus stays in the sheet, nothing is asked', async () => {
    await show();
    await row(/^Milk/);
    people = [person(1, 'Anna', false)];
    answer = (url) =>
      url === '/api/ai/meal-ideas' ? fail(404, 'not_found') : undefined;
    fireEvent.click(
      (
        await screen.findAllByRole('button', { name: 'Ideas from what I have' })
      )[0]!,
    );
    await screen.findByText(/no longer open to you/);
    fireEvent.click(await row(/^Fridge\s*Anna$/));
    fireEvent.click(which().getByRole('radio', { name: /^Mine/ }));

    const title = await screen.findByText('AI ideas');
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByText(/no longer open to you/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Fridge/ })).toBeNull();
    expect(bodies).toHaveLength(1);

    answer = () => undefined;
    fireEvent.click(screen.getByRole('button', { name: 'Update ideas' }));
    await screen.findByText('AI ideas · from your foods');
    expect(bodies.map((b) => b.fromFridge)).toEqual([{ person: 1 }, true]);
  });

  it('nobody shares: no row', async () => {
    people = [person(1, 'Anna', false)];
    await show();
    await row(/^Apples/);
    await openIdeas();
    expect(bodies[0]!.fromFridge).toBe(true);
    expect(screen.queryByRole('button', { name: /^Fridge/ })).toBeNull();
    expect(screen.getByText('AI ideas · from your foods')).toBeTruthy();
  });
});

/** Focus after a control goes away with the row or the message (OCT-1364). */
describe.each([
  ['Mine', undefined],
  ['Anna', 1],
])('focus in the fridge: %s', (whose, from) => {
  let status: { DELETE: number; restore: number };
  /** Holds the answers until called. */
  let release: (() => void) | undefined;
  const open = async (list: FridgeItem[], hold = false) => {
    status = { DELETE: 204, restore: 200 };
    const gate = hold && new Promise<void>((r) => (release = r));
    if (from === undefined) {
      people = [];
      for (const i of list) await db.put('fridgeItems', i);
    }
    const plain = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const restored = url.includes('/restore');
      if (!restored && init?.method !== 'DELETE')
        return from && url.includes('/shared?')
          ? Response.json({
              fridge: {
                cursor: 5,
                items: url.endsWith('=0') ? list : [],
                ready,
              },
            })
          : plain(url, init);
      if (gate) await gate;
      if (status[restored ? 'restore' : 'DELETE'] >= 400)
        return fail(500, 'internal');
      return restored
        ? Response.json({
            ...list.find((i) => url.includes(`/${i.id}/`)),
            fridgeRev: 9,
          })
        : new Response(null, { status: 204 });
    });
    await show();
    if (from) await chosen(whose);
    await row(new RegExp(`^${list[0]!.name},`));
    fireEvent.keyDown(document.body, { key: 'Tab' });
  };
  const press = (el: HTMLElement) => {
    el.focus();
    fireEvent.click(el);
  };
  const viaMenu = async (name: string) => {
    press(screen.getByRole('button', { name: `Actions: ${name}` }));
    press((await screen.findByText('Delete item')).closest('button')!);
  };
  const viaCard = async (name: string) => {
    press(await row(new RegExp(`^${name},`)));
    press(await screen.findByRole('button', { name: 'Delete item' }));
  };
  const gone = (name: string) =>
    waitFor(() =>
      expect(
        screen.queryByRole('button', { name: new RegExp(`^${name},`) }),
      ).toBeNull(),
    );
  const focused = () => document.activeElement;
  const heading = (name: RegExp) => screen.getByRole('heading', { name });
  /** The item changes in the local copy by a sync, with focus nowhere. */
  const synced = async (stored: FridgeItem, there: boolean) => {
    (document.activeElement as HTMLElement).blur();
    if (there)
      await (from
        ? db.put('sharedFridge', { ...stored, personId: from } as never)
        : db.put('fridgeItems', stored));
    else if (from) {
      const tx = db.transaction('sharedFridge', 'readwrite');
      for (let c = await tx.store.openCursor(); c; c = await c.continue())
        if (c.value.id === stored.id) await c.delete();
      await tx.done;
    } else await db.delete('fridgeItems', stored.id);
    await act(async () => emitChange());
  };
  const undo = () => screen.findByRole('button', { name: 'Undo' });
  const OUT = { ...RICE, qty: 0 };

  it.each([
    ['«⋯»', viaMenu],
    ['the item sheet', viaCard],
  ])('deleted from %s: the title, then «Undo»: the row', async (_, remove) => {
    await open([MILK, RICE]);
    await remove('Milk');
    await gone('Milk');
    expect(focused()).toBe(heading(/^At home\s· 1$/));
    press(await undo());
    expect(focused()).toBe(heading(/^At home\s· 1$/));
    const back = await row(/^Milk,/);
    expect(focused()).toBe(back);
  });

  it('the last item: the title of the empty state, then the row', async () => {
    await open([MILK]);
    await viaMenu('Milk');
    await gone('Milk');
    expect(focused()).toBe(heading(/fridge is empty$/));
    press(await undo());
    const back = await row(/^Milk,/);
    expect(focused()).toBe(back);
  });

  it('only ran out items are left: their title, then the row', async () => {
    await open([MILK, OUT]);
    await viaMenu('Milk');
    await gone('Milk');
    expect(focused()).toBe(heading(/^Ran out/));
    press(await undo());
    expect(focused()).toBe(heading(/^Ran out/));
    const back = await row(/^Milk,/);
    expect(focused()).toBe(back);
  });

  it('the row comes back under «N more items»: the title', async () => {
    const many = Array.from({ length: 9 }, (_, n) => item(n + 20, `X${n}`));
    await open(many);
    fireEvent.click(screen.getByText('3 more items'));
    const last = screen
      .getAllByRole('button', { name: /^X\d,/ })
      .at(-1)!
      .getAttribute('aria-label')!
      .slice(0, 2);
    await viaMenu(last);
    await gone(last);
    fireEvent.click(screen.getByRole('radio', { name: 'Recipes' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
    press(await undo());
    await screen.findByText(/^At home\s· 9$/);
    expect(focused()).toBe(heading(/^At home\s· 9$/));
  });

  it('«Undo» failed: the title keeps focus, a later change does not move it', async () => {
    await open([MILK, RICE]);
    await viaMenu('Milk');
    await gone('Milk');
    status.restore = 500;
    press(await undo());
    await screen.findByText(/^Couldn’t (restore|bring)/);
    expect(focused()).toBe(heading(/^At home\s· 1$/));
    await synced(MILK, true);
    await row(/^Milk,/);
    expect(focused()).toBe(document.body);
  });

  it('deleting failed: focus stays, and is not moved when the item goes later', async () => {
    await open([MILK, RICE]);
    status.DELETE = 500;
    await viaMenu('Milk');
    await screen.findByText(/^Couldn’t (delete|remove)/);
    expect(focused()).toBe(
      screen.getByRole('button', { name: 'Actions: Milk' }),
    );
    await synced(MILK, false);
    await gone('Milk');
    expect(focused()).toBe(document.body);
  });

  it('the user moved focus meanwhile: it stays', async () => {
    await open([MILK, RICE], true);
    await viaMenu('Milk');
    const tab = screen.getByRole('radio', { name: 'Fridge' });
    tab.focus();
    release!();
    await gone('Milk');
    expect(focused()).toBe(tab);
    press(await undo());
    tab.focus();
    await row(/^Milk,/);
    expect(focused()).toBe(tab);
  });

  it('«Undo» on «Recipes»: the open tab', async () => {
    await open([MILK, RICE]);
    await viaMenu('Milk');
    await gone('Milk');
    const button = await undo();
    fireEvent.click(screen.getByRole('radio', { name: 'Recipes' }));
    press(button);
    const tab = screen.getByRole('radio', { name: 'Recipes' });
    expect(focused()).toBe(tab);
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
    await row(/^Milk,/);
    expect(focused()).toBe(tab);
  });

  it('by touch, swipe too: no scroll, no ring', async () => {
    await open([MILK, RICE]);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    fireEvent.pointerDown(document.body);
    // The button behind the row, shown by a swipe.
    const button = (await row(/^Milk,/))
      .closest('.fridge-row')!
      .querySelector<HTMLElement>('.fridge-row__delete')!;
    fireEvent.click(button);
    await gone('Milk');
    const title = heading(/^At home\s· 1$/);
    expect(focused()).toBe(title);
    expect(title.hasAttribute('data-pointer-focus')).toBe(true);
    fireEvent.click(await undo());
    const milk = await row(/^Milk,/);
    expect(focused()).toBe(milk);
    expect(milk.hasAttribute('data-pointer-focus')).toBe(true);
    expect(focus.mock.calls.length).toBeGreaterThan(0);
    for (const [options] of focus.mock.calls)
      expect(options).toEqual({ preventScroll: true });
    focus.mockRestore();
  });
});

describe('focus when another person’s fridge is loaded', () => {
  let down: boolean;
  beforeEach(() => {
    down = true;
    answer = (url) =>
      down && url.includes('/shared?')
        ? new Response(null, { status: 500 })
        : undefined;
  });
  const retry = async () => {
    const button = await screen.findByRole('button', { name: 'Try again' });
    down = false;
    button.focus();
    fireEvent.click(button);
  };

  it('«Try again»: the title', async () => {
    await show();
    await retry();
    await row(/^Milk/);
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: /^At home\s· 2$/ }),
    );
  });

  it('the user moved focus meanwhile: it stays', async () => {
    await show();
    await retry();
    const mine = screen.getByRole('radio', { name: 'Mine' });
    mine.focus();
    await row(/^Milk/);
    expect(document.activeElement).toBe(mine);
  });

  it('without «Try again» focus is not moved', async () => {
    down = false;
    await show();
    await row(/^Milk/);
    expect(document.activeElement).toBe(document.body);
  });

  it('another fridge was chosen after «Try again»: focus is not moved', async () => {
    people = [ANNA, BOB];
    await db.put('kv', 1, 'fridgeChoice');
    await show();
    const button = await screen.findByRole('button', { name: 'Try again' });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    await chosen('Mine');
    (document.activeElement as HTMLElement).blur();
    down = false;
    fireEvent.click(screen.getByRole('radio', { name: 'Anna' }));
    await row(/^Milk/);
    expect(document.activeElement).toBe(document.body);
  });
});
