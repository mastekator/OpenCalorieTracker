import { z } from 'zod';

/** Active energy burned on one day, kcal; the date is its key (ADR-0048 §7). */
export const energyDaySchema = z.object({
  date: z.iso.date(),
  activeKcal: z.number().int().min(0).max(10000),
  /** Read after the day ended (ADR-0079 §1); absent from an older app: the stored mark stays. */
  final: z.boolean().optional(),
});
export type EnergyDay = z.infer<typeof energyDaySchema>;

/** Latest date a phone may send: tomorrow by UTC is today east of it. */
const tomorrowUtc = () =>
  new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** `PUT /api/energy` body; a repeated date takes the last entry. */
export const energyPutSchema = z.object({
  days: z
    .array(
      energyDaySchema.refine(
        (d) => d.date >= '2000-01-01' && d.date <= tomorrowUtc(),
        { path: ['date'] },
      ),
    )
    .min(1)
    .max(31),
});
export type EnergyPutRequest = z.infer<typeof energyPutSchema>;
