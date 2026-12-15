import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { DayTotals } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { dayAt, KcalChart } from './KcalChart';

afterEach(cleanup);

const day = (date: string, kcal: number): DayTotals => ({
  date,
  kcal,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  meals: kcal ? 1 : 0,
});
const WEEK = [
  day('2026-11-09', 1850),
  day('2026-11-10', 2380),
  day('2026-11-11', 0),
  day('2026-11-12', 1240),
  day('2026-11-13', 0),
  day('2026-11-14', 0),
  day('2026-11-15', 0),
];

const show = (props: Partial<Parameters<typeof KcalChart>[0]> = {}) => {
  const onOpenDay = vi.fn();
  return renderLoaded(
    <I18nProvider>
      <KcalChart
        days={WEEK}
        norm={2100}
        today="2026-11-12"
        mode="week"
        onOpenDay={onOpenDay}
        {...props}
      />
    </I18nProvider>,
  ).then(() => onOpenDay);
};

describe('KcalChart', () => {
  it('labels the list and every bar for a screen reader (AC-3.7)', async () => {
    await show();
    expect(
      screen.getByRole('list', { name: 'Calories by day, goal 2,100 per day' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Mon, Nov 9: 1,850 of 2,100 kcal' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Tue, Nov 10: 2,380 of 2,100 kcal, 280 over',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'Fri, Nov 13: not yet' }),
    ).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(4);
  });

  it('opens the day on the first tap in a week', async () => {
    const open = await show();
    fireEvent.click(screen.getByRole('button', { name: /^Mon, Nov 9/ }));
    expect(open).toHaveBeenCalledWith('2026-11-09');
  });

  it('shows the value first and opens the day on the second tap in a month', async () => {
    const open = await show({ mode: 'month' });
    const bar = screen.getByRole('button', { name: /^Tue, Nov 10/ });
    fireEvent.click(bar);
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByText('Tue, Nov 10: 2,380 of 2,100')).toBeTruthy();
    fireEvent.click(bar);
    expect(open).toHaveBeenCalledWith('2026-11-10');
  });

  it('marks the tipped bar and closes the tip outside the chart or on Esc', async () => {
    await show({ mode: 'month' });
    const bar = screen.getByRole('button', { name: /^Tue, Nov 10/ });
    const tip = 'Tue, Nov 10: 2,380 of 2,100';
    fireEvent.click(bar);
    expect(bar.dataset.tip).toBe('true');
    fireEvent.pointerDown(bar);
    expect(screen.getByText(tip)).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText(tip)).toBeNull();
    expect(bar.dataset.tip).toBeUndefined();
    fireEvent.click(bar);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText(tip)).toBeNull();
  });

  it('picks the column under the finger, capped to past days', () => {
    // 7 columns of 10 px each, 4 past days.
    expect(dayAt(15, 70, 7, 3)).toBe(1);
    expect(dayAt(20, 70, 7, 3)).toBe(2);
    expect(dayAt(69, 70, 7, 3)).toBe(3);
    expect(dayAt(-5, 70, 7, 3)).toBe(0);
  });

  describe('touch on the plot (OCT-168)', () => {
    // A 70 px plot: 10 px per day; Nov 10 is x 10..20, the gap after it is ~x 20.
    const touch = async (mode: 'week' | 'month') => {
      const open = await show({ mode });
      const plot = document.querySelector<HTMLElement>('.kchart__plot')!;
      plot.getBoundingClientRect = () => ({ left: 100, width: 70 }) as DOMRect;
      const at = (x: number) => ({ pointerType: 'touch', clientX: 100 + x });
      const tap = (x: number, target: Element = plot) => {
        fireEvent.pointerDown(target, at(x));
        fireEvent.pointerUp(target, at(x));
        fireEvent.click(target);
      };
      return { open, plot, at, tap };
    };
    const tipOf = (d: string) => screen.queryByText(new RegExp(`^${d}:`));

    it('shows the nearest day on a tap in a gap and opens it on the second tap', async () => {
      const { open, tap } = await touch('month');
      tap(19.5);
      expect(tipOf('Tue, Nov 10')).toBeTruthy();
      expect(open).not.toHaveBeenCalled();
      tap(12, screen.getByRole('button', { name: /^Tue, Nov 10/ }));
      expect(open).toHaveBeenCalledOnce();
      expect(open).toHaveBeenCalledWith('2026-11-10');
    });

    it('a tap right of today picks today', async () => {
      const { tap } = await touch('month');
      tap(65);
      expect(tipOf('Thu, Nov 12')).toBeTruthy();
    });

    it('a drag moves the tip and opens nothing', async () => {
      const { open, plot, at } = await touch('month');
      fireEvent.pointerDown(plot, at(5));
      expect(tipOf('Mon, Nov 9')).toBeTruthy();
      fireEvent.pointerMove(plot, at(35));
      expect(tipOf('Thu, Nov 12')).toBeTruthy();
      fireEvent.pointerMove(plot, at(5));
      fireEvent.pointerUp(plot, at(5));
      expect(tipOf('Mon, Nov 9')).toBeTruthy();
      expect(open).not.toHaveBeenCalled();
    });

    it('opens nothing when the browser cancels the touch for a scroll', async () => {
      const { open, plot, at } = await touch('week');
      fireEvent.pointerDown(plot, at(5));
      fireEvent.pointerCancel(plot, at(5));
      fireEvent.pointerUp(plot, at(5));
      expect(open).not.toHaveBeenCalled();
    });

    it('puts the previous tip back when the touch turns into a scroll', async () => {
      const { tap, plot, at } = await touch('month');
      tap(15);
      fireEvent.pointerDown(plot, at(35));
      expect(tipOf('Thu, Nov 12')).toBeTruthy();
      fireEvent.pointerCancel(plot, at(35));
      expect(tipOf('Tue, Nov 10')).toBeTruthy();
      expect(tipOf('Thu, Nov 12')).toBeNull();
    });

    it('opens the day on the first tap in a week, once', async () => {
      const { open, tap } = await touch('week');
      tap(5, screen.getByRole('button', { name: /^Mon, Nov 9/ }));
      expect(open).toHaveBeenCalledOnce();
      expect(open).toHaveBeenCalledWith('2026-11-09');
    });

    it('the keyboard still works after a touch', async () => {
      const { open, plot, at } = await touch('week');
      fireEvent.pointerDown(plot, at(5));
      fireEvent.pointerCancel(plot, at(5));
      const bar = screen.getByRole('button', { name: /^Tue, Nov 10/ });
      fireEvent.keyDown(bar, { key: 'Enter' });
      fireEvent.click(bar);
      expect(open).toHaveBeenCalledWith('2026-11-10');
    });
  });

  it('drops the norm from labels and legend without a norm (7.5)', async () => {
    await show({ norm: null });
    expect(screen.getByRole('list', { name: 'Calories by day' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Tue, Nov 10: 2,380 kcal' }),
    ).toBeTruthy();
    expect(screen.queryByText('over goal')).toBeNull();
  });

  it('says so when the period has no entries (7.6)', async () => {
    await show({ days: WEEK.map((d) => day(d.date, 0)) });
    expect(screen.getByText('No entries this week')).toBeTruthy();
  });

  describe('burned (ADR-0048 §7)', () => {
    const BURNED = [
      { date: '2026-11-09', activeKcal: 380 },
      { date: '2026-11-11', activeKcal: 450 },
      { date: '2026-11-12', activeKcal: 0 },
    ];

    it('keeps the chart as before without data', async () => {
      await show();
      const before = document.body.innerHTML;
      cleanup();
      await show({ burned: [] });
      expect(document.body.innerHTML).toBe(before);
    });

    it('names both numbers for every day and a missing one', async () => {
      await show({ burned: BURNED });
      expect(
        screen.getByRole('list', {
          name: 'Calories eaten and burned by day, goal 2,100 per day',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'Mon, Nov 9: 1,850 of 2,100 kcal, burned 380 kcal',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'Tue, Nov 10: 2,380 of 2,100 kcal, 280 over, burned — no data',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'Thu, Nov 12: 1,240 of 2,100 kcal, burned 0 kcal',
        }),
      ).toBeTruthy();
      expect(screen.getByText('burned')).toBeTruthy();
    });

    it('fills inside the bar and dashes what is above it', async () => {
      await show({ burned: BURNED });
      // Nov 9: 380 of 1,850 inside; Nov 11: 450 over an empty day, all dashed; Nov 12: 0, no layer.
      expect(document.querySelectorAll('.kchart__burned')).toHaveLength(1);
      expect(document.querySelectorAll('.kchart__burned-over')).toHaveLength(1);
    });

    it.each([
      ['lines', false],
      ['mirror', true],
      ['bands', true],
    ] as const)('%s: over-goal key only with hatching', async (style, over) => {
      await show({ burned: BURNED, style });
      expect(!!screen.queryByText('over goal')).toBe(over);
      expect(screen.getByText('goal 2,100 per day')).toBeTruthy();
    });

    it('mirror: burned hangs below on its own scale, the bar stays whole', async () => {
      await show({ burned: BURNED, style: 'mirror' });
      expect(document.querySelectorAll('.kchart__burned')).toHaveLength(0);
      expect(document.querySelectorAll('.kchart__burned-over')).toHaveLength(0);
      const down = [
        ...document.querySelectorAll<HTMLElement>('.kchart__down-bar'),
      ];
      expect(down.map((b) => b.style.height)).toEqual([
        '78.1893%', // 380 of 450 × 1.08
        '92.5926%',
        '0%',
      ]);
      expect(
        screen.getByRole('button', {
          name: 'Mon, Nov 9: 1,850 of 2,100 kcal, burned 380 kcal',
        }),
      ).toBeTruthy();
    });

    it('bands: burned grows up in its own band, a grey dash for no data', async () => {
      await show({ burned: BURNED, style: 'bands' });
      expect(document.querySelectorAll('.kchart__burned')).toHaveLength(0);
      expect(screen.getByText('Burned')).toBeTruthy();
      const band = [
        ...document.querySelectorAll<HTMLElement>(
          '.kchart__band--bands .kchart__down-bar',
        ),
      ];
      // Nov 9 380, Nov 10 no data, Nov 11 450, Nov 12 0; later days nothing.
      expect(band.map((b) => b.style.height)).toEqual([
        '78.1893%',
        '0%',
        '92.5926%',
        '0%',
      ]);
      expect(
        band.map((b) => b.classList.contains('kchart__down-bar--none')),
      ).toEqual([false, true, false, false]);
    });

    it('lines: no bars, points and a line broken at days without data', async () => {
      await show({ burned: BURNED, style: 'lines' });
      expect(
        [...document.querySelectorAll<HTMLElement>('.kchart__bar')].every(
          (b) => b.hidden,
        ),
      ).toBe(true);
      // Burned: Nov 9, Nov 11 and today (Nov 12, dashed).
      const burnedDots = document.querySelectorAll('.kchart__dot--burned');
      expect(burnedDots).toHaveLength(3);
      expect(
        document.querySelectorAll('.kchart__dot--burned.kchart__dot--today'),
      ).toHaveLength(1);
      // Burned before today: Nov 9 and Nov 11 with Nov 10 missing — two runs.
      const line = document
        .querySelector('.kchart__trend--burned path')!
        .getAttribute('d')!;
      expect(line.match(/M/g)).toHaveLength(2);
      expect(
        screen.getByRole('button', {
          name: 'Mon, Nov 9: 1,850 of 2,100 kcal, burned 380 kcal',
        }),
      ).toBeTruthy();
    });

    it('mirror without burned data is the plain chart', async () => {
      await show({ style: 'mirror' });
      expect(document.querySelector('.kchart__down')).toBeNull();
    });

    it('averages the days with data before today', async () => {
      await show({ burned: BURNED });
      expect(screen.getByText('Burned on average 420 kcal a day')).toBeTruthy();
      expect(
        screen.getByText('over 2 days with data, not counting today'),
      ).toBeTruthy();
    });

    it('drops the average when only today has data', async () => {
      await show({ burned: [{ date: '2026-11-12', activeKcal: 300 }] });
      expect(screen.queryByText(/Burned on average/)).toBeNull();
    });
  });
});
