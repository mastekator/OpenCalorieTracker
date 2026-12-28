import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import {
  BY_WEIGHT,
  dishesOf,
  DRINKS,
  EMPTY,
  MONTH_DISH_MEALS,
  NO_NORM,
  OCTOBER,
  SKEWED,
  WEIGHT_GAP,
} from './fixtures';
import { ReportDraftView } from './ReportScreen';
import { ReportNumbers } from './ReportNumbers';

afterEach(cleanup);

const numbers = (data: typeof OCTOBER, onOpenDay = vi.fn()) =>
  renderLoaded(
    <I18nProvider>
      <ReportNumbers
        data={data}
        mode="month"
        units="metric"
        onOpenDay={onOpenDay}
      />
    </I18nProvider>,
  );

describe('ReportNumbers', () => {
  it('marks a preliminary weight change in its row (ADR-0085)', async () => {
    const { data } = WEIGHT_GAP.preliminary;
    await renderLoaded(
      <I18nProvider>
        <ReportNumbers
          data={data}
          mode="week"
          units="metric"
          onOpenDay={vi.fn()}
          weight={<p />}
        />
      </I18nProvider>,
    );
    expect(screen.getByText(/^−0\.\d\skg, preliminary$/)).toBeTruthy();
  });

  it('has a row for the kcal of drinks, none without them (ADR-0086)', async () => {
    const { container } = await numbers(DRINKS);
    const rows = [
      ...container.querySelectorAll('[data-section="meals"] .list__rows > *'),
    ].map((r) => r.textContent!);
    expect(rows).toHaveLength(5);
    // 540 kcal over the 6 days with meals: the juice of the day without meals is not here.
    expect(rows[4]).toMatch(/Drinks.*90\s*kcal\s·\s4%/);
    const shares = rows.map((r) => Number(/(\d+)%/.exec(r)![1]));
    expect(shares.reduce((a, b) => a + b)).toBe(100);
    cleanup();
    await numbers(OCTOBER);
    expect(screen.queryByText('Drinks')).toBeNull();
  });

  it('marks a macro off the target share in words', async () => {
    await numbers(SKEWED);
    expect(
      SKEWED.findings
        .filter((f) => f.id.startsWith('macro.') && f.kind === 'improve')
        .map((f) => f.id),
    ).toEqual(expect.arrayContaining(['macro.protein', 'macro.fat']));
    expect(screen.getAllByText('below target')).toHaveLength(1);
    expect(screen.getAllByText('above target')).toHaveLength(1);
  });

  it('shows calories and folds the days above the norm', async () => {
    const onOpenDay = vi.fn();
    await numbers(OCTOBER, onOpenDay);
    const above = OCTOBER.days.filter((d) => d.state === 'above');
    expect(above.length).toBeGreaterThan(6);
    expect(screen.getByText('Daily average')).toBeTruthy();
    const more = screen.getByRole('button', {
      name: `${above.length - 6} more days`,
    });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText('Breakfast')).toBeTruthy();
    expect(screen.getByText(/Late snacks \(00:00–03:59\): once/)).toBeTruthy();
    fireEvent.click(more);
    expect(screen.queryByRole('button', { name: /more day/ })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /\+\d/ })[0]!);
    expect(onOpenDay).toHaveBeenCalledWith(above[0]!.date);
    expect(
      screen.getByText('Not medical advice. Targets are approximate.'),
    ).toBeTruthy();
  });

  it('has only the disclaimer for an empty period: no «Details», no «No food entries» card', async () => {
    await numbers(EMPTY);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByText(/No food entries/)).toBeNull();
    expect(
      screen.getByText('Not medical advice. Targets are approximate.'),
    ).toBeTruthy();
  });

  it('six folded rows with one number each, opened one by one', async () => {
    await renderLoaded(
      <I18nProvider>
        <ReportNumbers
          data={{ ...BY_WEIGHT.slower, dishes: dishesOf(MONTH_DISH_MEALS) }}
          mode="month"
          units="metric"
          onOpenDay={vi.fn()}
          weight={<p>Weight card</p>}
        />
      </I18nProvider>,
    );
    const rows = [...document.querySelectorAll('details')];
    expect(rows.map((r) => r.querySelector('summary')!.textContent)).toEqual([
      expect.stringMatching(/^Calories[\d,\u202f]+ a day$/),
      expect.stringMatching(/^Weight−[\d.]+\u00a0kg$/),
      expect.stringMatching(/^MacrosP \d+\u00a0· F \d+\u00a0· C \d+$/),
      expect.stringMatching(/^Days above target\d+$/),
      // Every dish of the period, not only the ten listed.
      'Dishes11',
      expect.stringMatching(/^Mealspeak at \d\d:00$/),
    ]);
    expect(rows.some((r) => r.open)).toBe(false);
    fireEvent.click(rows[2]!.querySelector('summary')!);
    expect(rows.map((r) => r.open)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
  });

  it('the shares of the meals add up to 100 %', async () => {
    const thirds = { breakfast: 100, lunch: 100, dinner: 100, snack: null };
    await numbers({
      ...OCTOBER,
      mealTimes: { ...OCTOBER.mealTimes, byType: thirds },
    });
    const shares = [...document.querySelectorAll('.report-numbers__meal')].map(
      (x) => Number(/(\d+)%/.exec(x.textContent)![1]),
    );
    expect(shares).toEqual([34, 33, 33]);
  });

  it('compares nothing without a norm and invites to set one', async () => {
    const onSetNorm = vi.fn();
    await renderLoaded(
      <I18nProvider>
        <ReportDraftView
          from="2026-11-02"
          to="2026-11-08"
          today="2026-11-16"
          data={NO_NORM}
          onPeriod={vi.fn()}
          onOpenDay={vi.fn()}
          units="metric"
          onSetNorm={onSetNorm}
        />
      </I18nProvider>,
    );
    expect(
      screen.getByText('Set a daily goal to compare against'),
    ).toBeTruthy();
    expect(screen.queryByText('Above target')).toBeNull();
    expect(screen.queryByText('Days above target')).toBeNull();
    expect(screen.queryByText(/target \d/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    expect(onSetNorm).toHaveBeenCalled();
  });
});
