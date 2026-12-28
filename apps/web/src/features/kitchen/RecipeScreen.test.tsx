import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ApiError } from '../../api/client';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import {
  CHEESECAKE,
  FRIDGE,
  PILAF,
  PILAF_READY,
  SALAD,
  SHAKE,
} from './fixtures';
import { missingFiber, RecipeView } from './RecipeScreen';

afterEach(cleanup);

const view = (props: Partial<Parameters<typeof RecipeView>[0]> = {}) => {
  const onDelete = vi.fn(async () => {});
  const onLog = vi.fn<Parameters<typeof RecipeView>[0]['onLog']>(
    async () => 'meal-1',
  );
  const result = renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <RecipeView
          recipe={PILAF}
          today="2026-11-19"
          online
          lighter
          onDelete={onDelete}
          onLog={onLog}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return { onDelete, onLog, result };
};

describe('RecipeView', () => {
  it('«Log a serving»: the portion sheet logs a serving straight to the diary', async () => {
    const { onLog, result } = view();
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await waitFor(() => expect(onLog).toHaveBeenCalledOnce());
    expect(onLog.mock.calls[0]![0]).toMatchObject({
      grams: 350,
      source: 'recipe',
      recipeId: 1,
    });
  });

  it('shows meta, ingredients with 0 g not counted, and steps', async () => {
    await view().result;
    expect(
      screen.getByText(
        /^6 servings of 350.g · cooked 2,100.g · logged yesterday$/,
      ),
    ).toBeTruthy();
    expect(screen.getAllByText('not counted in kcal')).toHaveLength(2);
    expect(screen.getByText('Ingredients · 8')).toBeTruthy();
    expect(screen.getByText('Steps · 3')).toBeTruthy();
  });

  it('ounces: meta, serving and ingredient weights in oz (AC-2.6)', async () => {
    await view({ units: 'us' }).result;
    expect(
      screen.getByText(
        /^6 servings of 12\.3.oz · cooked 74\.1.oz · logged yesterday$/,
      ),
    ).toBeTruthy();
    expect(screen.getAllByText('14.1 oz')).toHaveLength(2);
    expect(screen.getByText(/kcal · serving 12\.3.oz/)).toBeTruthy();
  });

  it('no steps: no block; no servings: no serving meta', async () => {
    await view({ recipe: SALAD }).result;
    expect(screen.queryByText(/Steps/)).toBeNull();
    expect(screen.queryByText(/servings of/)).toBeNull();
  });

  it('deletes only after the confirmation (E-10.4)', async () => {
    const { onDelete, result } = view();
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete recipe' }),
    );
    expect(onDelete).not.toHaveBeenCalled();
    expect(await screen.findByText('Delete “Homemade pilaf”?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
  });

  it('offline: delete is disabled', async () => {
    await view({ online: false }).result;
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const del = await screen.findByRole('button', { name: 'Delete recipe' });
    expect((del as HTMLButtonElement).disabled).toBe(true);
  });

  it('«Make it lighter»: the row and the «⋯» item with AI, none without', async () => {
    const { result } = view();
    await result;
    expect(
      screen
        .getByRole('link', { name: /Make it lighter/ })
        .getAttribute('href'),
    ).toBe('/kitchen/1/lighter');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(
      await screen.findByRole('button', { name: 'Make it lighter' }),
    ).toBeTruthy();
    cleanup();
    await view({ lighter: false }).result;
    expect(screen.queryByText('Make it lighter')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await screen.findByRole('button', { name: 'Delete recipe' });
    expect(
      screen.queryByRole('button', { name: 'Make it lighter' }),
    ).toBeNull();
  });

  it('«Estimate fiber and vitamins»: a weighed ingredient without fiber, not from a barcode (ADR-0063 §3)', () => {
    expect(missingFiber(PILAF)).toBe(true);
    expect(missingFiber(CHEESECAKE)).toBe(false);
    const ingredients = PILAF.ingredients.map((i) =>
      i.grams > 0 ? { ...i, micros: { fiberG: 1 } } : i,
    );
    expect(missingFiber({ ...PILAF, ingredients })).toBe(false);
    const barcode = ingredients.map((i, n) =>
      n === 0 ? { ...i, source: 'barcode' as const, micros: undefined } : i,
    );
    expect(missingFiber({ ...PILAF, ingredients: barcode })).toBe(false);
  });

  it('«Estimate fiber and vitamins»: waits, then says done; an error toasts; offline disabled', async () => {
    let finish!: () => void;
    const onMicros = vi.fn(() => new Promise<void>((r) => (finish = r)));
    await view({ onMicros }).result;
    fireEvent.click(
      screen.getByRole('button', { name: 'Estimate fiber and vitamins' }),
    );
    expect(onMicros).toHaveBeenCalledOnce();
    const busy = screen.getByRole('button', { name: /Estimating/ });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    await act(async () => finish());
    expect(await screen.findByText('Fiber and vitamins added')).toBeTruthy();
    cleanup();

    await view({
      onMicros: async () => {
        throw new ApiError(422, 'ai_no_data');
      },
    }).result;
    fireEvent.click(
      screen.getByRole('button', { name: 'Estimate fiber and vitamins' }),
    );
    expect(
      await screen.findByText(/couldn’t estimate anything new/),
    ).toBeTruthy();
    cleanup();

    await view({
      onMicros: async () => {
        throw new ApiError(429, 'ai_quota_exceeded');
      },
    }).result;
    fireEvent.click(
      screen.getByRole('button', { name: 'Estimate fiber and vitamins' }),
    );
    expect(
      await screen.findByText('The AI provider’s limit is reached. Try later'),
    ).toBeTruthy();
    cleanup();

    await view({ onMicros, online: false }).result;
    expect(
      (
        screen.getByRole('button', {
          name: 'Estimate fiber and vitamins',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    cleanup();
    await view().result;
    expect(screen.queryByText('Estimate fiber and vitamins')).toBeNull();
  });

  it('without ingredients: «No ingredients listed», no «Whole», «Make it lighter» unavailable (AC-1.4, 1.6)', async () => {
    await view({ recipe: CHEESECAKE }).result;
    expect(screen.getByText(/^serving 150.g$/)).toBeTruthy();
    expect(screen.getByText('No ingredients listed')).toBeTruthy();
    expect(screen.getByText(/160.kcal · P 9 · F 8 · C 13/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Whole' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Serving' })).toBeTruthy();
    const lighter = screen.getByText('Make it lighter').closest('.list-row')!;
    expect(lighter.getAttribute('aria-disabled')).toBe('true');
    expect(lighter.getAttribute('href')).toBeNull();
    expect(lighter.textContent).toMatch(
      /Add ingredients so AI can suggest swaps/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await screen.findByRole('button', { name: 'Delete recipe' });
    expect(
      screen.queryByRole('button', { name: 'Make it lighter' }),
    ).toBeNull();
  });

  it('«Add ingredients» opens the editor in the ingredient mode', async () => {
    await view({ recipe: CHEESECAKE }).result;
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredients' }));
    expect(location.pathname).toBe('/kitchen/3/edit');
    expect(history.state).toMatchObject({ compose: true });
  });

  it('the photo opens whole, someone else’s recipe from its own address', async () => {
    const theirs = { personId: 7, author: 'Ann' };
    for (const [more, base] of [
      [{}, '/api/photos/r1'],
      [theirs, '/api/people/7/photos/r1'],
    ] as const) {
      await view({ recipe: { ...PILAF, photoId: 'r1', ...more } }).result;
      expect(document.querySelector('.viewer img')).toBeNull();
      fireEvent.click(
        screen.getByRole('button', { name: 'Open photo full screen' }),
      );
      expect(
        [...document.querySelectorAll('.viewer img')].map((i) =>
          i.getAttribute('src'),
        ),
      ).toEqual([base, `${base}?size=full`]);
      cleanup();
    }
  });

  it('a step photo that fails to load is left out', async () => {
    await view().result;
    const img = document.querySelector('.recipe__step-photo')!;
    fireEvent.error(img);
    expect(document.querySelector('.recipe__step-photo')).toBeNull();
    expect(screen.getByText(/^Heat the oil/)).toBeTruthy();
  });

  it('the navbar title waits until the page title scrolls under it (2.1, 2.2)', async () => {
    let fire: (top: number) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          fire = (top) =>
            cb(
              [
                {
                  isIntersecting: top >= 0,
                  boundingClientRect: { top },
                  rootBounds: { top: 0 },
                } as unknown as IntersectionObserverEntry,
              ],
              this as unknown as IntersectionObserver,
            );
        }
        observe() {}
        disconnect() {}
      },
    );
    await view().result;
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.className).toContain('sr-only');
    act(() => fire(-40));
    expect(title.className).not.toContain('sr-only');
    act(() => fire(20));
    expect(title.className).toContain('sr-only');
    vi.unstubAllGlobals();
  });

  it('macros carry their colour dots', async () => {
    await view().result;
    expect(
      document.querySelectorAll('.nutrition-card__macros .macro__dot'),
    ).toHaveLength(3);
  });

  it('«Left ≈» sums the leftovers under the title, dated by the oldest', async () => {
    const { result } = view({
      ready: [
        { dish: PILAF_READY, leftG: 1400 },
        { dish: { ...PILAF_READY, id: 8 }, leftG: 700 },
      ],
    });
    await result;
    const head = document.querySelector('.recipe__head')!;
    expect(head.querySelector('.list-row__description')?.textContent).toBe(
      'yesterday',
    );
    expect(head.textContent).toContain(
      'Left ≈\u00a06 servings\u00a0· 2,100\u00a0g',
    );
  });

  it('«Left ≈» counts servings per cooking: their sizes may differ', async () => {
    const { result } = view({
      ready: [
        { dish: PILAF_READY, leftG: 700 },
        { dish: { ...PILAF_READY, id: 8, servingG: 175 }, leftG: 700 },
      ],
    });
    await result;
    expect(document.querySelector('.recipe__head')!.textContent).toContain(
      'Left ≈\u00a06 servings\u00a0· 1,400\u00a0g',
    );
  });

  it('with leftovers «Log a serving» takes from the oldest; the toast undoes it', async () => {
    const onUndoLog = vi.fn(async () => {});
    const { onLog, result } = view({
      ready: [
        {
          dish: {
            ...PILAF_READY,
            per100: { ...PILAF_READY.per100, kcal: 200 },
          },
          leftG: 420,
        },
        { dish: { ...PILAF_READY, id: 8 }, leftG: 2100 },
      ],
      onUndoLog,
    });
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(await screen.findByText(/^from cooked · /)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Log to / }));
    await waitFor(() => expect(onLog).toHaveBeenCalledOnce());
    expect(onLog.mock.calls[0]![0]).toMatchObject({
      grams: 350,
      kcal: 700,
      readyDishId: PILAF_READY.id,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(onUndoLog).toHaveBeenCalledWith('meal-1');
  });

  it('a drink recipe: «Left ≈» in ml', async () => {
    const { result } = view({
      recipe: { ...SHAKE, isDrink: true },
      ready: [{ dish: PILAF_READY, leftG: 700 }],
    });
    await result;
    expect(document.querySelector('.recipe__head')!.textContent).toContain(
      'Left ≈\u00a02 servings\u00a0· 700\u00a0ml',
    );
  });

  it('«Cooked» gets the fridge: the «Use up ingredients» row', async () => {
    const { result } = view({
      onSaveWeight: async () => {},
      fridge: { list: [{ items: FRIDGE }] },
      onCook: vi.fn(),
    });
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'Cooked' }));
    expect(
      await screen.findByText('2 of 6 at home · check and use up'),
    ).toBeTruthy();
  });

  it('no leftovers: no «Left ≈» row', async () => {
    await view().result;
    expect(document.querySelector('.recipe__head')!.textContent).not.toContain(
      'Left',
    );
  });

  it('«Cooked» opens the «Done!» sheet titled «Cooked»; kept leftovers then log a serving from them', async () => {
    const onKeep = vi.fn(async () => PILAF_READY);
    const { onLog, result } = view({
      onSaveWeight: async () => {},
      onKeep,
    });
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'Cooked' }));
    expect(await screen.findByRole('heading', { name: 'Cooked' })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Log a serving',
      }),
    );
    await waitFor(() => expect(onKeep).toHaveBeenCalledWith(2100, undefined));
    fireEvent.click(await screen.findByRole('button', { name: /^Log to / }));
    await waitFor(() => expect(onLog).toHaveBeenCalledOnce());
    expect(onLog.mock.calls[0]![0]).toMatchObject({
      recipeId: 1,
      readyDishId: PILAF_READY.id,
    });
  });
});

