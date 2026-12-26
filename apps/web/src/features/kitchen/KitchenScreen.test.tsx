import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { FRIDGE, MEALS, PILAF, RECIPES, SALAD } from './fixtures';
import { KitchenView, type FridgeData } from './KitchenScreen';

afterEach(cleanup);

const openAdd = async (ai: boolean) => {
  await renderLoaded(
    <I18nProvider>
      <KitchenView recipes={RECIPES} ai={ai} />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add a recipe' }));
  await screen.findByText('Enter manually');
};

describe('KitchenView «+»', () => {
  it('without AI offers no «Recipe from text»', async () => {
    await openAdd(false);
    expect(screen.queryByText('Recipe from text')).toBeNull();
  });

  it('with AI links «Recipe from text» to /kitchen/paste, with a hint', async () => {
    await openAdd(true);
    expect(
      screen.getByText('Recipe from text').closest('a')?.getAttribute('href'),
    ).toBe('/kitchen/paste');
    expect(screen.getByText('AI picks out ingredients and grams')).toBeTruthy();
  });
});

describe('KitchenView empty list (OCT-433)', () => {
  const emptyButtons = async (ai: boolean) => {
    history.replaceState(null, '', '/kitchen');
    await renderLoaded(
      <I18nProvider>
        <KitchenView recipes={[]} ai={ai} />
      </I18nProvider>,
    );
    const empty = (await screen.findByText('New recipe')).parentElement!;
    return within(empty)
      .getAllByRole('button')
      .map((b) => b.textContent);
  };

  it('without AI keeps two buttons', async () => {
    expect(await emptyButtons(false)).toEqual(['New recipe', 'From a meal']);
  });

  it('with AI puts «Recipe from text» second; it opens /kitchen/paste', async () => {
    expect(await emptyButtons(true)).toEqual([
      'New recipe',
      'Recipe from text',
      'From a meal',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Recipe from text' }));
    expect(location.pathname).toBe('/kitchen/paste');
  });
});

describe('KitchenView «From a meal» (OCT-160 1.5)', () => {
  const mount = async (recipes = RECIPES, meals = MEALS) => {
    history.replaceState(null, '', '/kitchen');
    await renderLoaded(
      <I18nProvider>
        <KitchenView recipes={recipes} meals={meals} />
      </I18nProvider>,
    );
  };

  it('«+» → a meal opens the editor with it as a draft', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Add a recipe' }));
    fireEvent.click(await screen.findByText('From a meal'));
    fireEvent.click(await screen.findByText('Lunch, Nov 13'));
    expect(location.pathname).toBe('/kitchen/new');
    expect(history.state).toMatchObject({
      draft: { name: 'Grilled chicken breast' },
      fromMeal: { mealType: 'lunch', localDate: '2026-11-13' },
    });
  });

  it('the empty list offers it too; no meals — says so', async () => {
    await mount([], []);
    fireEvent.click(screen.getByRole('button', { name: 'From a meal' }));
    expect(
      await screen.findByText('No meals in the last 30 days yet.'),
    ).toBeTruthy();
  });
});

describe('KitchenView «Recipes / Fridge» (OCT-791 §1)', () => {
  const show = async (fridge: Partial<FridgeData> = {}) => {
    const data: FridgeData = {
      items: FRIDGE,
      online: true,
      search: async () => [],
      units: 'metric',
      onSave: vi.fn().mockResolvedValue(undefined),
      onAddMany: vi.fn().mockResolvedValue(undefined),
      onDelete: vi.fn().mockResolvedValue(undefined),
      ...fridge,
    };
    await renderLoaded(
      <I18nProvider>
        <KitchenView recipes={RECIPES} fridge={data} />
      </I18nProvider>,
    );
    return data;
  };

  it('the tab switches the list and stays in the history entry', async () => {
    history.replaceState(null, '', '/kitchen');
    await show();
    expect(screen.queryByText('At home · 9')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
    expect(screen.getByText('At home · 9')).toBeTruthy();
    expect((history.state as { kitchenTab: string }).kitchenTab).toBe('fridge');
    cleanup();
    await show();
    expect(screen.getByText('At home · 9')).toBeTruthy();
    history.replaceState(null, '', '/kitchen');
  });

  it('«+» on the fridge: picker → «Enter manually» → «Item» → saved', async () => {
    history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
    const data = await show({ items: [] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add an item' })[0]!);
    fireEvent.change(await screen.findByRole('searchbox'), {
      target: { value: 'Kefir' },
    });
    fireEvent.click(await screen.findByText('Enter “Kefir” manually'));
    fireEvent.change(await screen.findByLabelText('How much you have'), {
      target: { value: '900' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() =>
      expect(data.onSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Kefir', qty: 900, source: 'manual' }),
      ),
    );
    await vi.waitFor(() =>
      expect(screen.queryByText('How much you have')).toBeNull(),
    );
    history.replaceState(null, '', '/kitchen');
  });

  it('«+» on the fridge: from the database and by barcode, with the source (OCT-837)', async () => {
    history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
    const apple = {
      id: 'usda:1',
      name: 'Apple, raw',
      kcal100: 52,
      protein100: 0.3,
      fat100: 0.2,
      carbs100: 14,
      per: 'g' as const,
      portions: [],
      last: null,
    };
    const data = await show({
      items: [],
      foods: async () => ({ foods: [apple], more: false }),
      lookup: async (code) => ({
        product: {
          code,
          name: 'Oat milk',
          brand: null,
          kcal100: 45,
          protein100: 1,
          fat100: 1.5,
          carbs100: 6.5,
          per: 'ml',
          servingG: null,
          servingText: null,
        },
        from: 'off',
        off: 'found',
      }),
    });
    const add = () =>
      fireEvent.click(
        screen.getAllByRole('button', { name: 'Add an item' })[0]!,
      );
    add();
    fireEvent.change(await screen.findByRole('searchbox'), {
      target: { value: 'apple' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Apple, raw/ }));
    expect(await screen.findByText(/^Food database · 52/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('How much you have'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() =>
      expect(data.onSave).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'food', foodId: 'usda:1', qty: 3 }),
      ),
    );
    await vi.waitFor(() =>
      expect(screen.queryByText('How much you have')).toBeNull(),
    );
    add();
    // Digits typed in the search look the code up (OCT-1055: no «Scan a barcode» row).
    fireEvent.change(await screen.findByRole('searchbox'), {
      target: { value: '4006381333931' },
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /Look up barcode/ }),
    );
    expect(await screen.findByText(/^Barcode · 45/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('How much you have'), {
      target: { value: '1000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() =>
      expect(data.onSave).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'Oat milk',
          unit: 'ml',
          source: 'barcode',
          barcode: '4006381333931',
        }),
      ),
    );
    history.replaceState(null, '', '/kitchen');
  });

  it('offline: «+» is disabled on the fridge', async () => {
    history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
    await show({ online: false });
    for (const b of screen.getAllByRole('button', { name: 'Add an item' }))
      expect((b as HTMLButtonElement).disabled).toBe(true);
    history.replaceState(null, '', '/kitchen');
  });
});

describe('KitchenView «Ideas from what I have» (OCT-791 B, D, P)', () => {
  const show = async (
    ideas?: Parameters<typeof KitchenView>[0]['ideas'],
    saved: object | null = { kitchenTab: 'fridge' },
    url = '/kitchen',
  ) => {
    history.replaceState(saved, '', url);
    await renderLoaded(
      <I18nProvider>
        <KitchenView
          recipes={RECIPES}
          ideas={ideas}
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
  };
  // Two in the DOM: by the list (phone) and right of the title (desktop), CSS shows one.
  const buttons = () =>
    screen.queryAllByRole('button', {
      name: 'Ideas from what I have',
    }) as HTMLButtonElement[];
  const button = () => buttons()[0] ?? null;
  afterEach(() => history.replaceState(null, '', '/kitchen'));

  it('without AI: no button', async () => {
    await show();
    expect(screen.getByText('At home · 9')).toBeTruthy();
    expect(button()).toBeNull();
  });

  it('with AI: opens the sheet', async () => {
    const onOpen = vi.fn();
    await show({ card: { onOpen, offline: false } });
    fireEvent.click(button()!);
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.queryByText('Needs internet')).toBeNull();
  });

  it('«Back» to «/kitchen?ideas» without saved state lands on the fridge tab', async () => {
    await show(
      { card: { onOpen: vi.fn(), offline: false } },
      null,
      '/kitchen?ideas',
    );
    expect(screen.getByText('At home · 9')).toBeTruthy();
  });

  it('offline: disabled with «Needs internet»', async () => {
    await show({ card: { onOpen: vi.fn(), offline: true } });
    expect(buttons()).toHaveLength(2);
    for (const b of buttons()) {
      expect(b.disabled).toBe(true);
      expect(b.getAttribute('aria-describedby')).toBe(
        screen.getByText('Needs internet').id,
      );
    }
  });

  it('«Your recipes: everything at home» in the sheet opens «Can cook» on the recipes tab', async () => {
    await show({
      card: { onOpen: vi.fn(), offline: false },
      sheet: (onCanCook) => (
        <button type="button" onClick={onCanCook}>
          can
        </button>
      ),
    });
    fireEvent.click(screen.getByRole('button', { name: 'can' }));
    expect(screen.queryByText('At home · 9')).toBeNull();
    expect(history.state).toMatchObject({
      kitchenTab: 'recipes',
      kitchenFilter: 'can',
    });
  });
});

describe('KitchenView «Can cook» (OCT-830)', () => {
  const at = (id: number, name: string) => ({ ...FRIDGE[7]!, id, name });
  const TOMATO = {
    ...SALAD,
    id: 10,
    name: 'Tomato salad',
    ingredients: [SALAD.ingredients[0]!],
  };
  const show = async (
    items: FridgeData['items'],
    saved: object | null = null,
    recipes = [PILAF, SALAD, TOMATO],
  ) => {
    history.replaceState(saved, '', '/kitchen');
    await renderLoaded(
      <I18nProvider>
        <KitchenView
          recipes={recipes}
          fridge={{
            items,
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
  };

  it('no chips with nothing at home', async () => {
    await show([FRIDGE[9]!]);
    expect(
      screen.queryByRole('radiogroup', { name: 'Show recipes' }),
    ).toBeNull();
    expect(screen.getByText('Homemade pilaf')).toBeTruthy();
  });

  it('no chips when nothing can be cooked, even with «can» saved', async () => {
    await show([at(20, 'Cucumbers')], { kitchenFilter: 'can' }, [PILAF]);
    expect(
      screen.queryByRole('radiogroup', { name: 'Show recipes' }),
    ).toBeNull();
    expect(screen.getByText('Homemade pilaf')).toBeTruthy();
    history.replaceState(null, '', '/kitchen');
  });

  it('«Can cook»: everything at home first, then «almost» with what is missing', async () => {
    await show([at(8, 'Tomatoes'), at(20, 'Cucumbers'), at(21, 'Olive oil')]);
    expect(screen.getByRole('radio', { name: 'All\u00a0· 3' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Can cook\u00a0· 2' }));
    expect(screen.queryByText('Homemade pilaf')).toBeNull();
    expect(screen.getByText('Everything’s at home')).toBeTruthy();
    expect(screen.getByText('Almost — 1–2 missing')).toBeTruthy();
    expect(screen.getByText('Tomato salad')).toBeTruthy();
    expect(screen.getByText('Greek salad').closest('a')!.textContent).toContain(
      'Missing: Feta',
    );
    expect(
      screen.getByText('Checked for one batch of the recipe', { exact: false }),
    ).toBeTruthy();
    expect((history.state as { kitchenFilter: string }).kitchenFilter).toBe(
      'can',
    );
    history.replaceState(null, '', '/kitchen');
  });
});
