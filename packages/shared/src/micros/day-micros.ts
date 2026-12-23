import { z } from 'zod';
import type { MealItem } from '../meals.js';
import { ingredientsField, looseFood } from '../recognition.js';
import { MICRO_KEYS, type Micros } from './micros.js';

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
  /** Names of the ones with no match in the food database, in the day's order. */
  missed: string[];
  /** Names of the ones in meals edited or deleted meanwhile, left as they are. */
  edited: string[];
}

/** A dish from a photo or the history that has no micronutrients but fiber (ADR-0074 §7). */
export const lacksMicros = (i: {
  source: MealItem['source'];
  kcal: number;
  grams: number | null;
  barcode?: string | null;
  micros?: Micros | null;
}) =>
  (i.source === 'ai' || i.source === 'history') &&
  i.kcal > 0 &&
  (i.grams ?? 0) > 0 &&
  !i.barcode &&
  !i.micros?.label &&
  !i.micros?.photo &&
  MICRO_KEYS.every((k) => k === 'fiberG' || i.micros?.[k] === undefined);
