import { describe, expect, it } from 'vitest';
import { stopDate } from './format';

describe('stopDate', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  it('hides the current year', () => {
    expect(stopDate('2026-11-20', 'en', now)).toBe('Nov 20');
    expect(stopDate('2026-11-20', 'ru', now)).toMatch(/^20 нояб\.?$/);
  });

  it('shows another year', () => {
    expect(stopDate('2027-01-15', 'en', now)).toBe('Jan 15, 2027');
    expect(stopDate('2025-03-01', 'ru', now)).toMatch(/^1 мар\.? 2025/);
  });

  it('compares years in UTC at the year boundary', () => {
    // Dec 31 late evening in UTC−5 is already Jan 1 in UTC.
    const newYear = new Date('2027-01-01T03:00:00Z');
    expect(stopDate('2027-01-01', 'en', newYear)).toBe('Jan 1');
    expect(stopDate('2026-12-31', 'en', newYear)).toBe('Dec 31, 2026');
  });
});
