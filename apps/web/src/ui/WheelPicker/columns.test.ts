import { describe, expect, it } from 'vitest';
import { unitRanges } from '@oct/shared';
import type { WheelColumn } from './WheelPicker';
import {
  clampDate,
  dateColumns,
  dateOrder,
  ftInColumns,
  numberOptions,
  setDatePart,
  setFtIn,
} from './columns';

const labels = { day: 'Day', month: 'Month', year: 'Year' };
const values = (o: { value: number }[]) => o.map((x) => x.value);

describe('numberOptions', () => {
  it('lists min..max by step without float drift', () => {
    expect(values(numberOptions(0, 0.5, 0.1))).toEqual([
      0, 0.1, 0.2, 0.3, 0.4, 0.5,
    ]);
    const h = unitRanges('metric').height;
    const o = numberOptions(h.min, h.max);
    expect([o[0]!.value, o.at(-1)?.value, o.length]).toEqual([100, 250, 151]);
  });
});

describe('ftInColumns', () => {
  const range = unitRanges('us').height; // 40–98 in

  it('stops the inches at both ends of the range', () => {
    const [ft, inch] = ftInColumns(range, 40, {
      feet: 'ft',
      inches: 'in',
    }) as [WheelColumn, WheelColumn];
    expect(values(ft.options)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(values(inch.options)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    expect(
      values(ftInColumns(range, 97, { feet: 'ft', inches: 'in' })[1]!.options),
    ).toEqual([0, 1, 2]);
    expect(
      values(ftInColumns(range, 67, { feet: 'ft', inches: 'in' })[1]!.options),
    ).toHaveLength(12);
  });

  it('keeps the total in the range when feet move', () => {
    expect(setFtIn(67, 'ft', 8, range)).toBe(98); // 8′ 7″ → 8′ 2″
    expect(setFtIn(60, 'ft', 3, range)).toBe(40); // 3′ 0″ → 3′ 4″
    expect(setFtIn(67, 'in', 2, range)).toBe(62);
  });
});

describe('dates', () => {
  it('orders columns by locale', () => {
    expect(dateOrder('ru')).toEqual(['day', 'month', 'year']);
    expect(dateOrder('en-US')).toEqual(['month', 'day', 'year']);
  });

  it('rolls an impossible day to the end of the month', () => {
    expect(clampDate(2023, 2, 31, '1900-01-01', '2100-01-01')).toBe(
      '2023-02-28',
    );
    expect(clampDate(2024, 2, 31, '1900-01-01', '2100-01-01')).toBe(
      '2024-02-29',
    );
    // 31 March → February
    expect(
      setDatePart('2023-03-31', 'month', 2, '1900-01-01', '2100-01-01'),
    ).toBe('2023-02-28');
    expect(
      setDatePart('2024-02-29', 'year', 2023, '1900-01-01', '2100-01-01'),
    ).toBe('2023-02-28');
  });

  it('rolls a date outside the limits to the nearest end', () => {
    expect(clampDate(2026, 12, 20, '1926-12-15', '2026-12-14')).toBe(
      '2026-12-14',
    );
    expect(clampDate(1926, 1, 1, '1926-12-15', '2026-12-14')).toBe(
      '1926-12-15',
    );
  });

  it('lists only reachable days, months and years', () => {
    const [day, month, year] = dateColumns(
      'ru',
      '2026-12-10',
      '1926-12-15',
      '2026-12-14',
      labels,
    ) as [WheelColumn, WheelColumn, WheelColumn];
    expect([day.key, month.key, year.key]).toEqual(['day', 'month', 'year']);
    expect(values(day.options)).toEqual([...Array(14)].map((_, i) => i + 1));
    expect(values(month.options)).toHaveLength(12);
    expect(month.options[11]!.text).toBe('декабря');
    expect([year.options[0]!.value, year.options.at(-1)?.value]).toEqual([
      1926, 2026,
    ]);

    const low = dateColumns(
      'en-US',
      '1926-12-20',
      '1926-12-15',
      '2026-12-14',
      labels,
    );
    expect(low.map((c) => c.key)).toEqual(['month', 'day', 'year']);
    expect(values(low[0]!.options)).toEqual([12]);
    expect(low[0]!.options[0]!.text).toBe('December');
    expect(values(low[1]!.options)[0]).toBe(15);
    expect(
      values(
        dateColumns('en', '2023-02-10', '1900-01-01', '2100-01-01', labels)[1]!
          .options,
      ),
    ).toHaveLength(28);
  });
});
