import { z } from 'zod';
import { ingredientsField, looseFood } from '../recognition.js';

/** `POST /api/ai/day-micros` body (ADR-0074 §7): the local date of the meals. */
export const dayMicrosRequestSchema = z.object({ date: z.iso.date() });

/** What a day's dishes are or are made of, as the model returns it, by the index asked. */
export const dayMicrosModelSchema = z.object({
  dishes: z.array(
    z.object({ index: z.number(), food: looseFood, ...ingredientsField }),
  ),
});

export interface DayMicrosResponse {
  /** Dishes that got micronutrients, already saved. */
  estimated: number;
  /** Dishes that needed them. */
  total: number;
  /** Names of the rest, in the day's order. */
  missed: string[];
}