describe('RecipeView: a drink recipe (ADR-0046 §2)', () => {
  const DRINK = { ...SHAKE, isDrink: true };
  afterEach(() => localStorage.clear());

  const drinkView = (props: Partial<Parameters<typeof RecipeView>[0]> = {}) => {
    const onDrink = vi.fn<(isDrink: boolean) => Promise<void>>(async () => {});
    const onLogDrink = vi.fn<(ml: number, at: Date) => Promise<string>>(
      async () => 'c1',
    );
    return {
      onDrink,
      onLogDrink,
      ...view({ recipe: DRINK, water: true, onDrink, onLogDrink, ...props }),
    };
  };
  const logServing = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    return screen.findByRole('dialog');
  };

  it('the switch saves «It’s a drink»; offline it is disabled', async () => {
    const { onDrink, result } = drinkView({ recipe: PILAF });
    await result;
    const toggle = screen.getByRole('switch', { name: 'It’s a drink' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/Without a connection/)).toBeNull();
    fireEvent.click(toggle);
    await waitFor(() => expect(onDrink).toHaveBeenCalledWith(true));
    cleanup();
    await drinkView({ recipe: PILAF, online: false }).result;
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(
      screen.getByText(
        'Without a connection you can log drinks, but not create or change them.',
      ),
    ).toBeTruthy();
  });

  it('«Is this a drink?» for ml ingredients: «No» hides it for good, nothing switches on by itself (AC-2.6)', async () => {
    const { onDrink, result } = drinkView({ recipe: SHAKE });
    await result;
    expect(screen.getByText('Is this a drink?')).toBeTruthy();
    expect(screen.getByText(/The Milk 1\.5% is in ml/)).toBeTruthy();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe(
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByText('Is this a drink?')).toBeNull();
    expect(onDrink).not.toHaveBeenCalled();
    cleanup();
    await drinkView({ recipe: SHAKE }).result;
    expect(screen.queryByText('Is this a drink?')).toBeNull();
  });

  it('«Yes, it’s a drink» saves it; a recipe in grams gets no question', async () => {
    const { onDrink, result } = drinkView({ recipe: SHAKE });
    await result;
    fireEvent.click(screen.getByRole('button', { name: 'Yes, it’s a drink' }));
    await waitFor(() => expect(onDrink).toHaveBeenCalledWith(true));
    cleanup();
    await drinkView({ recipe: PILAF }).result;
    expect(screen.queryByText('Is this a drink?')).toBeNull();
  });

  it('weights in ml: meta and nutrition (AC-2.1)', async () => {
    await drinkView().result;
    expect(
      screen.getByText(/^2 servings of 350.ml · cooked 700.ml$/),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: '100 ml' })).toBeTruthy();
  });

  it('water on: a serving goes to Drinks, not a meal (AC-2.2)', async () => {
    const { onLogDrink, onLog, result } = drinkView();
    await result;
    await logServing();
    expect(screen.getByText(/350.ml counts as water, 306.kcal/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Meal' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log to Drinks' }));
    await waitFor(() => expect(onLogDrink).toHaveBeenCalledOnce());
    expect(onLogDrink.mock.calls[0]![0]).toBe(350);
    expect(onLog).not.toHaveBeenCalled();
  });

  it('no servings: starts from the last logged amount, else 250 ml (AC-2.4)', async () => {
    const plain = { ...DRINK, servings: null };
    const { onLogDrink, result } = drinkView({ recipe: plain, lastMl: 300 });
    await result;
    await logServing();
    fireEvent.click(screen.getByRole('button', { name: 'Log to Drinks' }));
    await waitFor(() => expect(onLogDrink.mock.calls[0]![0]).toBe(300));
    cleanup();
    const second = drinkView({ recipe: plain });
    await second.result;
    await logServing();
    fireEvent.click(screen.getByRole('button', { name: 'Log to Drinks' }));
    await waitFor(() => expect(second.onLogDrink.mock.calls[0]![0]).toBe(250));
  });

  it('US units: 8 fl oz go to Drinks as whole ml', async () => {
    const plain = { ...DRINK, servings: null };
    const { onLogDrink, result } = drinkView({ recipe: plain, units: 'us' });
    await result;
    const dialog = await logServing();
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: '8' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Log to Drinks' }));
    await waitFor(() => expect(onLogDrink.mock.calls[0]![0]).toBe(237));
  });

  it('a serving under 10 ml cannot be logged (AC-2.4)', async () => {
    await drinkView({ recipe: { ...DRINK, servings: 100 } }).result;
    await logServing();
    expect(
      (
        screen.getByRole('button', {
          name: 'Log to Drinks',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('water off: logged as a meal in ml, with the reason (AC-2.3)', async () => {
    const { onLogDrink, onLog, result } = drinkView({ water: false });
    await result;
    await logServing();
    expect(
      screen.getByText('Water tracking is off, so the serving goes to a meal.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Log to / }));
    await waitFor(() => expect(onLog).toHaveBeenCalledOnce());
    expect(onLog.mock.calls[0]![0]).toMatchObject({
      grams: 350,
      unit: 'ml',
      recipeId: 4,
    });
    expect(onLogDrink).not.toHaveBeenCalled();
  });
});
