import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { FridgeItem, RecognizedIngredient } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FRIDGE } from './fixtures';
import { KitchenView, type FridgeData } from './KitchenScreen';

// jsdom has no canvas: the photo is taken as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

const per100 = { kcal: 52, proteinG: 2.9, fatG: 2.5, carbsG: 4.7 };
const found = (
  name: string,
  grams: number,
  over: Partial<RecognizedIngredient> = {},
): RecognizedIngredient => ({
  name,
  grams,
  kcal: (per100.kcal * grams) / 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  per100,
  weight: 'package',
  source: 'ai',
  ...over,
});
const MILK = FRIDGE[2]!;
// Pieces without a piece weight: the photo's grams don't convert (ADR-0055 §2).
const EGGS: FridgeItem = { ...FRIDGE[1]!, qty: 4, pieceG: null };

let recognize: () => Response | Promise<Response>;
beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  history.replaceState({ kitchenTab: 'fridge' }, '', '/kitchen');
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
  vi.stubGlobal('fetch', async (req: Request | string) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url.endsWith('/api/photos')) return Response.json({ photoId: 'p1' });
    if (url.includes('mode=ingredients')) return recognize();
    throw new Error(`unexpected ${url}`);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/kitchen');
});

const show = async (ai: boolean, fridge: Partial<FridgeData> = {}) => {
  const data: FridgeData = {
    items: [MILK, EGGS],
    online: true,
    units: 'metric',
    search: async () => [],
    onSave: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue(undefined),
    onAddMany: vi.fn().mockResolvedValue(undefined),
    ...fridge,
  };
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <KitchenView recipes={[]} ai={ai} fridge={data} />
      </ToastProvider>
    </I18nProvider>,
  );
  return data;
};
const shoot = () =>
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
  });

describe('Photograph the groceries (OCT-829)', () => {
  it('empty fridge: the button only with AI, greyed offline', async () => {
    await show(false, { items: [] });
    expect(screen.queryByText('Photograph the groceries')).toBeNull();
    cleanup();
    await show(true, { items: [], online: false });
    const button = screen.getByRole('button', {
      name: 'Photograph the groceries',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('matches add up, pieces are typed, a skipped row goes nowhere', async () => {
    recognize = () =>
      Response.json({
        items: [
          found('Milk 2.5%', 930, { unit: 'ml' }),
          found('Eggs', 165, { weight: 'estimate', pieces: 3 }),
          found('Tomatoes', 500),
          found('Bread', 400),
        ],
      });
    const data = await show(true);
    shoot();
    expect(await screen.findByText(/^At home 1,000 → 1,930\sml$/)).toBeTruthy();
    expect(screen.getByText(/^At home 4 → 7\spcs$/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Eggs, pcs' })).toMatchObject({
      value: '3',
    });

    fireEvent.click(screen.getByRole('button', { name: /^Bread/ }));
    expect(screen.getByText('not adding — tap to bring it back')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Eggs, pcs' }), {
      target: { value: '' },
    });
    // Empty amount (OCT-849): what is at home, without the sum.
    expect(screen.getByText(/^At home 4\spcs$/)).toBeTruthy();
    const milk = screen.getByRole('textbox', { name: /^Milk 2\.5%/ });
    fireEvent.change(milk, { target: { value: '' } });
    expect(screen.getByText(/^At home 1,000\sml$/)).toBeTruthy();
    fireEvent.change(milk, { target: { value: '930' } });
    const add = () => screen.getByRole('button', { name: /^Add \d items$/ });
    // Empty «pcs» does not grey the button out: the hint and focus on the field, nothing sent (OCT-873).
    expect(screen.queryByText('Enter how many pieces')).toBeNull();
    expect((add() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(add());
    const eggs = screen.getByRole('textbox', { name: 'Eggs, pcs' });
    expect(document.activeElement).toBe(eggs);
    expect(eggs.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter how many pieces')).toBeTruthy();
    expect(data.onAddMany).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Eggs, pcs' }), {
      target: { value: '10' },
    });
    fireEvent.click(add());

    await waitFor(() => expect(data.onAddMany).toHaveBeenCalled());
    const [creates, adds] = vi.mocked(data.onAddMany).mock.calls[0]!;
    expect(creates).toEqual([
      expect.objectContaining({ name: 'Tomatoes', qty: 500, unit: 'g' }),
    ]);
    expect(adds).toEqual([
      { id: MILK.id, qty: 930 },
      { id: EGGS.id, qty: 10 },
    ]);
    expect(await screen.findByText('Added 3 items')).toBeTruthy();
  });

  it('one product opens its form with the amount in the field (OCT-1056)', async () => {
    recognize = () => Response.json({ items: [found('Tomatoes', 500)] });
    await show(true);
    shoot();
    expect(await screen.findByDisplayValue('Tomatoes')).toBeTruthy();
    expect(screen.getByDisplayValue('500')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add 1 item' })).toBeNull();
  });

  it('a failed save says so (ADR-0055 §4)', async () => {
    recognize = () =>
      Response.json({
        items: [found('Tomatoes', 500), found('Cucumbers', 300)],
      });
    await show(true, { onAddMany: vi.fn().mockRejectedValue(new Error('x')) });
    shoot();
    fireEvent.click(await screen.findByRole('button', { name: 'Add 2 items' }));
    expect(
      await screen.findByText(
        'Not everything was added. Check the list and try again.',
      ),
    ).toBeTruthy();
  });
});
