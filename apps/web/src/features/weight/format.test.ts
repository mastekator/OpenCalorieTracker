import { describe, expect, it } from 'vitest';
import { NB, healthSource, nbRange } from './format';

const range = (locale: string, from: string, to: string) =>
  nbRange(
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)),
  );
const WJ = '⁠';
const THIN = ' ';

describe('nbRange', () => {
  it('joins a range within one month (RU)', () => {
    expect(range('ru', '2026-11-16', '2026-11-22')).toBe(
      `16${WJ}–${WJ}22${NB}нояб.`,
    );
  });
  it('joins a range across two months (RU)', () => {
    expect(range('ru', '2026-11-30', '2026-12-06')).toBe(
      `30${NB}нояб.${NB}${WJ}–${WJ}${NB}6${NB}дек.`,
    );
  });
  it('joins the thin spaces and the dash (EN)', () => {
    const j = `${WJ}${THIN}${WJ}`;
    expect(range('en', '2026-11-16', '2026-11-22')).toBe(
      `Nov${NB}16${j}${WJ}–${WJ}${j}22`,
    );
    expect(range('en', '2026-11-30', '2026-12-06')).toBe(
      `Nov${NB}30${j}${WJ}–${WJ}${j}Dec${NB}6`,
    );
  });
});

describe('healthSource', () => {
  const w = { date: '2026-12-17', weightKg: 78.2 };
  it('names the platform of an unedited Health weighing by its prefix', () => {
    expect(healthSource({ ...w, healthId: 'hk:A1' })).toBe('apple_health');
    expect(healthSource({ ...w, healthId: 'hc:b2', healthEdited: false })).toBe(
      'health_connect',
    );
  });
  it('is null for an edited or hand-entered weighing', () => {
    expect(healthSource({ ...w, healthId: 'hk:A1', healthEdited: true })).toBe(
      null,
    );
    expect(healthSource({ ...w, healthId: null })).toBe(null);
    expect(healthSource(w)).toBe(null);
  });
});
