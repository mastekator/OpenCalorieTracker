import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReportMeal } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { DishesCard } from './DishesCard';
import { dishesOf, dishMealsOf, MONTH_DISH_MEALS } from './fixtures';

afterEach(cleanup);

const card = async (meals: readonly ReportMeal[], onOpenDay = vi.fn()) => {
  await renderLoaded(
    <I18nProvider>
      <DishesCard
        dishes={dishesOf(meals)}
        mode="month"
        meals={meals}
        onOpenDay={onOpenDay}
      />
    </I18nProvider>,
  );
  return screen.getByRole('region', { name: 'Dishes in the period' });
};

describe('DishesCard (OCT-153 2.9, 2.10)', () => {
  it('a month: favorite, three frequent, «Show all\u00a0· 10», most kcal', async () => {
    const el = await card(MONTH_DISH_MEALS);
    expect(
      within(el).getByRole('button', { name: /Favorite\s*Oatmeal with milk/ }),
    ).toBeTruthy();
    expect(el.textContent).toContain(
      '18 times\u00a0· 290 kcal per serving\u00a0· 116\u00a0kcal/100\u00a0g',
    );
    expect(screen.queryByText('Greek salad')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all\u00a0· 10' }));
    expect(screen.getByText('Greek salad')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Most kcal' })).toBeTruthy();
    expect(el.textContent).toContain('energy density');
  });

  it('no dish 3 times: no favorite', async () => {
    const el = await card(
      dishMealsOf([
        ['Oatmeal with milk', 2, 290, 250, 'breakfast'],
        ['Borscht', 2, 240, 500, 'lunch'],
      ]),
    );
    expect(el.textContent).not.toContain('Favorite');
    expect(screen.getByRole('heading', { name: 'Most kcal' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('fewer than 2 repeated dishes: only «Frequent» (E-2.4)', async () => {
    const el = await card(
      dishMealsOf([
        ['Pasta carbonara', 2, 780, 370, 'dinner'],
        ['Caesar salad', 1, 420, 230, 'dinner'],
      ]),
    );
    expect(screen.getByRole('heading', { name: 'Frequent' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Most kcal' })).toBeNull();
    expect(el.textContent).not.toContain('Favorite');
  });

  it('without grams: no density', async () => {
    const el = await card(
      dishMealsOf([['Canteen lunch', 2, 650, null, 'lunch']]),
    );
    expect(el.textContent).toContain('2 times\u00a0· 650 kcal per serving');
    expect(el.textContent).not.toContain('kcal/100');
  });

  it('nothing eaten: no card', async () => {
    await renderLoaded(
      <I18nProvider>
        <DishesCard
          dishes={dishesOf([])}
          mode="month"
          meals={[]}
          onOpenDay={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('a dish opens its sheet; a day opens the diary', async () => {
    const onOpenDay = vi.fn();
    await card(MONTH_DISH_MEALS, onOpenDay);
    fireEvent.click(
      screen.getAllByRole('button', { name: /Pasta carbonara/ })[0]!,
    );
    const sheet = await screen.findByRole('dialog', {
      name: 'Pasta carbonara',
    });
    expect(sheet.textContent).toContain('3,120');
    expect(sheet.textContent).toContain('211\u00a0kcal/100\u00a0g');
    const days = within(sheet).getAllByRole('button', { name: /Dinner/ });
    expect(days).toHaveLength(4);
    expect(days[0]!.textContent).toContain('Mon, Oct 5\u00a0· Dinner');
    fireEvent.click(days[0]!);
    expect(onOpenDay).toHaveBeenCalledWith('2026-10-05');
  });
});
