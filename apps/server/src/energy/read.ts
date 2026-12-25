import type { Database } from 'better-sqlite3';
import type { EnergyDay } from '@oct/shared';

/** The user's days with active energy, both dates included, as `activityOf` reads them. */
export const readEnergyDays = (
  db: Database,
  userId: number,
  from: string,
  to: string,
): EnergyDay[] =>
  (
    db
      .prepare(
        'SELECT date, active_kcal AS activeKcal, final FROM energy_days WHERE user_id = ? AND date BETWEEN ? AND ? AND active_kcal IS NOT NULL ORDER BY date',
      )
      .all(userId, from, to) as {
      date: string;
      activeKcal: number;
      final: 0 | 1;
    }[]
  ).map((d) => ({ ...d, final: d.final === 1 }));
