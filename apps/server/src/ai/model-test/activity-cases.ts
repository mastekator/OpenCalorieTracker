import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  ACTIVITY_BASELINE_DAYS,
  addDays,
  daysBetween,
  reportPlan,
  weekOf,
  type EnergyDay,
  type Profile,
} from '@oct/shared';
import { readCheckinCases, type CheckinCase } from './checkin-cases.js';
import {
  readReportCases,
  TEST_REPORT_DIR,
  type ReportCase,
} from './report-cases.js';

const activityCaseSchema = z.object({
  kind: z.enum(['report', 'checkin']),
  name: z.string().min(1),
  /** The case of cases.json or checkin-cases.json whose diary it takes. */
  base: z.string().min(1),
  /** The step the data gives; a check that it still does. */
  expect: z.object({
    level: z.string(),
    step: z.enum(['day', 'any', 'food']).nullable(),
  }),
  /** Active kcal of every day of the 28 before the period. */
  usual: z.number().nullable(),
  /** Active kcal by weekday of the period, Monday first; null: no data. */
  week: z.array(z.number().nullable()).length(7),
  /** Changes to the base profile. */
  profile: z.custom<Partial<Profile>>().optional(),
});
export type ActivityCase = {
  expect: { level: string; step: string | null };
} & (
  { kind: 'report'; case: ReportCase } | { kind: 'checkin'; case: CheckinCase }
);

const energyOf = (
  from: string,
  to: string,
  { usual, week }: Pick<z.infer<typeof activityCaseSchema>, 'usual' | 'week'>,
): EnergyDay[] =>
  Array.from(
    { length: ACTIVITY_BASELINE_DAYS + daysBetween(from, to) + 1 },
    (_, i) => {
      const date = addDays(from, i - ACTIVITY_BASELINE_DAYS);
      const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
      const activeKcal = date < from ? usual : week[weekday]!;
      return activeKcal === null ? [] : [{ date, activeKcal, final: true }];
    },
  ).flat();

/**
 * Diaries of the other cases with activity on top (ADR-0079 §6), only for `check-report --activity`:
 * the admin model test does not run them, so it asks no more than before.
 */
export async function readActivityCases(): Promise<ActivityCase[]> {
  const json: unknown = JSON.parse(
    await readFile(new URL('activity-cases.json', TEST_REPORT_DIR), 'utf8'),
  );
  const reports = await readReportCases();
  const checkins = await readCheckinCases();
  return z
    .array(activityCaseSchema)
    .parse(json)
    .map(({ kind, name, base, expect, profile: patch, ...days }) => {
      if (kind === 'checkin') {
        const c = checkins.find((x) => x.name === base)!;
        const { from, to } = weekOf(addDays(c.today, -7));
        return {
          kind,
          expect,
          case: {
            ...c,
            name,
            profile: { ...c.profile!, ...patch },
            energy: energyOf(from, to, days),
          },
        };
      }
      const c = reports.find((x) => x.name === base)!;
      const profile = { ...c.profile, ...patch };
      const { from, to, weighings } = c.input;
      return {
        kind,
        expect,
        case: {
          ...c,
          name,
          profile,
          useProfile: true,
          useWeight: true,
          input: {
            ...c.input,
            ...(patch && { plan: reportPlan(profile, c.input.today) }),
            activity: {
              energy: energyOf(from, to, days),
              profile,
              norm: { source: 'calculated' },
              weighings,
            },
          },
        },
      };
    });
}
