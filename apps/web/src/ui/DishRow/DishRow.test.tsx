import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { DishRow, type DishRowDish } from './DishRow';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const dish: DishRowDish = {
  name: 'Cafe dinner',
  grams: null,
  kcal: 850,
  proteinG: 30,
  fatG: 40,
  carbsG: 90,
  source: 'quick',
};

function renderRow(d: DishRowDish, onDelete?: () => void) {
  const onEdit = vi.fn();
  const { container } = render(
    <I18nProvider>
      <DishRow
        dish={d}
        units="metric"
        onGramsChange={() => {}}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </I18nProvider>,
  );
  return { onEdit, container };
}

describe('DishRow', () => {
  it('quick: a tap anywhere on the row opens the edit form, no weight line', async () => {
    const { onEdit, container } = renderRow(dish);
    fireEvent.click(await screen.findByText(/850/));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.dish-row__weight')).toBeNull();
  });

  it('quick: the pencil opens it once, «Delete» does not open it', async () => {
    const onDelete = vi.fn();
    const { onEdit } = renderRow(dish, onDelete);
    fireEvent.click(await screen.findByRole('button', { name: /Edit/ }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('with grams: a tap on the macros does nothing', async () => {
    const { onEdit } = renderRow({ ...dish, grams: 300, source: 'manual' });
    fireEvent.click(await screen.findByText(/850/));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('a serving from cooked leftovers: «from cooked» instead of «recipe»', async () => {
    renderRow({ ...dish, grams: 350, source: 'recipe', readyDishId: 7 });
    expect(await screen.findByText('from cooked')).toBeTruthy();
    expect(screen.queryByText('recipe')).toBeNull();
    cleanup();
    renderRow({ ...dish, grams: 350, source: 'recipe', readyDishId: null });
    await screen.findByText(/850/);
    expect(screen.queryByText('from cooked')).toBeNull();
    expect(screen.getByText('recipe')).toBeTruthy();
  });
});
