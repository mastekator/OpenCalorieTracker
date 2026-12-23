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
  OffSearchResponse,
  Product,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import type { HistoryDish } from '../../data/DataContext';
import type { BarcodeResult } from '../../data/products';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ManualDishSheet } from './ManualDishSheet';
import { CLICK_WAIT_MS } from '../useHeld';
import type { SearchFoods, SearchOff } from './FoodSearch';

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
  off,
  units = 'metric',
  microsEnabled,
}: {
  units?: 'metric' | 'us';
  microsEnabled?: boolean;
  foods?: SearchFoods;
  history?: (q: string) => Promise<HistoryDish[]>;
  lookup?: (code: string) => Promise<BarcodeResult>;
  off?: SearchOff;
} = {}) {
  const onAdd = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <ManualDishSheet
        units={units}
        onAdd={onAdd}
        onClose={() => {}}
        foods={foods}
        history={history}
        lookup={lookup}
        off={off}
        microsEnabled={microsEnabled}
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

  it('leaving the empty search shows no «Enter a name»', async () => {
    await setup();
    fireEvent.blur(screen.getByRole('searchbox'));
    expect(screen.queryByText('Enter a name')).toBeNull();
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
    // No portions: grams alone, no switch (OCT-587 2.2).
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(
      (screen.getByLabelText('Weight of Buckwheat, boiled') as HTMLInputElement)
        .value,
    ).toBe('100');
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
    const grams = screen.getByLabelText(
      'Weight of Kefir 1%',
    ) as HTMLInputElement;
    expect(grams.value).toBe('250');
    expect(screen.getByText('same as last time')).toBeTruthy();
    fireEvent.change(grams, { target: { value: '200' } });
    expect(screen.queryByText('same as last time')).toBeNull();
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({
      grams: 200,
      kcal: 80,
      foodId: 'usda:1',
    });
    // «Change» on the per-100 line: the usual fields, same grams.
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect((screen.getByLabelText(/^Weight/) as HTMLInputElement).value).toBe(
      '200',
    );
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '50' },
    });
    add();
    expect(onAdd.mock.calls[1]![0].foodId).toBeUndefined();
  });

  it('a database food carries its micros per 100 scaled to the weight, also after «Change» (ADR-0053 §3)', async () => {
    const { onAdd, search } = await setup({
      foods: async () =>
        answer({
          ...food('1', 'Spinach'),
          micros100: { ironMg: 2.7, vitCMg: 28 },
        }),
    });
    search('spin');
    fireEvent.click(await screen.findByRole('button', { name: /Spinach/ }));
    fireEvent.change(screen.getByLabelText('Weight of Spinach'), {
      target: { value: '150' },
    });
    add();
    const micros = onAdd.mock.calls[0]![0].micros;
    expect(micros.ironMg).toBeCloseTo(4.05);
    expect(micros.vitCMg).toBeCloseTo(42);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    add();
    expect(onAdd.mock.calls[1]![0].micros.vitCMg).toBeCloseTo(42);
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

  it('«Earlier» with a photo estimate: typed calories keep it (ADR-0074 §5)', async () => {
    const micros = { fiberG: 4, ironMg: 2, photo: {} };
    const { onAdd, search } = await setup({
      history: async () => [{ ...BUCKWHEAT, micros }],
    });
    search('buck');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '150' },
    });
    add();
    expect(onAdd.mock.calls[0]![0].micros).toEqual(micros);
  });

  it('«Earlier» carries micros scaled to the weight; typed calories drop them (ADR-0053 §2)', async () => {
    const { onAdd, search } = await setup({
      history: async () => [{ ...BUCKWHEAT, micros: { fiberG: 4 } }],
    });
    const pick = async () => {
      search('buck');
      fireEvent.click(
        await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
      );
      fireEvent.change(screen.getByLabelText(/^Weight/), {
        target: { value: '100' },
      });
    };
    await pick();
    add();
    expect(onAdd.mock.calls[0]![0].micros).toEqual({ fiberG: 2 });
    cleanup();
    const again = await setup({
      history: async () => [{ ...BUCKWHEAT, micros: { fiberG: 4 } }],
    });
    again.search('buck');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '120' },
    });
    add();
    expect(again.onAdd.mock.calls[0]![0]).not.toHaveProperty('micros');
  });

  it('typed calories keep the keys read from the package and the typed fiber, drop the rest (ADR-0064 §2, E-6)', async () => {
    const { onAdd, search } = await setup({
      history: async () => [
        {
          ...BUCKWHEAT,
          micros: { fiberG: 4, ironMg: 2, vitCMg: 60, label: ['vitCMg'] },
        },
      ],
      microsEnabled: true,
    });
    search('buck');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '120' },
    });
    fireEvent.change(screen.getByLabelText(/^Fiber/), {
      target: { value: '3' },
    });
    add();
    expect(onAdd.mock.calls[0]![0].micros).toEqual({
      fiberG: 6,
      vitCMg: 60,
      label: ['vitCMg'],
    });
  });

  it('OCT-819: typed calories drop the micros but keep the fiber in its field; module off — no field', async () => {
    const { onAdd, search } = await setup({
      history: async () => [{ ...BUCKWHEAT, micros: { fiberG: 4, ironMg: 2 } }],
      microsEnabled: true,
    });
    search('buck');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    // Per 100 g, like the other fields.
    const fiber = screen.getByLabelText(/^Fiber/) as HTMLInputElement;
    expect(fiber.value).toBe('2');
    fireEvent.change(screen.getByLabelText(/^Calories ·/), {
      target: { value: '120' },
    });
    add();
    expect(onAdd.mock.calls[0]![0].micros).toEqual({ fiberG: 4 });
    fireEvent.change(fiber, { target: { value: '' } });
    add();
    expect(onAdd.mock.calls[1]![0]).not.toHaveProperty('micros');
    cleanup();
    const off = await setup({
      history: async () => [{ ...BUCKWHEAT, micros: { fiberG: 4 } }],
    });
    off.search('buck');
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat with chicken/ }),
    );
    expect(screen.queryByLabelText(/^Fiber/)).toBeNull();
    add();
    expect(off.onAdd.mock.calls[0]![0].micros).toEqual({ fiberG: 4 });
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
    await waitFor(() =>
      expect(lookup).toHaveBeenCalledWith(
        '4006381333931',
        expect.any(AbortSignal),
      ),
    );
    expect((screen.getByLabelText('Barcode') as HTMLInputElement).value).toBe(
      '4006381333931',
    );
    expect(foods).not.toHaveBeenCalled();
  });
});

