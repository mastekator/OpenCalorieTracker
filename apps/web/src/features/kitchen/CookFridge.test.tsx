import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { Cook, CookInput, FridgeItem } from '@oct/shared';
import { ApiError } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { ToastProvider } from '../../ui/Toast/Toast';
import { FinishSheet } from './FinishSheet';
import { FRIDGE_PILAF, PILAF } from './fixtures';
import type { CookFridge, CookFridges } from './useChosenFridge';

const HOUR = 60 * 60 * 1000;
const [RICE, CARROTS, ONION] = FRIDGE_PILAF as [
  FridgeItem,
  FridgeItem,
  FridgeItem,
];
const THEIRS = [RICE, CARROTS, ONION];
const ANNA: CookFridge = { person: 1, name: 'Anna', items: THEIRS };
const COOK: Cook = {
  id: 7,
  recipeId: PILAF.id,
  name: PILAF.name,
  times: 1,
  cookedAt: new Date().toISOString(),
  undoneAt: null,
  writeoffs: 3,
  by: 'me',
  products: [],
};
const ago = (ms: number, more: Partial<Cook> = {}): Cook => ({
  ...COOK,
  cookedAt: new Date(Date.now() - ms).toISOString(),
  ...more,
});

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

/** Each item of the request as asked, `more` on top. */
const answer = (input: CookInput, more: Partial<Cook> = {}): Cook => ({
  ...COOK,
  items: input.writeoffs.map((w) => ({
    fridgeItemId: w.fridgeItemId,
    status: 'done',
    qty: w.qty,
  })),
  ...more,
});

const show = async ({
  onCook = vi.fn(async (input: CookInput) => answer(input)),
  online = true,
  ...fridge
}: Partial<CookFridges> & {
  onCook?: ReturnType<
    typeof vi.fn<(i: CookInput, p?: number) => Promise<Cook>>
  >;
  online?: boolean;
} = {}) => {
  const onChoose = vi.fn();
  const onUndoCook = vi.fn(async () => {});
  const ui = (over: Partial<CookFridges> = {}, on = online) => (
    <I18nProvider>
      <ToastProvider>
        <FinishSheet
          open
          recipe={PILAF}
          online={on}
          onClose={() => {}}
          onExit={() => {}}
          onSave={async () => {}}
          fridge={{
            list: [{ items: [] }, ANNA],
            person: 1,
            names: new Map([[1, 'Anna']]),
            onChoose,
            ...fridge,
            ...over,
          }}
          onCook={onCook}
          onUndoCook={onUndoCook}
        />
      </ToastProvider>
    </I18nProvider>
  );
  const view = render(ui());
  await act(() => loadDict('en'));
  return {
    onCook,
    onChoose,
    onUndoCook,
    again: (over?: Partial<CookFridges>, on?: boolean) =>
      view.rerender(ui(over, on)),
  };
};
const open = async () =>
  fireEvent.click(
    await screen.findByRole('button', { name: /Use up ingredients/ }),
  );
const submit = (n = 3) =>
  screen.findByRole<HTMLButtonElement>('button', {
    name: `Use up ${n} item${n === 1 ? '' : 's'}`,
  });
