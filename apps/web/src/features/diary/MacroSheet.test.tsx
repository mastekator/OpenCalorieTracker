import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { MacroSheet } from './MacroSheet';
import {
  LATTE,
  quick,
  SIX_SOURCES,
  sourceDrink,
  sourceMeal,
  SOURCES_DAY,
} from './sources.fixtures';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

async function show(over: Partial<ComponentProps<typeof MacroSheet>> = {}) {
  const onMeal = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <MacroSheet
        macro="fat"
        onClose={vi.fn()}
        day={null}
        meals={SOURCES_DAY}
        drinks={[LATTE]}
        norm={null}
        units="metric"
        onMeal={onMeal}
        onDrink={vi.fn()}
        {...over}
      />
    </I18nProvider>,
  );
  return { onMeal, sheet: screen.getByRole('dialog') };
}
const rows = (sheet: HTMLElement) =>
  within(sheet)
    .getAllByRole('listitem')
    .map((li) => li.textContent!.replaceAll('\u00a0', ' '));

it('five rows, then the rest without a button; a part names its dish', async () => {
  const { sheet, onMeal } = await show();
  expect(rows(sheet)).toHaveLength(6);
  expect(rows(sheet)[0]).toContain(
    'Beef pattyPart of “Beef burger”Lunch · 120 g',
  );
  expect(rows(sheet)[5]).toContain('Everything else5 more sources28 g27%');
  expect(within(sheet).queryByRole('button', { name: /^Everything/ })).toBe(
    null,
  );
  expect(sheet.textContent).toContain('1 entry has no protein, fat or carbs.');
  fireEvent.click(within(sheet).getByRole('button', { name: /^Beef patty/ }));
  expect(onMeal).toHaveBeenCalledWith(SOURCES_DAY[1], 'l:0:Beef patty');
});

it('six sources are all listed, the smallest as «< 1»', async () => {
  const { sheet } = await show({ meals: SIX_SOURCES, day: '2026-12-31' });
  expect(within(sheet).getByText('Fat on Dec 31')).toBeTruthy();
  expect(rows(sheet)).toHaveLength(6);
  expect(rows(sheet)[5]).toContain('< 1 g< 1%');
});

it.each([
  ['no entries', [], [], 'No entries yet'],
  [
    'quick entries only',
    [sourceMeal('a', 'lunch', [quick('Cafe', 700)])],
    [],
    'No protein, fat or carbs yet',
  ],
  [
    'no fat',
    [sourceMeal('a', 'lunch', [quick('Cafe', 700)])],
    [sourceDrink('Tea', 300, 40, [0, 0, 10])],
    'No fat in this day’s entries1 entry has no protein, fat or carbs.',
  ],
])('%s: says so instead of a list', async (_, meals, drinks, text) => {
  const { sheet } = await show({ meals, drinks });
  expect(sheet.textContent).toContain(`0\u00a0g`);
  expect(sheet.textContent).toContain(text);
  expect(within(sheet).queryByRole('list')).toBeNull();
});
