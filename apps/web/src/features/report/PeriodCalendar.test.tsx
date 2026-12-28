import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { draftOf, DRINKS } from './fixtures';
import { PeriodCalendar } from './PeriodCalendar';

afterEach(cleanup);

// Mon 2 Nov: in; Tue: above; Wed: below; Thu: none; Fri–Sun: after `to`.
const DAYS = draftOf('2026-11-02', [2100, 2900, 1500, null]).days;

const show = (norm: number | null = 2100, days = DAYS) => {
  const onOpenDay = vi.fn();
  return renderLoaded(
    <I18nProvider>
      <PeriodCalendar
        days={days}
        end="2026-11-08"
        norm={norm}
        onOpenDay={onOpenDay}
      />
    </I18nProvider>,
  ).then(() => onOpenDay);
};

describe('PeriodCalendar', () => {
  it('heads the week with short and one-letter weekday names', async () => {
    await show();
    const heads = [...document.querySelectorAll('.pcal__weekday')];
    expect(
      heads.map((h) => h.querySelector('.pcal__wd-short')?.textContent),
    ).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(
      heads.map((h) => h.querySelector('.pcal__wd-narrow')?.textContent),
    ).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(heads.every((h) => h.getAttribute('aria-hidden') === 'true')).toBe(
      true,
    );
  });

  it('names every day with its state and kcal', async () => {
    await show();
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Mon, November 2: on target, 2,100 kcal',
      'Tue, November 3: above target, 2,900 kcal',
      'Wed, November 4: below target, 1,500 kcal',
      'Thu, November 5: no food entries',
    ]);
    // Days after the period's `to` are drawn, but not buttons.
    expect(screen.getByText('8').tagName).toBe('SPAN');
  });

  it('a day with drinks only: its kcal and «no food entries» (ADR-0086)', async () => {
    await show(2100, DRINKS.days);
    const day = screen.getByRole('button', {
      name: /^Wed, November 4: no food entries, 210\skcal$/,
    });
    fireEvent.click(day);
    const tip = screen.getByRole('tooltip').textContent;
    expect(tip).toMatch(/210\skcal/);
    expect(tip).toContain('no food entries');
  });

  it('shows the day tip on the first tap and opens the day on the second', async () => {
    const onOpenDay = await show();
    const day = screen.getByRole('button', { name: /^Tue, November 3/ });
    fireEvent.click(day);
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('800 kcal above target');
    expect(day.getAttribute('aria-describedby')).toBe(tip.id);
    expect(onOpenDay).not.toHaveBeenCalled();
    fireEvent.click(day);
    expect(onOpenDay).toHaveBeenCalledWith('2026-11-03');
  });

  it('closes a hover tip when the mouse leaves the day', async () => {
    await show();
    const day = screen.getByRole('button', { name: /^Tue, November 3/ });
    fireEvent.pointerEnter(day, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.pointerLeave(day, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('has two states without a norm (E-2.1)', async () => {
    await show(
      null,
      draftOf('2026-11-02', [2100, 2900, null], { norm: null }).days,
    );
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Mon, November 2: has entries, 2,100 kcal',
      'Tue, November 3: has entries, 2,900 kcal',
      'Wed, November 4: no food entries',
    ]);
    expect(screen.queryByText('above target')).toBeNull();
    expect(screen.getByText('has entries')).toBeTruthy();
  });
});
