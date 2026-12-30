import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { Meal, MealInput, MeResponse, Split } from '@oct/shared';
import { DataContext, DataProvider } from '../../data/DataContext';
import { openUserDb, type Db } from '../../data/db';
import { createMeal, flush } from '../../data/outbox';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { MealRow } from './MealRow';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const meal = (over: Partial<Meal> = {}) =>
  ({
    id: 1,
    eatenAt: '2026-11-13T10:24:00Z',
    tzOffsetMin: 180,
    localDate: '2026-11-13',
    mealType: 'lunch',
    photo: { id: 'p1', full: true },
    items: [
      { name: 'Buckwheat', illustration: 'grains', kcal: 300 },
      { name: 'Chicken', illustration: 'poultry', kcal: 416.6 },
    ],
    kcal: 716.6,
    ...over,
  }) as Meal;

const show = (m: Meal, onDelete?: () => void) =>
  render(
    <I18nProvider>
      <ul>
        <MealRow meal={m} onOpen={() => {}} onDelete={onDelete} />
      </ul>
    </I18nProvider>,
  );

describe('MealRow', () => {
  it('shows no «May contain» mark: it lives on the edit screen only (ADR-0049 §4)', async () => {
    show(
      meal({
        items: [
          {
            name: 'Buckwheat',
            illustration: 'grains',
            kcal: 300,
            mayContain: { items: ['dairy'], allergy: false },
          },
        ] as Meal['items'],
      }),
    );
    const row = await screen.findByRole('button');
    expect(row.textContent).not.toMatch(/may contain|dairy/i);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('shows the preview photo, local time, dishes and rounded kcal', async () => {
    show(meal());
    const row = await screen.findByRole('button');
    expect(row.textContent).toBe('Lunch1:24 PMBuckwheat, Chicken717\u00a0kcal');
    expect(row.querySelector('img')?.getAttribute('src')).toBe(
      '/api/photos/p1?size=preview',
    );
    expect(screen.queryByText('late')).toBeNull();
    expect(row.querySelector('.dish-illo')).toBeNull();
    fireEvent.error(row.querySelector('img')!);
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('.dish-illo')).toBeTruthy();
  });

  it('a dish with parts goes by its name and picture, even next to a richer latte (ADR-0084 §9)', async () => {
    const part = (name: string, kcal: number) => ({
      name,
      illustration: 'eggs',
      kcal,
      partOf: { id: 'x', name: 'Siomay', illustration: 'fish' },
    });
    show(
      meal({
        photo: null,
        items: [
          part('Tofu', 150),
          { name: 'Latte', illustration: 'coffee', kcal: 200 },
          part('Egg', 100),
        ] as Meal['items'],
      }),
    );
    const row = await screen.findByRole('button');
    expect(row.querySelector('.meal-row__dishes')!.textContent).toBe(
      'Siomay, Latte',
    );
    expect(row.querySelector('.dish-illo')!.outerHTML).toContain('fish');
  });

  it('without a photo shows the illustration of the dish with the most kcal (AC-2.2) and the late badge after midnight', async () => {
    show(
      meal({
        photo: null,
        mealType: 'snack',
        eatenAt: '2026-11-12T21:35:00Z',
        localDate: '2026-11-12',
      }),
    );
    expect(await screen.findByText('late')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
    const illo = document.querySelector('.dish-illo')!;
    expect(illo.getAttribute('data-illo')).toBe('poultry');
    expect(illo.getAttribute('aria-hidden')).toBe('true');
  });

  it('has a labelled trash button only with onDelete', async () => {
    const onDelete = vi.fn();
    show(meal(), onDelete);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete Lunch' }),
    );
    expect(onDelete).toHaveBeenCalledOnce();
    cleanup();
    show(meal());
    expect(await screen.findAllByRole('button')).toHaveLength(1);
  });

  describe('swipe (phone)', () => {
    // jsdom has no layout: a 375 row and a 96 «Delete».
    beforeEach(() =>
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get(this: HTMLElement) {
          return this.tagName === 'LI' ? 375 : 96;
        },
      }),
    );
    afterEach(() => {
      delete (HTMLElement.prototype as { offsetWidth?: number }).offsetWidth;
    });

    const swipe = (row: Element, dx: number, dy = 0) => {
      const at = (x: number, y: number) => ({
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      });
      fireEvent.pointerDown(row, at(300, 100));
      fireEvent.pointerMove(row, at(300 + dx / 2, 100 + dy / 2));
      fireEvent.pointerMove(row, at(300 + dx, 100 + dy));
      fireEvent.pointerUp(row, at(300 + dx, 100 + dy));
    };
    const offset = (row: HTMLElement) =>
      row.style.getPropertyValue('--swipe-offset');

    it('a full swipe deletes at once', async () => {
      const onDelete = vi.fn();
      show(meal(), onDelete);
      const row = (await screen.findByRole('listitem')) as HTMLElement;
      swipe(row, -250);
      expect(onDelete).toHaveBeenCalledOnce();
      expect(offset(row)).toBe('0px');
    });

    it('a short swipe reveals «Delete»; a tap on the row closes it without opening', async () => {
      const onDelete = vi.fn();
      const onOpen = vi.fn();
      render(
        <I18nProvider>
          <ul>
            <MealRow meal={meal()} onOpen={onOpen} onDelete={onDelete} />
          </ul>
        </I18nProvider>,
      );
      const row = (await screen.findByRole('listitem')) as HTMLElement;
      swipe(row, -70);
      expect(offset(row)).toBe('-96px');
      expect(onDelete).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText('Lunch')); // the click ending the swipe
      fireEvent.click(screen.getByText('Lunch'));
      expect(onOpen).not.toHaveBeenCalled();
      expect(offset(row)).toBe('0px');
      fireEvent.click(screen.getByText('Lunch'));
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('a mostly vertical move is a scroll', async () => {
      const onDelete = vi.fn();
      show(meal(), onDelete);
      const row = (await screen.findByRole('listitem')) as HTMLElement;
      swipe(row, -250, 200);
      expect(onDelete).not.toHaveBeenCalled();
      expect(offset(row)).toBe('0px');
    });
  });

  describe('sync status (OCT-206)', () => {
    const USER = { id: 9 } as MeResponse;
    const input = (clientId: string): MealInput => ({
      clientId,
      eatenAt: '2026-11-13T10:24:00Z',
      tzOffsetMin: 180,
      localDate: '2026-11-13',
      mealType: 'lunch',
      items: [],
    });
    afterEach(async () => {
      vi.unstubAllGlobals();
      await clearLocal(USER.id);
    });

    it('a refused createMeal says «not saved», a queued one «waiting to sync», a sent one nothing', async () => {
      // The server refuses «bad», «queued» never gets through, the rest is synced.
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.startsWith('/api/sync'))
            return Response.json({
              rev: 1,
              more: false,
              meals: [],
              deletedMealClientIds: [],
            });
          const body = JSON.parse(String(init?.body)) as MealInput;
          if (body.clientId === 'queued') throw new TypeError('offline');
          return Response.json(
            { error: { code: 'validation_failed' } },
            { status: 400 },
          );
        }),
      );
      const db = await openUserDb(USER.id);
      await createMeal(db, input('bad'));
      await createMeal(db, input('queued'));
      await db.put('meals', meal({ clientId: 'synced' }));
      await flush(db).catch(() => {});
      db.close();
      render(
        <I18nProvider>
          <DataProvider user={USER}>
            <ul>
              {['bad', 'queued', 'synced'].map((id) => (
                <MealRow
                  key={id}
                  meal={meal({ clientId: id })}
                  onOpen={() => {}}
                />
              ))}
            </ul>
          </DataProvider>
        </I18nProvider>,
      );
      const rows = await screen.findAllByRole('listitem');
      await vi.waitFor(() =>
        expect(rows.map((r) => r.querySelector('.badge')?.textContent)).toEqual(
          ['not saved', 'waiting to sync', undefined],
        ),
      );
      expect(rows[0]!.querySelector('.badge--err svg')).toBeTruthy();
    });
  });
});

