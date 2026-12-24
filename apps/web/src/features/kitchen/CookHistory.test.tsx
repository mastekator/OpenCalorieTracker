import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CookHistory } from './CookHistory';
import { COOKS } from './fixtures';

afterEach(cleanup);

const show = async (
  load = vi.fn().mockResolvedValue(COOKS),
  onUndo = vi.fn().mockImplementation(async (id: number) => ({
    ...COOKS.find((c) => c.id === id)!,
    undoneAt: '2026-12-07T08:00:00.000Z',
  })),
) => {
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <CookHistory open onClose={vi.fn()} load={load} onUndo={onUndo} />
      </ToastProvider>
    </I18nProvider>,
  );
  return { load, onUndo };
};

describe('CookHistory (OCT-791 M)', () => {
  it('lists the last 7 days with the E-11.4 note', async () => {
    await show();
    expect(await screen.findByText('Chicken pilaf')).toBeTruthy();
    expect(screen.getByText(/^× 1\.5 · .* · 5 items$/)).toBeTruthy();
    // An undone cook is greyed as a whole, the name too (OCT-872).
    expect(screen.getByText('Cheese omelette').className).toBe(
      'fridge-history__undone',
    );
    expect(screen.getByText('Chicken pilaf').className).not.toBe(
      'fridge-history__undone',
    );
    expect(screen.getByText('Undone')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    expect(
      screen.getByText(/If you skipped using up — adjust the fridge amounts/),
    ).toBeTruthy();
  });

  it('a cook of a recipe the user cannot see has no name', async () => {
    await show(vi.fn().mockResolvedValue([{ ...COOKS[0]!, name: null }]));
    expect(await screen.findByText('Cooking')).toBeTruthy();
  });

  it('«Undo» goes out without a confirmation and the row becomes «Undone»', async () => {
    const { onUndo } = await show();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledWith(COOKS[0]!.id);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(),
    );
    expect(screen.getAllByText('Undone')).toHaveLength(2);
  });

  it('another person’s fridge: whose, who cooked, what was used up; «Undo» only for the own ones', async () => {
    const theirs = {
      ...COOKS[0]!,
      id: 20,
      by: 1 as const,
      name: null,
      products: [
        { name: 'Rice', qty: 400, unit: 'g' as const },
        { name: 'Onion', qty: 2, unit: 'pcs' as const },
      ],
    };
    const load = vi
      .fn()
      .mockResolvedValue([
        COOKS[0]!,
        theirs,
        { ...theirs, id: 21, by: null, products: [] },
      ]);
    const onUndo = vi.fn().mockRejectedValue(new ApiError(404, 'not_found'));
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <CookHistory
            open
            onClose={vi.fn()}
            whose="Anna"
            names={new Map([[1, 'Boris']])}
            load={load}
            onUndo={onUndo}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    expect(await screen.findByText('Fridge: Anna')).toBeTruthy();
    expect(await screen.findAllByText('Cooking')).toHaveLength(2);
    expect(screen.getAllByText('Cooked by:')).toHaveLength(1);
    expect(screen.getByText('Boris')).toBeTruthy();
    expect(document.body.textContent).toContain(
      'Rice\u00a0400\u00a0g, Onion\u00a02\u00a0pcs',
    );
    expect(screen.getByText(/only your own cooking/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/no longer open to you/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('expired undo: a toast and a reload', async () => {
    const { load } = await show(
      undefined,
      vi.fn().mockRejectedValue(new ApiError(409, 'cook_undo_expired')),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText('Cooking can only be undone within 7 days'),
    ).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a failed load offers a retry', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x'));
    load.mockResolvedValue([]);
    await show(load);
    fireEvent.click(await screen.findByText('Try again'));
    expect(
      await screen.findByText('Nothing used up in the last 7 days'),
    ).toBeTruthy();
  });
});
