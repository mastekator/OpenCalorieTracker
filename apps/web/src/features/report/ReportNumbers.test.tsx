import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { EMPTY, NO_NORM, OCTOBER, SKEWED } from './fixtures';
import { ReportDraftView } from './ReportScreen';
import { ReportNumbers } from './ReportNumbers';

afterEach(cleanup);

const numbers = (data: typeof OCTOBER, onOpenDay = vi.fn()) =>
  renderLoaded(
    <I18nProvider>
      <ReportNumbers data={data} mode="month" onOpenDay={onOpenDay} />
    </I18nProvider>,
  );

describe('ReportNumbers', () => {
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

  it('shows only «No data» and the disclaimer for an empty period', async () => {
    await numbers(EMPTY);
    expect(screen.getByRole('heading', { name: 'No data: 7 d' })).toBeTruthy();
    expect(screen.queryByText('Calories')).toBeNull();
    expect(screen.queryByText('By meal')).toBeNull();
    expect(
      screen.getByText('Not medical advice. Targets are approximate.'),
    ).toBeTruthy();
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
