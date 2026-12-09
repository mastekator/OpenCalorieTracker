import { z } from 'zod';

/** The model's text for a v1 report (ADR-0030 §4); kept to read old snapshots. */
export const reviewTextSchema = z.object({
  happened: z.array(z.string().trim().min(1)).min(3).max(6),
  weight: z.string().trim().min(1).nullable(),
  toTry: z.array(z.string().trim().min(1)).min(2).max(5),
});
export type ReviewText = z.infer<typeof reviewTextSchema>;

const text = z.string().trim().min(1);
const date = z.iso.date();
/** A finding of the report, or the model's own observation on days and dishes. */
const refSchema = z.union([
  z.object({ finding: text }).strict(),
  z
    .object({ days: z.array(date).min(1), dishes: z.array(text).optional() })
    .strict(),
]);
const itemSchema = z.object({ ref: refSchema, text, step: text.nullable() });
const likelihoodSchema = z.enum(['high', 'medium', 'low']);

/** The model's text for a v2 report (ADR-0059 §4): words only, the numbers come from the findings. */
export const reviewTextV2Schema = z.object({
  v: z.literal(2),
  takeaway: text.max(200),
  weight: z
    .object({
      items: z.array(itemSchema.extend({ likelihood: likelihoodSchema })),
      step: text.nullable(),
    })
    .nullable(),
  good: z.array(itemSchema).min(1).max(3),
  improve: z.array(itemSchema.extend({ step: text })).max(3),
  gaps: z.array(itemSchema).max(3),
});
export type ReviewAnswerV2 = z.infer<typeof reviewTextV2Schema>;

/**
 * The v2 text as stored, after the server's `sanitizeReview`: a list may lose all its items, and a
 * step on a low intake is dropped (ADR-0059 §4).
 */
export const savedReviewTextV2Schema = reviewTextV2Schema.extend({
  good: z.array(itemSchema).max(3),
  improve: z.array(itemSchema).max(3),
});
export type ReviewTextV2 = z.infer<typeof savedReviewTextV2Schema>;
export type ReviewRef = z.infer<typeof refSchema>;
