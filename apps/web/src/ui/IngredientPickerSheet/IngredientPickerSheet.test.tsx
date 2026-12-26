import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import type {
  FoodHit,
  FoodSearchResponse,
  FridgeItem,
  Product,
} from '@oct/shared';
import type { HistoryDish } from '../../data/DataContext';
import type { BarcodeResult } from '../../data/products';
import { FRIDGE } from '../../features/kitchen/fixtures';
import { ApiError } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import type { SearchFoods } from '../ManualDishSheet/FoodSearch';
import { IngredientPickerSheet } from './IngredientPickerSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const show = async (
  fridge?: FridgeItem[],
  photo?: { kind: 'ai' | 'barcode'; online: boolean; onPick: () => void },
) => {
  const onPickFridge = vi.fn<(item: FridgeItem) => void>();
  await renderLoaded(
    <I18nProvider>
      <IngredientPickerSheet
        search={async () => []}
        onPick={vi.fn()}
        onManual={vi.fn()}
        onClose={vi.fn()}
        fridge={fridge}
        onPickFridge={onPickFridge}
        photo={photo}
      />
    </I18nProvider>,
  );
  await screen.findByRole('searchbox');
  return onPickFridge;
};

describe('IngredientPickerSheet «From the fridge» (OCT-830)', () => {
  it('no group without items, or with only ran-out and deleted ones', async () => {
    await show();
    expect(screen.queryByText('From the fridge')).toBeNull();
    cleanup();
    await show([
      FRIDGE[9]!,
      { ...FRIDGE[0]!, deletedAt: '2026-12-02T08:00:00.000Z' },
    ]);
    expect(screen.queryByText('From the fridge')).toBeNull();
  });

  it('goes first with what is at home, filtered by the query; a tap picks the item', async () => {
    const onPickFridge = await show(FRIDGE);
    expect(screen.getByText('From the fridge')).toBeTruthy();
    expect(screen.getByText('Chicken breast')).toBeTruthy();
    expect(screen.queryByText('Butter')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'carr' },
    });
    expect(screen.queryByText('Chicken breast')).toBeNull();
    const row = screen.getByText('Carrots').closest('button')!;
    expect(row.textContent).toContain('400 g at home\u00a0· 35 kcal/100 g');
    fireEvent.click(row);
    expect(onPickFridge).toHaveBeenCalledWith(FRIDGE[4]);
  });
});

const APPLE: FoodHit = {
  id: 'usda:1',
  name: 'Apple, raw',
  kcal100: 52,
  protein100: 0.3,
  fat100: 0.2,
  carbs100: 14,
  per: 'g',
  portions: [],
  last: null,
};
const BAR: Product = {
  code: '4006381333931',
  name: 'Apple bar',
  brand: 'Acme',
  kcal100: 400,
  protein100: 10,
  fat100: 12,
  carbs100: 60,
  per: 'g',
  servingG: null,
  servingText: null,
};

describe('IngredientPickerSheet «Take a photo» (OCT-1055)', () => {
  const row = (name: RegExp) => screen.findByRole('button', { name });

  it('with AI: a package, a barcode or the food itself', async () => {
    const onPick = vi.fn();
    await show(undefined, { kind: 'ai', online: true, onPick });
    fireEvent.click(
      await row(/Take a photo.*A package, a barcode or the food itself/),
    );
    expect(onPick).toHaveBeenCalledOnce();
  });

  it('barcode lookup only: «Photograph a barcode», no promise of labels', async () => {
    const onPick = vi.fn();
    await show(undefined, { kind: 'barcode', online: true, onPick });
    fireEvent.click(await row(/Photograph a barcode.*We look the product up/));
    expect(onPick).toHaveBeenCalledOnce();
    expect(screen.queryByText('Take a photo')).toBeNull();
  });

  it('offline: greyed out, «Needs internet», a tap does nothing', async () => {
    const onPick = vi.fn();
    await show(undefined, { kind: 'barcode', online: false, onPick });
    const r = await row(/Take a photo.*Needs internet/);
    expect(r.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(r);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('neither: no row; never a «Scan a barcode» row', async () => {
    await show(FRIDGE);
    expect(screen.queryByText(/Take a photo|Photograph a barcode/)).toBeNull();
    expect(screen.queryByText('Scan a barcode')).toBeNull();
  });

  it('right under an empty search, below the results once typed', async () => {
    await show(FRIDGE, { kind: 'ai', online: true, onPick: vi.fn() });
    const photo = await row(/Take a photo/);
    const fridge = screen.getByText('From the fridge');
    const follows = (a: Node, b: Node) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(photo, fridge)).toBe(true);
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: FRIDGE[0]!.name.slice(0, 3) },
    });
    const moved = await row(/Take a photo/);
    expect(follows(screen.getByText('From the fridge'), moved)).toBe(true);
  });
});