const APPLE: FoodHit = {
  ...food('9', 'Apple', 52),
  protein100: 0.3,
  fat100: 0.2,
  carbs100: 14,
  portions: [
    { kind: 'piece', g: 180 },
    { kind: 'tbsp', g: 15 },
  ],
};
const MILK: FoodHit = {
  ...food('7', 'Milk 2.5%', 52),
  per: 'ml',
  portions: [{ kind: 'cup', g: 240 }],
};

describe('Amount of a database food (OCT-602)', () => {
  const pick = async (hit: FoodHit, units?: 'metric' | 'us') => {
    const ctx = await setup({ foods: async () => answer(hit), units });
    ctx.search(hit.name.slice(0, 4));
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(hit.name) }),
    );
    return ctx;
  };

  it('2 × 1 pc ≈ 180 g → a 360 g dish with its kcal and macros, grams only', async () => {
    const { onAdd } = await pick(APPLE);
    expect(
      screen.getByRole('radio', { name: /^Pieces, about 180.g each$/ })
        .ariaChecked,
    ).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText(/pcs · ≈/).textContent).toMatch(/360/);
    add();
    // No `product`: a database food never lands in «my products».
    expect(onAdd).toHaveBeenCalledWith({
      name: 'Apple',
      grams: 360,
      kcal: 187.2,
      proteinG: 1.1,
      fatG: 0.7,
      carbsG: 50.4,
      foodId: 'usda:9',
    });
  });

  it('opens with the last grams as portions; another kind keeps the grams', async () => {
    const { onAdd } = await pick({ ...APPLE, last: 360 });
    expect(screen.getByText('same as last time')).toBeTruthy();
    expect(screen.getByText(/pcs · ≈/).textContent).toMatch(/360/);
    fireEvent.click(
      screen.getByRole('radio', { name: /^Tablespoons, about 15.g each$/ }),
    );
    expect(screen.getByText(/tbsp · ≈/).textContent).toMatch(/360/);
    add();
    expect(onAdd.mock.calls[0]![0].grams).toBe(360);
  });

  it('× goes back to the search with the same query', async () => {
    await pick(APPLE);
    fireEvent.click(screen.getByRole('button', { name: 'Another product' }));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
      'Appl',
    );
  });

  it('a liquid per ml: millilitres, fl oz in US units', async () => {
    const { onAdd } = await pick(MILK);
    expect(screen.getByText(/cup · ≈/).textContent).toMatch(/240\u00a0ml/);
    add();
    expect(onAdd.mock.calls[0]![0]).toMatchObject({ grams: 240, unit: 'ml' });
    cleanup();
    await pick(MILK, 'us');
    expect(screen.getByText(/cup · ≈/).textContent).toMatch(/fl oz/);
  });
});

const BAR: Product = {
  code: '4006381333931',
  name: 'Buckwheat bar',
  brand: 'Acme',
  kcal100: 400,
  protein100: 10,
  fat100: 12,
  carbs100: 60,
  per: 'g',
  servingG: null,
  servingText: null,
  packG: 50,
  pieces: null,
  last: null,
};