const field = (name: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
const CHANGED = 'The fridge has changed, check the list.';
const FAILED = 'Couldn’t use up the ingredients. Try again.';

describe('whose fridge (AC-C.3)', () => {
  it('nobody shares: no row, the own one is used', async () => {
    const { onCook } = await show({
      list: [{ items: THEIRS }],
      person: undefined,
    });
    await open();
    expect(screen.queryByRole('button', { name: /^Fridge/ })).toBeNull();
    fireEvent.click(await submit());
    await waitFor(() => expect(onCook).toHaveBeenCalledOnce());
    expect(onCook.mock.calls[0]![1]).toBeUndefined();
  });

  it('the chosen one is empty, the other is not: the step opens and the choice is everywhere', async () => {
    const { onCook, onChoose, onUndoCook } = await show({ person: undefined });
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Fridge\s*Mine/ }));
    const anna = await screen.findByRole('radio', { name: /^Anna/ });
    expect(anna.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(anna);
    expect(onChoose).toHaveBeenCalledWith(1);
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Anna'),
    );
    fireEvent.click(await submit());
    await waitFor(() => expect(onCook).toHaveBeenCalledOnce());
    expect(onCook.mock.calls[0]![1]).toBe(1);
    await screen.findByText('Fridge amounts went down');
    fireEvent.click(document.querySelector('.list-row__action')!);
    expect(onUndoCook).toHaveBeenCalledWith(COOK.id, 1);
  });

  it('another fridge drops the matches and typed amounts, the same one keeps them', async () => {
    await show({ list: [{ items: THEIRS }, ANNA] });
    await open();
    type('Carrots, g', '250');
    const pick = async (from: RegExp, to: RegExp) => {
      fireEvent.click(screen.getByRole('button', { name: from }));
      fireEvent.click(await screen.findByRole('radio', { name: to }));
      await submit();
    };
    await pick(/^Fridge\s*Anna/, /^Anna/);
    expect(field('Carrots, g').value).toBe('250');
    await pick(/^Fridge\s*Anna/, /^Mine/);
    expect(field('Carrots, g').value).toBe('400');
  });

  it('closed meanwhile: a message, what was typed stays and never goes to the own one', async () => {
    const onCook = vi.fn(async () => {
      throw new ApiError(404, 'not_found');
    });
    const { again } = await show({
      onCook,
      list: [{ items: THEIRS }, ANNA],
    });
    await open();
    type('Carrots, g', '250');
    fireEvent.click(await submit());
    await screen.findByText(/no longer open to you/);
    again({ list: [{ items: THEIRS }], person: undefined });
    expect(field('Carrots, g').value).toBe('250');
    expect(screen.getByRole('button', { name: /^Fridge\s*Anna/ })).toBeTruthy();
    fireEvent.click(await submit());
    await waitFor(() => expect(onCook).toHaveBeenCalledTimes(2));
    expect(onCook.mock.calls.map((c: unknown[]) => c[1])).toEqual([1, 1]);
  });

  it('offline: disabled with the reason, nothing goes out', async () => {
    const { onCook, again } = await show();
    await open();
    again({}, false);
    expect((await submit()).disabled).toBe(true);
    expect(screen.getByText(/^Needs a connection/)).toBeTruthy();
    fireEvent.submit(document.getElementById('writeoff-form')!);
    expect(onCook).not.toHaveBeenCalled();
  });
});