describe('IngredientPickerSheet «Product database» and barcode digits (OCT-837)', () => {
  const open = async () => {
    const onFood = vi.fn<(f: FoodHit) => void>();
    const onProduct = vi.fn<(p: Product, scanned: boolean) => void>();
    const lookup = vi.fn<(code: string) => Promise<BarcodeResult>>(
      async () => ({ product: BAR, from: 'off', off: 'found' }),
    );
    await renderLoaded(
      <I18nProvider>
        <IngredientPickerSheet
          search={async () => []}
          onPick={vi.fn()}
          onManual={vi.fn()}
          onClose={vi.fn()}
          foods={async () => ({ foods: [APPLE], more: false })}
          off={async () => ({ products: [BAR], off: 'found' })}
          lookup={lookup}
          onFood={onFood}
          onProduct={onProduct}
        />
      </I18nProvider>,
    );
    return {
      onFood,
      onProduct,
      lookup,
      box: await screen.findByRole('searchbox'),
    };
  };

  it('none without the props: no database rows, no barcode row', async () => {
    await show();
    expect(document.querySelector('.food-search__note')).toBeNull();
  });

  it('a name finds the database and Open Food Facts; a tap picks', async () => {
    const { onFood, onProduct, box } = await open();
    // No «type a name» note under an empty query.
    expect(document.querySelector('.food-search__note')).toBeNull();
    fireEvent.change(box, { target: { value: 'apple' } });
    fireEvent.click(await screen.findByRole('button', { name: /Apple, raw/ }));
    expect(onFood).toHaveBeenCalledWith(APPLE);
    fireEvent.click(await screen.findByRole('button', { name: /Apple bar/ }));
    expect(onProduct).toHaveBeenCalledWith(BAR, false);
  });

  it('digits in the search look the code up at once', async () => {
    const { onProduct, lookup, box } = await open();
    fireEvent.change(box, { target: { value: BAR.code } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Look up barcode/ }),
    );
    await waitFor(() => expect(onProduct).toHaveBeenCalledWith(BAR, true));
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('«Search by name» leads back to the search with the query, focused', async () => {
    const { box } = await open();
    fireEvent.change(box, { target: { value: BAR.code } });
    fireEvent.click(
      await screen.findByRole('button', { name: /Look up barcode/ }),
    );
    fireEvent.click(await screen.findByText('Search by name'));
    const back = await screen.findByRole('searchbox');
    expect((back as HTMLInputElement).value).toBe(BAR.code);
    expect(document.activeElement).toBe(back);
  });
});

describe('IngredientPickerSheet without an exact match (OCT-1391)', () => {
  const LOIN: FoodHit = { ...APPLE, id: 'usda:2', name: 'Pork loin, raw' };
  const open = async (
    q: string,
    foods: SearchFoods,
    props: Partial<ComponentProps<typeof IngredientPickerSheet>> = {},
  ) => {
    const onManual = vi.fn<(q: string) => void>();
    const asked = vi.fn(foods);
    await renderLoaded(
      <I18nProvider>
        <IngredientPickerSheet
          search={async () => []}
          onPick={vi.fn()}
          onManual={onManual}
          onClose={vi.fn()}
          foods={asked}
          onFood={vi.fn()}
          onProduct={vi.fn()}
          onPickFridge={vi.fn()}
          {...props}
        />
      </I18nProvider>,
    );
    const box = await screen.findByRole('searchbox');
    box.focus();
    fireEvent.change(box, { target: { value: q } });
    await waitFor(() => expect(asked).toHaveBeenCalled());
    return { onManual, box };
  };
  const answer =
    (foods: FoodHit[], exact?: boolean): SearchFoods =>
    async () => ({ foods, more: false, exact });
  // The only one: getByRole fails on a second row.
  const manual = () =>
    screen.getByRole('button', { name: /^Enter .*manually/ });
  const above = (a: Node, b: Node) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it.each(['Pork bones', 'свиные кости'])(
    '%s: says so and offers to enter it above the similar foods',
    async (q) => {
      const photo = { kind: 'ai' as const, online: true, onPick: vi.fn() };
      const { onManual, box } = await open(q, answer([LOIN], false), { photo });
      const note = await screen.findByText('No exact match');
      expect(note.closest('[role="status"]')).toBeTruthy();
      const similar = screen.getByText(LOIN.name);
      expect(above(note, manual())).toBe(true);
      expect(above(manual(), similar)).toBe(true);
      expect(above(similar, screen.getByText('Take a photo'))).toBe(true);
      expect(document.activeElement).toBe(box);
      fireEvent.click(manual());
      expect(onManual).toHaveBeenCalledWith(q);
    },
  );

  it('an empty answer: one message, not «Nothing found» too', async () => {
    await open('Pork bones', answer([], false));
    await screen.findByText('No exact match');
    expect(screen.queryByText('Nothing found')).toBeNull();
    expect(manual()).toBeTruthy();
  });

  it('goes away with new text', async () => {
    const { box } = await open('Pork bones', answer([LOIN], false));
    await screen.findByText('No exact match');
    fireEvent.change(box, { target: { value: 'Pork bone' } });
    expect(screen.queryByText('No exact match')).toBeNull();
  });

  it.each([
    ['an exact match in the database', true],
    ['an older server without the flag', undefined],
  ])('%s: «Enter manually» stays last', async (_, exact) => {
    await open('pork', answer([LOIN], exact));
    const row = (await screen.findByText(/loin, raw/)).closest('button')!;
    expect(screen.queryByText('No exact match')).toBeNull();
    expect(above(row, manual())).toBe(true);
  });

  it('found in the fridge or the diary: «Enter manually» stays last', async () => {
    const dish: HistoryDish = {
      name: 'Carrot pie',
      grams: 100,
      kcal: 200,
      proteinG: 1,
      fatG: 1,
      carbsG: 1,
      eatenAt: '2026-12-20T08:00:00.000Z',
    };
    for (const [props, name] of [
      [{ fridge: FRIDGE }, 'Carrots'],
      [{ search: async () => [dish] }, dish.name],
    ] as const) {
      await open('carr', answer([LOIN], false), props);
      await screen.findByText(LOIN.name);
      expect(screen.queryByText('No exact match')).toBeNull();
      expect(above(screen.getByText(name), manual())).toBe(true);
      cleanup();
    }
  });

  it.each([
    ['no network', new ApiError(0, 'network')],
    ['a server error', new Error('boom')],
  ])('%s: does not say there is no match', async (_, error) => {
    await open('Pork bones', () => Promise.reject(error));
    await waitFor(() =>
      expect(document.querySelector('.food-search__note')).toBeTruthy(),
    );
    expect(screen.queryByText('No exact match')).toBeNull();
    expect(above(document.querySelector('.food-search__note')!, manual())).toBe(
      true,
    );
  });
});

describe('answers while a row under the results is pressed (OCT-1332)', () => {
  const SOUP: HistoryDish = {
    name: 'Apple soup',
    grams: 200,
    kcal: 100,
    proteinG: 1,
    fatG: 1,
    carbsG: 20,
    eatenAt: '2026-12-20T08:00:00.000Z',
  };

  it.each([/Enter .*manually/, /Take a photo/])(
    '%s: the results wait for the click',
    async (name) => {
      let found!: (r: FoodSearchResponse) => void;
      let past!: (r: HistoryDish[]) => void;
      const foods = vi.fn(
        () => new Promise<FoodSearchResponse>((r) => (found = r)),
      );
      const search = () => new Promise<HistoryDish[]>((r) => (past = r));
      const onManual = vi.fn();
      const onPick = vi.fn();
      await renderLoaded(
        <I18nProvider>
          <IngredientPickerSheet
            search={search}
            onPick={vi.fn()}
            onManual={onManual}
            onClose={vi.fn()}
            foods={foods}
            onFood={vi.fn()}
            onProduct={vi.fn()}
            photo={{ kind: 'ai', online: true, onPick }}
          />
        </I18nProvider>,
      );
      fireEvent.change(await screen.findByRole('searchbox'), {
        target: { value: 'apple' },
      });
      await waitFor(() => expect(foods).toHaveBeenCalled());
      const row = screen.getByRole('button', { name });
      fireEvent.pointerDown(row);
      await act(async () => {
        found({ foods: [APPLE], more: false });
        past([SOUP]);
      });
      expect(screen.queryByText(/raw/)).toBeNull();
      expect(screen.queryByText('Apple soup')).toBeNull();
      fireEvent.pointerUp(row);
      fireEvent.click(row);
      expect(onManual.mock.calls.length + onPick.mock.calls.length).toBe(1);
      expect(screen.getByText(/raw/)).toBeTruthy();
      expect(screen.getByText('Apple soup')).toBeTruthy();
    },
  );
});