describe('Open Food Facts by name (OCT-603)', () => {
  it('waits for 3 letters and a pause, shows the brand below the database, picks the barcode way', async () => {
    const off = vi.fn<SearchOff>(async () => ({
      products: [BAR],
      off: 'found',
    }));
    const { onAdd, search } = await setup({
      foods: async () => answer(food('1', 'Buckwheat, boiled')),
      off,
    });
    search('bu');
    search('buc');
    await screen.findByText('Searching Open Food Facts…');
    expect(off).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole('button', { name: /Buckwheat bar/ }),
    );
    expect(off).toHaveBeenCalledTimes(1);
    expect(off.mock.calls[0]![0]).toBe('buc');
    expect(screen.queryByText('Searching Open Food Facts…')).toBeNull();
    add();
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        barcode: BAR.code,
        amount: { mode: 'pack', value: 1 },
        product: BAR,
      }),
    );
  });

  it('down: the database and «Earlier» stay, the group turns into a note', async () => {
    let reply!: (r: OffSearchResponse) => void;
    const { search } = await setup({
      foods: async () => answer(food('1', 'Buckwheat, boiled')),
      history: async () => [BUCKWHEAT],
      off: () => new Promise((r) => (reply = r)),
    });
    search('buckw');
    await screen.findByRole('button', { name: /Buckwheat, boiled/ });
    expect(
      screen.getByRole('button', { name: /Buckwheat with chicken/ }),
    ).toBeTruthy();
    await screen.findByText('Searching Open Food Facts…');
    await waitFor(() => expect(reply).toBeDefined());
    reply({ products: [], off: 'down' });
    await screen.findByText(/Open Food Facts isn’t answering/);
    expect(screen.queryByText('Searching Open Food Facts…')).toBeNull();
    expect(
      screen.getByRole('button', { name: /Buckwheat, boiled/ }),
    ).toBeTruthy();
  });

  it('off or blocked for the user: no group and no note', async () => {
    const { search } = await setup({
      off: async () => ({ products: [], off: 'disabled' }),
    });
    search('kgpr');
    await screen.findByRole('button', { name: 'Fill in manually' });
    expect(screen.queryByText(/Open Food Facts/)).toBeNull();
  });

  it('an answer for an older text is dropped', async () => {
    const pending: Record<string, (r: OffSearchResponse) => void> = {};
    const off = vi.fn<SearchOff>((q) => new Promise((r) => (pending[q] = r)));
    const { search } = await setup({ off });
    search('apple');
    await waitFor(() => expect(pending.apple).toBeDefined());
    search('apples');
    await waitFor(() => expect(pending.apples).toBeDefined());
    expect(off.mock.calls[0]![1].aborted).toBe(true);
    pending.apple!({ products: [BAR], off: 'found' });
    pending.apples!({ products: [], off: 'found' });
    await screen.findByRole('button', { name: 'Fill in manually' });
    expect(screen.queryByRole('button', { name: /Buckwheat bar/ })).toBeNull();
  });
});

describe('an answer while a row is pressed (OCT-1332)', () => {
  /** «Fill in yourself» is pressed, then the database finds nothing. */
  async function pressed() {
    let respond!: (r: FoodSearchResponse) => void;
    const foods = vi.fn<SearchFoods>(
      () => new Promise((resolve) => (respond = resolve)),
    );
    const { search } = await setup({ foods });
    search('syrniki');
    await waitFor(() => expect(foods).toHaveBeenCalled());
    const row = screen.getByRole('button', { name: /^Fill in yourself/ });
    fireEvent.pointerDown(row);
    await act(async () => respond(answer()));
    expect(row.isConnected).toBe(true);
    expect(screen.queryByText('Nothing found')).toBeNull();
    return row;
  }

  it('the row stays until the click, which opens the form', async () => {
    const row = await pressed();
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(screen.getByLabelText(/^Weight/)).toBeTruthy();
  });

  it('a cancelled press (scrolling) shows the answer at once', async () => {
    fireEvent.pointerCancel(await pressed());
    expect(screen.getByText('Nothing found')).toBeTruthy();
  });

  it('a release outside the sheet, without a click, shows the answer', async () => {
    await pressed();
    vi.useFakeTimers();
    try {
      fireEvent.pointerUp(document.body);
      expect(screen.queryByText('Nothing found')).toBeNull();
      act(() => vi.advanceTimersByTime(CLICK_WAIT_MS));
      expect(screen.getByText('Nothing found')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('new text while pressed is not held back', async () => {
    await pressed();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'kefir' },
    });
    expect(
      screen.getByRole('button', { name: /^Fill in yourself.*kefir/ }),
    ).toBeTruthy();
  });
});
