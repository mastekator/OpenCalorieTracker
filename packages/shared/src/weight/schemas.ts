import { z } from 'zod';
import { WEIGHT_KG } from '../units.js';
import type { ProfileResponse } from '../norm/schemas.js';

/** Body weight in kg; the same bounds for the profile and the weight diary. */
export const weightKgSchema = z.number().min(WEIGHT_KG.min).max(WEIGHT_KG.max);

/** Body fat %, 3–60 with a 0.1 step (ADR-0065 §2); the tolerance keeps 23.6 valid in floats. */
export const bodyFatPctSchema = z
  .number()
  .min(3)
  .max(60)
  .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9);

/** One weighing per day: the date is its key (ADR-0016 §1). */
export const weighingSchema = z.object({
  date: z.iso.date(),
  weightKg: weightKgSchema,
  bodyFatPct: bodyFatPctSchema.nullable().optional(),
});
export type Weighing = z.infer<typeof weighingSchema>;

/** The id of a sample in Apple Health (`hk:`) or Health Connect (`hc:`), ADR-0066 §1. */
export const healthIdSchema = z
  .string()
  .max(100)
  .regex(/^(hk|hc):/);

/**
 * A weighing with its origin (ADR-0066 §1): `healthId` of the Health sample it came from,
 * `healthEdited` once edited in OCT (then it counts as entered by hand). Absent before ADR-0066.
 */
export type HealthWeighing = Weighing & {
  healthId?: string | null;
  healthEdited?: boolean;
  /** The server's rev and last change (ISO): the version and time of the copy written to Health. */
  rev?: number;
  updatedAt?: string;
};

/**
 * `PUT /api/weighings/:date` body. No `bodyFatPct` key keeps the stored one, `null` clears it.
 * `healthId`: written from Health, never over a weighing entered by hand or deleted by the user.
 */
export const weighingRequestSchema = weighingSchema
  .pick({ weightKg: true, bodyFatPct: true })
  .extend({ healthId: healthIdSchema.optional() });
export type WeighingRequest = z.infer<typeof weighingRequestSchema>;

/**
 * The day's weighing after the write, so the client sees whether a Health write applied; `null`
 * = deleted. The profile comes back too: its weight follows the latest weighing (ADR-0016 §2).
 */
export interface WeighingPutResponse {
  weighing: HealthWeighing | null;
  profile: ProfileResponse;
}

/**
 * `DELETE /api/weighings/:date`, idempotent; `?healthId=` deletes only an unedited weighing from
 * that sample. `DELETE /api/weighings?source=health` deletes all unedited ones from Health.
 */
export interface WeighingDeleteResponse {
  profile: ProfileResponse;
}

/** Not in the future, not before birth (AC-9.3). The server passes its today + 1 day for device time zones. */
export const weighingDateError = (
  date: string,
  today: string,
  birthDate: string | null,
) => {
  if (date > today) return 'weighing_date_in_future';
  if (birthDate !== null && date < birthDate)
    return 'weighing_date_before_birth';
  return null;
};
