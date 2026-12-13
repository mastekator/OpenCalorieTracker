import { describe, expect, it } from 'vitest';
import { NB, nbRange } from './format';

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
