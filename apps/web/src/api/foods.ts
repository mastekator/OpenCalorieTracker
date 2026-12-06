import { z } from 'zod';
import {
  foodSchema,
  microsSchema,
  offSearchSchema,
  type FoodSearchResponse,
} from '@oct/shared';
import { api } from './client';

const responseSchema: z.ZodType<FoodSearchResponse> = z.object({
  foods: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kcal100: z.number(),
      protein100: z.number(),
      fat100: z.number(),
      carbs100: z.number(),
      per: z.enum(['g', 'ml']),
      portions: foodSchema.shape.portions,
      micros100: microsSchema.optional(),
      last: z.number().nullable(),
    }),
  ),
  more: z.boolean(),
});

/** The built-in food database by name (ADR-0042 §4); `offset` pages on. */
export const searchFoods = (q: string, offset: number, signal: AbortSignal) =>
  api(
    `/api/foods/search?${new URLSearchParams({ q, offset: String(offset) })}`,
    responseSchema,
    { signal },
  );

/** Open Food Facts by name through the server (ADR-0042 §6): at most 5 products. */
export const searchOff = (q: string, signal: AbortSignal) =>
  api(`/api/foods/off?${new URLSearchParams({ q })}`, offSearchSchema, {
    signal,
  });
