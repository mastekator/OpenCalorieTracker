import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { FoodHit, FoodSearchResponse } from '@oct/shared';
import { ApiError } from '../../api/client';
import type { HistoryDish } from '../../data/DataContext';
import type { BarcodeResult } from '../../data/products';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ManualDishSheet } from './ManualDishSheet';
import type { SearchFoods } from './FoodSearch';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const food = (id: string, name: string, kcal100 = 110): FoodHit => ({
  id: `usda:${id}`,
  name,
  kcal100,
  protein100: 4,
  fat100: 1,
  carbs100: 21,
  per: 'g',
  portions: [],
  last: null,
});
const answer = (...foods: FoodHit[]): FoodSearchResponse => ({
  foods,
  more: false,
});
const BUCKWHEAT: HistoryDish = {
  name: 'Buckwheat with chicken',
  grams: 200,
  kcal: 290,
  proteinG: 20,
  fatG: 8,
  carbsG: 34,
  eatenAt: '2026-11-29T12:00:00Z',
};

async function setup({
  foods = vi.fn<SearchFoods>(async () => answer()),
  history = async () => [],
  lookup,
}: {
  foods?: SearchFoods;
  history?: (q: string) => Promise<HistoryDish[]>;
  lookup?: (code: string) => Promise<BarcodeResult>;
} = {}) {
  const onAdd = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <ManualDishSheet
        units="metric"
        onAdd={onAdd}
        onClose={() => {}}
        foods={foods}
        history={history}
        lookup={lookup}
      />
    </I18nProvider>,
  );
  const search = (value: string) =>
    fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
  return { onAdd, foods, search };
}

const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add' }));

describe('FoodSearch in the manual sheet (OCT-601)', () => {
  it('opens as a search with the keyboard: the field is focused, no form yet', async () => {
    await setup();
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.getByText(/Start typing/)).toBeTruthy();
  });

  it('our own clear button empties the field and keeps the focus there', async () => {
    const { search } = await setup();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    search('buckw');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    const box = screen.getByRole('searchbox') as HTMLInputElement;
    expect(box.value).toBe('');
    expect(document.activeElement).toBe(box);
  });

  it('a database food → 100 g by default → a dish with its foodId and values', async () => {
    const { onAdd, search } = await setup({
      foods: async () => answer(food('1', 'Buckwheat, boiled')),
    });
    search('buckw');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat, boiled/ }),
    );
    expect(document.activeElement).toBe(screen.getByLabelText(/^Weight/));
    add();
    expect(onAdd).toHaveBeenCalledWith({
      name: 'Buckwheat, boiled',
      grams: 100,
      kcal: 110,
      proteinG: 4,
      fatG: 1,
      carbsG: 21,
      foodId: 'usda:1',
    });
  });

  it('the last amount instead of 100 g; grams keep the link, typed kcal drop it', async () => {
    const { onAdd, search } = await setup({
      foods: async () => answer({ ...food('1', 'Kefir 1%', 40), last: 250 }),
    });
    search('kefir');
    fireEvent.click(await screen.findByRole('button', { name: /Kefir 1%/ }));
    expect((screen.getByLabelText(/^Weight/) as HTMLInputElement).value).toBe(
      '250',
    );
    fireEvent.change(screen.getByLabelText(/^Weight/), {
      target: { value: '200' },
    });
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      grams: 200,
      kcal: 80,
      foodId: 'usda:1',
    });
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '50' },
    });
    add();
    expect(onAdd.mock.calls[1]![0].foodId).toBeUndefined();
  });

  it('typing fast: an older answer arriving last never replaces the newer one', async () => {
    const pending: Record<string, (r: FoodSearchResponse) => void> = {};
    const foods = vi.fn<SearchFoods>(
      (q) => new Promise((resolve) => (pending[q] = resolve)),
    );
    const { search } = await setup({ foods });
    search('ap');
    await waitFor(() => expect(foods).toHaveBeenCalledTimes(1));
    search('apple');
    await waitFor(() => expect(foods).toHaveBeenCalledTimes(2));
    expect(foods.mock.calls[0]![2].aborted).toBe(true);
    pending.apple!(answer(food('2', 'Apple')));
    await screen.findByRole('button', { name: /^Apple/ });
    pending.ap!(answer(food('3', 'Apricot')));
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByRole('button', { name: /Apricot/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Apple/ })).toBeTruthy();
  });

  it('«Show more» asks the next page and adds it below', async () => {
    const foods = vi.fn<SearchFoods>(async (_q, offset) =>
      offset
        ? answer(food('2', 'Apple pie'))
        : { foods: [food('1', 'Apple')], more: true },
    );
    const { search } = await setup({ foods });
    search('apple');
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByRole('button', { name: /Apple pie/ });
    expect(foods).toHaveBeenLastCalledWith('apple', 1, expect.anything());
    expect(screen.getByRole('button', { name: /^Apple / })).toBeTruthy();
  });

  it('offline: «Earlier» still works, a note instead of the database, the form opens', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const foods = vi.fn<SearchFoods>();
    const { search } = await setup({ foods, history: async () => [BUCKWHEAT] });
    search('buck');
    await screen.findByRole('button', { name: /Buckwheat with chicken/ });
    expect(
      screen.getByText(/Offline — searching only your dishes/),
    ).toBeTruthy();
    expect(foods).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Fill in yourself: “buck”' }),
    );
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe(
      'buck',
    );
  });

  it('a network error reads as offline; a server error gets the general note', async () => {
    const { search } = await setup({
      foods: async (q) => {
        throw q === 'tea'
          ? new ApiError(0, 'network')
          : new ApiError(500, 'internal');
      },
    });
    search('tea');
    await screen.findByText(/Offline — searching only your dishes/);
    search('milk');
    await screen.findByText(/The database search didn’t work/);
    expect(
      screen.getByRole('button', { name: 'Fill in yourself: “milk”' }),
    ).toBeTruthy();
  });

  it('nothing found anywhere: «Fill in manually» opens the form with the name', async () => {
    const { search } = await setup();
    search('kgpr');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Fill in manually' }),
    );
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe(
      'kgpr',
    );
  });

  it('an earlier dish fills the form per 100 g with its weight', async () => {
    const { onAdd, search } = await setup({ history: async () => [BUCKWHEAT] });
    search('chick');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    add();
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Buckwheat with chicken',
        grams: 200,
        kcal: 290,
      }),
    );
  });

  it('8–14 digits: a barcode lookup instead of a name search', async () => {
    const lookup = vi.fn(
      async () => ({ product: null, from: null }) as BarcodeResult,
    );
    const { foods, search } = await setup({ lookup });
    search('4006381333931');
    fireEvent.click(
      screen.getByRole('button', { name: 'Look up barcode 4006381333931' }),
    );
    await waitFor(() => expect(lookup).toHaveBeenCalledWith('4006381333931'));
    expect((screen.getByLabelText('Barcode') as HTMLInputElement).value).toBe(
      '4006381333931',
    );
    expect(foods).not.toHaveBeenCalled();
  });
});