describe('the badge of an offer (OCT-1333)', () => {
  const split = (over: Partial<Split>) =>
    ({
      toName: 'Sasha',
      status: 'pending',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      restored: false,
      seen: false,
      ...over,
    }) as Split;
  const past = '2026-12-01T00:00:00Z';
  const badges = async (...splits: Partial<Split>[]) =>
    badgesFor(meal(), ...splits);
  const badgesFor = async (m: Meal, ...splits: Partial<Split>[]) => {
    const db = {
      getAllFromIndex: async (store: string) =>
        store === 'splits'
          ? splits.map(split)
          : m.clientId === 'queued'
            ? [{ kind: 'patchMeal' }]
            : [],
    } as unknown as Db;
    const { container } = render(
      <DataContext value={db}>
        <I18nProvider>
          <MealRow meal={m} onOpen={() => {}} />
        </I18nProvider>
      </DataContext>,
    );
    await screen.findByRole('button');
    await act(async () => {});
    return [...container.querySelectorAll('.badge')].map((b) => b.textContent);
  };

  it('says who and what for a waiting, declined and expired one', async () => {
    expect(
      await badges(
        {},
        { toName: 'Lee', status: 'declined' },
        { toName: null, status: 'expired' },
        { toName: 'Mom', expiresAt: past },
      ),
    ).toEqual([
      'Sasha: waiting for a reply',
      'Lee: declined',
      'Deleted account: expired',
      'Mom: expired',
    ]);
  });

  it('a long name is whole in the name of the row (OCT-1355)', async () => {
    const toName = 'Maximiliana '.repeat(5).trim();
    await badges({ toName });
    expect(screen.getByRole('button').textContent).toContain(
      `${toName}: waiting for a reply`,
    );
  });

  it('who an accepted meal came from, after sync and own offers, before «late» (OCT-1540)', async () => {
    const name = 'Maximiliana '.repeat(6).trim();
    const from = { name, personId: 1 };
    const late = {
      eatenAt: '2026-11-12T21:35:00Z',
      localDate: '2026-11-12',
    };
    expect(
      await badgesFor(meal({ clientId: 'queued', from, ...late }), {}),
    ).toEqual([
      'waiting to sync',
      'Sasha: waiting for a reply',
      `From: ${name}`,
      'late',
    ]);
    expect(screen.getByRole('button').textContent).toContain(`From: ${name}`);
  });

  it('the sender’s account is deleted: no name; one’s own meal or an old server: nothing', async () => {
    expect(
      await badgesFor(meal({ from: { name: null, personId: null } })),
    ).toEqual(['Shared with you']);
    cleanup();
    expect(await badgesFor(meal({ from: null }))).toEqual([]);
    cleanup();
    expect(await badgesFor(meal())).toEqual([]);
  });

  it('the same twice is one badge', async () => {
    expect(await badges({}, {}, { status: 'declined' })).toEqual([
      'Sasha: waiting for a reply',
      'Sasha: declined',
    ]);
  });

  it('nothing once it is over for the sender', async () => {
    expect(
      await badges(
        { status: 'declined', seen: true },
        { status: 'expired', restored: true },
        { status: 'accepted' },
        { status: 'recalled' },
        { status: 'canceled' },
        // Removed from the list: the server marks it seen as well.
        { status: 'declined', hidden: true, seen: true },
      ),
    ).toEqual([]);
  });
});
