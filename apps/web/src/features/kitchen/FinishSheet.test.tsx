import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { isStaple, type Cook, type FridgeItem } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FinishSheet } from './FinishSheet';
import { PILAF, PILAF_READY, SHAKE } from './fixtures';
import { planWithPicks } from './WriteOffStep';

afterEach(cleanup);

const DISH = PILAF_READY;

const sheet = async (
  props: Partial<Parameters<typeof FinishSheet>[0]> = {},
) => {
  const spies = {
    onExit: vi.fn(),
    onSave: vi.fn(async () => {}),
    onLog: vi.fn(),
    onKeep: vi.fn(async () => DISH),
    onDiscard: vi.fn(async () => {}),
  };
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <FinishSheet
          open
          recipe={PILAF}
          online
          onClose={() => {}}
          {...spies}
          {...props}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  const keep = await screen.findByRole('switch', { name: 'Keep leftovers' });
  return { ...spies, keep };
};

describe('FinishSheet «Keep leftovers»', () => {
  it('on by default: says what is kept; «Log a serving» keeps, then logs from the dish', async () => {
    const { keep, onKeep, onLog } = await sheet();
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain(
      '≈\u00a06 servings\u00a0· 2,100\u00a0g\u00a0— on Today and in Kitchen; servings are subtracted',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith(DISH.id));
    expect(onKeep).toHaveBeenCalledWith(2100, undefined);
  });

  it('«Save and close»: an edited weight is saved first, the toast undoes the dish', async () => {
    const order: string[] = [];
    const onKeep = vi.fn<(g: number) => Promise<typeof DISH>>(
      async () => (order.push('keep'), DISH),
    );
    const { onDiscard, onExit } = await sheet({
      onSave: vi.fn(async () => void order.push('save')),
      onKeep,
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Cooked weight' }), {
      target: { value: '1800' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
    expect(order).toEqual(['save', 'keep']);
    expect(onKeep).toHaveBeenCalledWith(1800, undefined);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(onDiscard).toHaveBeenCalledWith(DISH.id, undefined);
  });

  it('off: no dish, the buttons are as before', async () => {
    const { keep, onKeep, onLog, onExit } = await sheet();
    fireEvent.click(keep);
    expect(document.body.textContent).toContain(
      'Cooked weight only\u00a0— no leftovers kept',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(onLog).toHaveBeenCalledWith();
    fireEvent.click(screen.getByRole('button', { name: 'Just close' }));
    expect(onExit).toHaveBeenCalledOnce();
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('a failed keep does not log', async () => {
    const { onLog } = await sheet({
      onKeep: vi.fn(async () => {
        throw new Error('500');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(
      await screen.findByText('Couldn’t keep the leftovers. Try again.'),
    ).toBeTruthy();
    expect(onLog).not.toHaveBeenCalled();
  });

  it('offline: the switch is off and disabled with the reason, a serving still logs', async () => {
    const { keep, onKeep, onLog } = await sheet({ online: false });
    expect(keep.getAttribute('aria-checked')).toBe('false');
    expect(keep.hasAttribute('disabled')).toBe(true);
    const reason = screen.getByText(
      'Needs a connection. Once online, tap “Cooked” in the recipe.',
    );
    expect(keep.getAttribute('aria-describedby')).toBe(reason.id);
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    expect(onLog).toHaveBeenCalledWith();
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('on with the weight cleared: the line says what happens, without a number', async () => {
    await sheet();
    fireEvent.change(screen.getByRole('textbox', { name: 'Cooked weight' }), {
      target: { value: '' },
    });
    expect(document.body.textContent).toContain(
      'On Today and in Kitchen; servings are subtracted',
    );
    expect(document.body.textContent).not.toContain('Cooked weight only');
  });

  it('a failed «Undo» on the toast is shown', async () => {
    await sheet({ onDiscard: vi.fn(async () => Promise.reject(new Error())) });
    fireEvent.click(screen.getByRole('button', { name: 'Save and close' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Couldn’t undo. Try again.')).toBeTruthy();
  });

  it('«Cooked» on the card: its title, and what is left from the last time', async () => {
    await sheet({ cooked: true, ready: [{ dish: DISH, leftG: 420 }] });
    expect(screen.getByRole('heading', { name: 'Cooked' })).toBeTruthy();
    // A notice with an icon, not a grey footnote.
    expect(document.querySelector('.banner')!.textContent).toContain(
      '≈\u00a01 serving\u00a0· 420\u00a0g left from the last time (',
    );
  });

  it('a drink recipe: volume, kcal per 100 ml and leftovers in ml', async () => {
    await sheet({
      cooked: true,
      recipe: { ...SHAKE, isDrink: true },
      ready: [{ dish: DISH, leftG: 420 }],
    });
    expect(screen.getByLabelText('Final volume')).toBeTruthy();
    const text = document.body.textContent ?? '';
    expect(text).toContain('kcal per 100\u00a0ml');
    expect(text).toContain(
      '≈\u00a02 servings\u00a0· 700\u00a0ml\u00a0— on Today',
    );
    expect(text).toContain(
      '≈\u00a01 serving\u00a0· 420\u00a0ml left from the last time (',
    );
    expect(text).not.toMatch(/\d\u00a0g\b/);
  });

  it('no handler: no switch (cooking mode as before)', async () => {
    await renderLoaded(
      <I18nProvider>
        <FinishSheet
          open
          recipe={PILAF}
          online
          onClose={() => {}}
          onExit={() => {}}
          onSave={async () => {}}
        />
      </I18nProvider>,
    );
    await screen.findByRole('textbox', { name: 'Cooked weight' });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

const item = (
  id: number,
  name: string,
  qty: number,
  unit: FridgeItem['unit'] = 'g',
): FridgeItem => ({
  id,
  name,
  qty,
  unit,
  pieceG: unit === 'pcs' ? 100 : null,
  per100: null,
  source: 'manual',
  foodId: null,
  barcode: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  deletedAt: null,
});

/** Rice is enough, carrots short, onions in pieces; pork, oil and garlic aren't at home. */
const FRIDGE = [
  item(1, 'Long-grain rice', 1000),
  item(2, 'Carrots', 300),
  item(3, 'Onion', 3, 'pcs'),
  item(4, 'Pork neck', 800),
];
const COOK: Cook = {
  id: 7,
  recipeId: PILAF.id,
  name: PILAF.name,
  times: 1,
  cookedAt: '2026-12-07T08:00:00.000Z',
  undoneAt: null,
  writeoffs: 3,
  by: 'me' as const,
  products: [],
};

const fridgeSheet = async (props: Parameters<typeof sheet>[0] = {}) => {
  const onCook = vi.fn(async () => COOK);
  const onUndoCook = vi.fn(async () => COOK);
  const spies = await sheet({
    fridge: { list: [{ items: FRIDGE }] },
    onCook,
    onUndoCook,
    ...props,
  });
  return { ...spies, onCook, onUndoCook };
};
const openWriteOff = async () => {
  fireEvent.click(
    await screen.findByRole('button', { name: /Use up ingredients/ }),
  );
  return screen.findByRole('button', { name: /^Use up \d+ items?$/ });
};
const row = (name: RegExp) => screen.getByRole('button', { name });
const field = (name: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name });
/** Typing then leaving the field, as a tap on the stepper or a row does. */
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};

describe('FinishSheet «Use up ingredients»', () => {
  it('«you had less»: the full amount goes, the row warns; the kept dish is not touched', async () => {
    const { onCook, onKeep, onDiscard, onUndoCook } = await fridgeSheet();
    expect(document.body.textContent).toContain(
      '3 of 6 at home\u00a0· check and use up',
    );
    const submit = await openWriteOff();
    expect(submit.textContent).toBe('Use up 3 items');
    expect(row(/^Carrots\u00a0· 400/).textContent).toContain(
      'You had less — will be 0 g',
    );
    expect(row(/^Onion\u00a0· 200/).textContent).toContain('1 pc = 100\u00a0g');
    // × 1.5: amounts follow, the plan is sent as is (the server cuts to 0).
    fireEvent.click(screen.getByRole('button', { name: '½ recipe more' }));
    expect(document.body.textContent).toContain('You cooked × 1.5');
    expect(field('Onion, pcs').value).toBe('3');
    fireEvent.click(submit);
    await waitFor(() =>
      expect(onCook).toHaveBeenCalledWith(
        {
          recipeId: PILAF.id,
          times: 1.5,
          writeoffs: [
            { fridgeItemId: 1, qty: 600, unit: 'g' },
            { fridgeItemId: 2, qty: 600, unit: 'g' },
            { fridgeItemId: 3, qty: 3, unit: 'pcs' },
          ],
        },
        undefined,
      ),
    );
    // Back on the first step: «Used up» with Undo; undo leaves the dish alone.
    await screen.findByText('Fridge amounts went down');
    await waitFor(() =>
      expect(document.querySelector('.toast__text')?.textContent).toBe(
        'Used up 3 items',
      ),
    );
    fireEvent.click(document.querySelector('.list-row__action')!);
    await waitFor(() =>
      expect(onUndoCook).toHaveBeenCalledWith(COOK.id, undefined),
    );
    expect(await screen.findByText(/Use up ingredients/)).toBeTruthy();
    expect(onKeep).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('the staples hint shows only with 0 g or staple ingredients', async () => {
    const zero = 'Water, ice, salt, pepper and spices aren’t used up.';
    await fridgeSheet();
    await openWriteOff();
    expect(document.querySelector('.list__footer')?.textContent).toContain(
      zero,
    );
    cleanup();
    await fridgeSheet({
      recipe: {
        ...PILAF,
        ingredients: PILAF.ingredients.filter(
          (i) => i.grams > 0 && !isStaple(i.name),
        ),
      },
    });
    await openWriteOff();
    expect(document.body.textContent).toContain(
      'Tap an item to change it or skip.',
    );
    expect(document.body.textContent).not.toContain(zero);
  });

  it('a changed match goes with its ingredient index, «Don’t use up» drops the row', async () => {
    const { onCook } = await fridgeSheet();
    await openWriteOff();
    fireEvent.click(row(/^Pork shoulder/));
    await screen.findByText('Similar in the fridge');
    fireEvent.click(screen.getByRole('button', { name: /Pork neck/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Carrots/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Don’t use up' }),
    );
    const submit = await screen.findByRole('button', {
      name: 'Use up 3 items',
    });
    expect(row(/^Carrots/).textContent).toContain('skip');
    fireEvent.click(submit);
    await waitFor(() => expect(onCook).toHaveBeenCalled());
    expect(onCook.mock.calls[0]).toEqual([
      {
        recipeId: PILAF.id,
        times: 1,
        writeoffs: [
          { fridgeItemId: 1, qty: 400, unit: 'g' },
          { fridgeItemId: 4, qty: 500, unit: 'g', ingredientIndex: 1 },
          { fridgeItemId: 3, qty: 2, unit: 'pcs' },
        ],
      },
      undefined,
    ]);
  });

  it('items gone meanwhile: says how many were used up and how many were not', async () => {
    const onCook = vi.fn(async () => ({
      ...COOK,
      writeoffs: 2,
      by: 'me' as const,
      products: [],
      items: [
        { fridgeItemId: 1, status: 'done' as const, qty: 400 },
        { fridgeItemId: 2, status: 'gone' as const, qty: 0 },
        { fridgeItemId: 3, status: 'done' as const, qty: 2 },
      ],
    }));
    const { onUndoCook } = await fridgeSheet({ onCook });
    fireEvent.click(await openWriteOff());
    const skipped = '1 item not used up: it was removed or its unit changed';
    await waitFor(() =>
      expect(document.querySelector('.toast__text')?.textContent).toBe(
        `Used up 2 items. ${skipped}`,
      ),
    );
    expect(
      screen.getByText('Carrots: not used up, it was removed'),
    ).toBeTruthy();
    fireEvent.click(document.querySelector('.list-row__action')!);
    await waitFor(() =>
      expect(onUndoCook).toHaveBeenCalledWith(COOK.id, undefined),
    );
  });

  it('nothing used up: the error, no «Undo», the list stays', async () => {
    const onCook = vi.fn(async () => ({
      ...COOK,
      writeoffs: 0,
      by: 'me' as const,
      products: [],
      items: [1, 2, 3].map((fridgeItemId) => ({
        fridgeItemId,
        status: 'gone' as const,
        qty: 0,
      })),
    }));
    await fridgeSheet({ onCook });
    fireEvent.click(await openWriteOff());
    expect(
      await screen.findByText('Couldn’t use up the ingredients. Try again.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use up 3 items' })).toBeTruthy();
  });

  it('undo from the toast; a second tap doesn’t go out', async () => {
    const { onUndoCook } = await fridgeSheet();
    fireEvent.click(await openWriteOff());
    await screen.findByText('Fridge amounts went down');
    const toastUndo = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.toast__action');
      if (!el) throw new Error('no toast');
      return el;
    });
    fireEvent.click(toastUndo);
    fireEvent.click(toastUndo);
    await waitFor(() => expect(onUndoCook).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Fridge amounts went down')).toBeNull();
  });

  it('a failed undo brings the row back to try again', async () => {
    const onUndoCook = vi.fn(async () => {
      throw new Error('offline');
    });
    await fridgeSheet({ onUndoCook });
    fireEvent.click(await openWriteOff());
    await screen.findByText('Fridge amounts went down');
    const undo = () =>
      screen
        .getAllByRole('button', { name: 'Undo' })
        .find((b) => !b.classList.contains('toast__action'))!;
    fireEvent.click(undo());
    await waitFor(() => expect(onUndoCook).toHaveBeenCalledTimes(1));
    await screen.findByText('Fridge amounts went down');
    fireEvent.click(undo());
    await waitFor(() => expect(onUndoCook).toHaveBeenCalledTimes(2));
  });

  it('offline: the row is disabled with the reason', async () => {
    const { onCook } = await fridgeSheet({ online: false });
    const off = await screen.findByText(
      'Needs a connection — do it from the recipe when you’re back online',
    );
    fireEvent.click(off);
    expect(screen.queryByRole('button', { name: /^Use up \d/ })).toBeNull();
    expect(onCook).not.toHaveBeenCalled();
  });

  it('an empty fridge: no «Fridge» group', async () => {
    await fridgeSheet({ fridge: { list: [{ items: [] }] } });
    expect(screen.queryByText(/Use up ingredients/)).toBeNull();
  });

  it('only staples to use up: no «Fridge» group (OCT-992)', async () => {
    await fridgeSheet({
      recipe: {
        ...PILAF,
        ingredients: PILAF.ingredients.filter((i) => isStaple(i.name)),
      },
    });
    expect(screen.queryByText(/Use up ingredients/)).toBeNull();
  });
  it('a typed amount goes out and recounts «you had less»; undo is for that cook', async () => {
    const { onCook, onUndoCook } = await fridgeSheet();
    await openWriteOff();
    const warn = 'You had less — will be 0 g';
    expect(field('Carrots, g').value).toBe('400');
    expect(row(/^Carrots/).textContent).toContain(warn);
    type('Carrots, g', '250');
    expect(row(/^Carrots/).textContent).not.toContain(warn);
    type('Carrots, g', '350');
    expect(row(/^Carrots/).textContent).toContain(warn);
    type('Carrots, g', '250');
    type('Onion, pcs', '1,5');
    fireEvent.click(screen.getByRole('button', { name: 'Use up 3 items' }));
    await waitFor(() =>
      expect(onCook).toHaveBeenCalledWith(
        {
          recipeId: PILAF.id,
          times: 1,
          writeoffs: [
            { fridgeItemId: 1, qty: 400, unit: 'g' },
            { fridgeItemId: 2, qty: 250, unit: 'g' },
            { fridgeItemId: 3, qty: 1.5, unit: 'pcs' },
          ],
        },
        undefined,
      ),
    );
    await screen.findByText('Fridge amounts went down');
    fireEvent.click(document.querySelector('.list-row__action')!);
    await waitFor(() =>
      expect(onUndoCook).toHaveBeenCalledWith(COOK.id, undefined),
    );
  });

  it('empty or 0 shows the error and blocks «Use up», Enter too', async () => {
    const { onCook } = await fridgeSheet();
    const submit = await openWriteOff();
    const error = 'Enter an amount above 0';
    for (const value of ['', '0']) {
      type('Long-grain rice, g', value);
      expect(row(/^Long-grain rice/).textContent).toContain(error);
      expect(field('Long-grain rice, g').getAttribute('aria-invalid')).toBe(
        'true',
      );
      expect(submit.hasAttribute('disabled')).toBe(true);
      fireEvent.submit(document.getElementById('writeoff-form')!);
    }
    type('Long-grain rice, g', '100');
    expect(row(/^Long-grain rice/).textContent).not.toContain(error);
    expect(submit.hasAttribute('disabled')).toBe(false);
    expect(onCook).not.toHaveBeenCalled();
  });

  it('× ½ resets every typed amount, a new match resets its row', async () => {
    await fridgeSheet();
    await openWriteOff();
    type('Carrots, g', '250');
    type('Onion, pcs', '1');
    fireEvent.click(screen.getByRole('button', { name: '½ recipe more' }));
    expect(field('Carrots, g').value).toBe('600');
    expect(field('Onion, pcs').value).toBe('3');
    type('Carrots, g', '250');
    type('Onion, pcs', '1');
    fireEvent.click(row(/^Carrots/));
    fireEvent.click(await screen.findByRole('button', { name: /^Carrots/ }));
    await screen.findByRole('button', { name: /^Use up \d/ });
    expect(field('Carrots, g').value).toBe('600');
    expect(field('Onion, pcs').value).toBe('1');
  });

  it('a pinch the rounding makes 0 is the smallest amount, not an error', () => {
    const rice = PILAF.ingredients.find((i) => i.name === 'Long-grain rice')!;
    const plan = planWithPicks(
      { ingredients: [{ ...rice, grams: 0.3 }] },
      1,
      FRIDGE,
      new Map(),
    );
    expect(plan.invalid).toBe(false);
    expect(plan.writeoffs).toEqual([{ fridgeItemId: 1, qty: 1, unit: 'g' }]);
  });

  it('two rows of one item share what is left of it', () => {
    const eggs = item(5, 'Eggs', 2, 'pcs');
    const ing = (grams: number) => ({
      ...PILAF.ingredients[0]!,
      name: 'Eggs',
      grams,
      fridgeItemId: 5,
    });
    const recipe = { ingredients: [ing(200), ing(100)] };
    const fridge = [...FRIDGE, eggs];
    const base = planWithPicks(recipe, 1, fridge, new Map());
    expect(base.rows.map((r) => [r.item?.id, r.qty, r.less])).toEqual([
      [5, 2, false],
      [5, 1, true],
    ]);
    const picked = planWithPicks(recipe, 1, fridge, new Map([[1, FRIDGE[2]!]]));
    expect(picked.rows.map((r) => r.less)).toEqual([false, false]);
    const edited = planWithPicks(
      recipe,
      1,
      fridge,
      new Map(),
      new Map([[0, 1]]),
    );
    expect(edited.rows.map((r) => r.less)).toEqual([false, false]);
  });
});
