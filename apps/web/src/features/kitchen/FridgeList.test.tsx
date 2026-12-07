import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { FRIDGE } from './fixtures';
import { FridgeList } from './FridgeList';

afterEach(cleanup);

const show = async (online = true, items = FRIDGE, syncedAt?: number) => {
  const props = {
    onAdd: vi.fn(),
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    onHistory: vi.fn(),
  };
  await renderLoaded(
    <I18nProvider>
      <FridgeList
        items={items}
        online={online}
        syncedAt={syncedAt}
        {...props}
      />
    </I18nProvider>,
  );
  return props;
};
const row = (name: RegExp) => screen.getByRole('button', { name });

describe('FridgeList (OCT-791 B–D)', () => {
  it('groups «At home» and «Ran out», six rows then «N more items»', async () => {
    await show();
    expect(screen.getByText('At home · 9')).toBeTruthy();
    expect(screen.getByText('Ran out · reminder to buy')).toBeTruthy();
    expect(screen.queryByText('Cottage cheese 5%')).toBeNull();
    fireEvent.click(screen.getByText('3 more items'));
    expect(screen.getByText('Cottage cheese 5%')).toBeTruthy();
    expect(row(/^Chicken breast, 600\sg, 113 kcal per 100 g$/)).toBeTruthy();
    expect(row(/^Butter, 0\sg, 748 kcal per 100 g, ran out$/)).toBeTruthy();
  });

  it('a row opens the item; «⋯» → «Delete item» deletes it', async () => {
    const { onOpen, onDelete } = await show();
    fireEvent.click(row(/^Eggs, 6\spcs/));
    expect(onOpen).toHaveBeenCalledWith(FRIDGE[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Actions: Eggs' }));
    fireEvent.click(await screen.findByText('Delete item'));
    expect(onDelete).toHaveBeenCalledWith(FRIDGE[1]);
  });

  it('empty: «Add an item» and the note that the fridge is not the diary', async () => {
    const { onAdd } = await show(true, []);
    expect(screen.getByText('Your fridge is empty')).toBeTruthy();
    expect(
      screen.getByText('The fridge doesn’t affect your diary or target.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add an item' }));
    expect(onAdd).toHaveBeenCalled();
  });

  it('offline: from the cache, rows don’t open, no delete, the reason shown', async () => {
    const { onOpen } = await show(false);
    expect(
      screen.getByText('Offline · editing when you’re back online'),
    ).toBeTruthy();
    const chicken = row(/^Chicken breast/);
    expect(chicken.getAttribute('aria-disabled')).toBe('true');
    // Not greyed like «Ran out»: the offline modifier keeps its colours (OCT-872).
    const wrap = chicken.closest('.fridge-row')!;
    expect(wrap.classList.contains('fridge-row--offline')).toBe(true);
    expect(wrap.classList.contains('fridge-row--out')).toBe(false);
    fireEvent.click(chicken);
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Actions:/ })).toBeNull();
  });

  it('offline: the banner says when the copy was synced (OCT-872)', async () => {
    const at = new Date();
    at.setHours(12, 40, 0, 0);
    await show(false, FRIDGE, at.getTime());
    expect(
      screen.getByText(
        'Offline · fridge as of 12:40 PM, editing when you’re back online',
      ),
    ).toBeTruthy();
  });

  it('offline and empty: «Add an item» is disabled', async () => {
    await show(false, []);
    expect(
      (screen.getByRole('button', { name: 'Add an item' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('«Cooking, last 7 days» opens the history; offline it is inactive', async () => {
    const { onHistory } = await show();
    fireEvent.click(screen.getByText('Cooking, last 7 days'));
    expect(onHistory).toHaveBeenCalledTimes(1);
    cleanup();
    const off = await show(false);
    const row = screen
      .getByText('Cooking, last 7 days')
      .closest('[aria-disabled]');
    expect(row?.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByText('Cooking, last 7 days'));
    expect(off.onHistory).not.toHaveBeenCalled();
  });
});
