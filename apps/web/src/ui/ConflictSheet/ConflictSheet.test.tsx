import type { Meal } from '@oct/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ConflictSheet } from './ConflictSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const meal = (over: Partial<Meal>): Meal => ({
  id: 5,
  clientId: '00000000-0000-4000-8000-000000000005',
  eatenAt: '2026-11-12T19:30:00Z',
  tzOffsetMin: 0,
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: [],
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  editRev: 4,
  editedAt: 0,
  ...over,
});

describe('ConflictSheet', () => {
  it('names the photo row and falls back to the illustration when the preview fails', async () => {
    render(
      <I18nProvider>
        <ConflictSheet
          mine={meal({})}
          theirs={meal({ photo: { id: 'p1', full: true } })}
          units="metric"
          onKeep={() => {}}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
    const img = await screen.findByAltText('yes');
    expect(img.tagName).toBe('IMG');
    expect(screen.getByText('none')).toBeTruthy();
    fireEvent.error(img);
    expect(screen.getByLabelText('yes').tagName).toBe('SPAN');
  });

  it('deleted there: mine whole, restore keeps this side, delete the other', async () => {
    const onKeep = vi.fn();
    render(
      <I18nProvider>
        <ConflictSheet
          mine={meal({
            kcal: 320,
            items: [
              {
                name: 'Buckwheat',
                grams: 250,
                unit: 'g',
                kcal: 320,
              } as Meal['items'][number],
            ],
          })}
          deletedAt={0}
          units="metric"
          onKeep={onKeep}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
    await screen.findByText(/deleted on another device/);
    screen.getByText('Buckwheat');
    screen.getByText('Meal');
    screen.getByText('Date and time');
    // No photo, no photo row.
    expect(screen.queryByText('Photo')).toBeNull();
    screen.getByText('Entry deleted');
    fireEvent.click(screen.getByRole('button', { name: 'Restore my version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect(onKeep.mock.calls).toEqual([['this'], ['other']]);
  });

  describe('a dish with parts', () => {
    const item = (name: string, grams: number, whole = true) =>
      ({
        name,
        grams,
        unit: 'g',
        kcal: grams,
        ...(whole && { partOf: { id: 'a', name: 'Bowl' } }),
      }) as Meal['items'][number];
    const show = async (mine: Meal['items'], theirs?: Meal['items']) => {
      render(
        <I18nProvider>
          <ConflictSheet
            mine={meal({ items: mine })}
            theirs={theirs && meal({ items: theirs })}
            deletedAt={theirs ? undefined : 0}
            units="metric"
            onKeep={() => {}}
            onClose={() => {}}
          />
        </I18nProvider>,
      );
      await screen.findByText('Bowl', { selector: 'span' }).catch(() => {});
      return [...document.querySelectorAll('.version-card')].map((card) =>
        [...card.querySelectorAll('.version-card__row')]
          .filter((r) => !r.matches('.version-card__row--field'))
          .map((r) => r.textContent!.replaceAll('\u00a0', ' ')),
      );
    };

    it('is in both cards with the part that changed', async () => {
      expect(
        await show(
          [item('Rice', 250), item('Egg', 50)],
          [item('Rice', 180), item('Egg', 50)],
        ),
      ).toEqual([
        ['Bowl300 g · 300 kcal', 'Rice250 g · 250 kcal'],
        ['Bowl230 g · 230 kcal', 'Rice180 g · 180 kcal'],
      ]);
    });

    it('taken apart there: said so, not as missing food', async () => {
      expect(
        await show(
          [item('Rice', 180), item('Egg', 50)],
          [item('Rice', 180, false), item('Egg', 50, false)],
        ),
      ).toEqual([['Bowl230 g · 230 kcal'], ['Bowlas separate rows']]);
    });

    it('is shown when the meal was deleted there', async () => {
      expect(await show([item('Rice', 180), item('Egg', 50)])).toEqual([
        ['Bowl230 g · 230 kcal', 'Rice180 g · 180 kcal', 'Egg50 g · 50 kcal'],
        [],
      ]);
    });
  });
});
