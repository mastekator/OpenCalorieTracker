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