describe('the fridge changed while the list was open', () => {
  it('removed, another unit and less: checked once more, then the rest goes out', async () => {
    const now = [
      { ...RICE, qty: 100 },
      { ...ONION, unit: 'g' as const, qty: 500 },
    ];
    const { onCook } = await show({ refresh: async () => now });
    await open();
    fireEvent.click(await submit());
    const banner = await screen.findByText(CHANGED);
    expect(onCook).not.toHaveBeenCalled();
    expect(document.activeElement?.contains(banner)).toBe(true);
    const row = (name: RegExp) =>
      screen.getByRole('button', { name }).textContent;
    expect(row(/^Long-grain rice/)).toContain('You had less');
    expect(row(/^Carrots/)).toContain('Already removed from the fridge');
    expect(row(/^Carrots/)).toContain('skip');
    expect(row(/^Onion/)).toContain('Now in grams: enter how many');
    expect(field('Onion, g').value).toBe('');
    // × ½ does not fill the unit's amount in either (E-9).
    fireEvent.click(screen.getByRole('button', { name: '½ recipe more' }));
    fireEvent.click(screen.getByRole('button', { name: '½ recipe less' }));
    expect(field('Onion, g').value).toBe('');
    // The onion waits, the rice does not; a cleared amount is an error as before.
    expect(field('Onion, g').placeholder).toBe('—');
    expect(field('Onion, g').getAttribute('aria-invalid')).toBeNull();
    expect((await submit(1)).disabled).toBe(false);
    type('Onion, g', '180');
    type('Onion, g', '');
    expect(field('Onion, g').getAttribute('aria-invalid')).toBe('true');
    expect((await submit(1)).disabled).toBe(true);
    type('Onion, g', '180');
    fireEvent.click(await submit(2));
    await waitFor(() => expect(onCook).toHaveBeenCalledOnce());
    expect(onCook.mock.calls[0]![0].writeoffs).toEqual([
      { fridgeItemId: 1, qty: 400, unit: 'g' },
      { fridgeItemId: 3, qty: 180, unit: 'g' },
    ]);
  });

  it('no amount in the new unit: the rest goes out, the result names it', async () => {
    const onion = { ...ONION, unit: 'g' as const, qty: 500 };
    const refresh = vi
      .fn<() => Promise<FridgeItem[]>>()
      .mockResolvedValueOnce([RICE, CARROTS, onion])
      // Another change while the onion waits: it still does.
      .mockResolvedValue([RICE, onion]);
    const { onCook } = await show({ refresh });
    await open();
    fireEvent.click(await submit());
    await screen.findByText(CHANGED);
    fireEvent.click(await submit(2));
    await screen.findByText('Already removed from the fridge');
    expect(onCook).not.toHaveBeenCalled();
    expect(field('Onion, g').value).toBe('');
    expect(screen.getByText('Now in grams: enter how many')).toBeTruthy();
    fireEvent.click(await submit(1));
    await screen.findByText('Onion: not used up, no amount entered');
    expect(onCook.mock.calls[0]![0].writeoffs).toEqual([
      { fridgeItemId: 1, qty: 400, unit: 'g' },
    ]);
  });

  it.each<[string, () => Promise<FridgeItem[]>]>([
    ['the fridge could not be read', () => Promise.reject(new Error('x'))],
    [
      'only what does not matter changed',
      async () => [
        { ...RICE, qty: 900 },
        { ...CARROTS, qty: 100 },
        ONION,
        { ...RICE, id: 99, name: 'Pork shoulder' },
      ],
    ],
  ])('%s: used up at once', async (_, refresh) => {
    const { onCook } = await show({ refresh });
    await open();
    fireEvent.click(await submit());
    await screen.findByText('Fridge amounts went down');
    expect(onCook.mock.calls[0]![0].writeoffs).toHaveLength(3);
    expect(screen.queryByText(CHANGED)).toBeNull();
  });

  it('changed between the reading and the request: says what came out per item', async () => {
    const onCook = vi.fn(async (input: CookInput) =>
      answer(input, {
        items: [
          { fridgeItemId: 1, status: 'done', qty: 150 },
          { fridgeItemId: 2, status: 'gone', qty: 0 },
          { fridgeItemId: 3, status: 'unit_changed', qty: 0 },
        ],
      }),
    );
    await show({ onCook });
    await open();
    fireEvent.click(await submit());
    await screen.findByText(
      'Long-grain rice: used up 150\u00a0g, there was no more',
      { normalizer: (s) => s },
    );
    expect(
      screen.getByText('Carrots: not used up, it was removed'),
    ).toBeTruthy();
    expect(
      screen.getByText(/^Onion: not used up, its unit changed/),
    ).toBeTruthy();
  });

  it('nothing could be used up: the new list to check', async () => {
    const refresh = vi
      .fn<() => Promise<FridgeItem[]>>()
      .mockResolvedValueOnce(THEIRS)
      .mockResolvedValue([ONION]);
    const onCook = vi.fn(async (input: CookInput) =>
      answer(input, {
        items: input.writeoffs.map((w) => ({
          fridgeItemId: w.fridgeItemId,
          status: 'gone',
          qty: 0,
        })),
      }),
    );
    await show({ refresh, onCook });
    await open();
    fireEvent.click(await submit());
    await screen.findByText(CHANGED);
    expect(await submit(1)).toBeTruthy();
  });

  it('a lost answer: the same request again, whatever the fridge is by now', async () => {
    const refresh = vi
      .fn<() => Promise<FridgeItem[]>>()
      .mockResolvedValueOnce(THEIRS)
      .mockResolvedValue([]);
    const onCook = vi
      .fn(async (input: CookInput) => answer(input))
      .mockRejectedValueOnce(new ApiError(0, 'network'));
    const { again } = await show({ refresh, onCook });
    await open();
    type('Carrots, g', '250');
    fireEvent.click(await submit());
    await screen.findByText(FAILED);
    expect(field('Carrots, g').value).toBe('250');
    // The write-off was done, and a sync brought what is left.
    again({ list: [{ items: [] }, { ...ANNA, items: [ONION] }] });
    fireEvent.click(await submit());
    await screen.findByText('Fridge amounts went down');
    expect(onCook.mock.calls[1]).toEqual(onCook.mock.calls[0]);
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe('already used up (AC-C.18)', () => {
  it.each<[string, Cook, RegExp | null]>([
    ['by another person', ago(2.9 * HOUR, { by: 1 }), /used up: Anna, .* at /],
    ['by the user', ago(HOUR), /used up: you, /],
    ['by someone unknown', ago(HOUR, { by: null }), /used up (to|yester)day/],
    ['over 3 hours ago', ago(3.1 * HOUR), null],
    ['undone', ago(HOUR, { undoneAt: COOK.cookedAt }), null],
    ['another recipe', ago(HOUR, { recipeId: 999 }), null],
  ])('%s', async (_, cook, text) => {
    const cooks = vi.fn(async () => [cook]);
    const { onCook } = await show({ cooks });
    await open();
    await act(async () => {});
    expect(cooks).toHaveBeenCalledWith(1);
    if (text) expect(await screen.findByText(text)).toBeTruthy();
    else expect(screen.queryByText(/already used up/)).toBeNull();
    fireEvent.click(await submit());
    await waitFor(() => expect(onCook).toHaveBeenCalledOnce());
  });

  it('the history did not load: no warning, it can be used up', async () => {
    const { onCook } = await show({
      cooks: () => Promise.reject(new Error('x')),
    });
    await open();
    await act(async () => {});
    expect(screen.queryByText(/already used up/)).toBeNull();
    fireEvent.click(await submit());
    await waitFor(() => expect(onCook).toHaveBeenCalledOnce());
  });
});
