import { z } from 'zod';

/** Active energy burned on one day, kcal; the date is its key (ADR-0048 §7). */
export const energyDaySchema = z.object({
  date: z.iso.date(),
  activeKcal: z.number().int().min(0).max(10000),
});
export type EnergyDay = z.infer<typeof energyDaySchema>;

/** `PUT /api/energy` body; a repeated date takes the last entry. */
export const energyPutSchema = z.object({
  days: z.array(energyDaySchema).min(1).max(31),
});
export type EnergyPutRequest = z.infer<typeof energyPutSchema>;
