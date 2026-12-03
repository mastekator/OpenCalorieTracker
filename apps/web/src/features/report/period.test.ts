import { describe, expect, it } from 'vitest';
import { isReportPeriod, reportMode, reportPeriod } from './period';

const TODAY = '2026-11-18'; // Wednesday

describe('report period', () => {
  it('cuts the running week and month at today', () => {
    expect(reportPeriod('week', TODAY, TODAY)).toEqual({
      from: '2026-11-16',
      to: TODAY,
    });
    expect(reportPeriod('month', '2026-10-05', TODAY)).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
  });

  it('tells a week, a month and a custom period apart', () => {
    expect(reportMode('2026-11-16', TODAY, TODAY)).toBe('week');
    expect(reportMode('2026-11-09', '2026-11-15', TODAY)).toBe('week');
    expect(reportMode('2026-10-01', '2026-10-31', TODAY)).toBe('month');
    expect(reportMode('2026-11-01', TODAY, TODAY)).toBe('month');
    expect(reportMode('2026-11-09', '2026-11-14', TODAY)).toBe('custom');
  });

  it('takes real past periods of up to 92 days only', () => {
    expect(isReportPeriod('2026-08-19', TODAY, TODAY)).toBe(true); // 92 days
    expect(isReportPeriod('2026-08-18', TODAY, TODAY)).toBe(false);
    expect(isReportPeriod('2026-11-16', '2026-11-19', TODAY)).toBe(false);
    expect(isReportPeriod('2026-11-10', '2026-11-09', TODAY)).toBe(false);
    expect(isReportPeriod('2026-02-30', '2026-03-05', TODAY)).toBe(false);
    expect(isReportPeriod('', TODAY, TODAY)).toBe(false);
  });
});
