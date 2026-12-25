import { z } from 'zod';
import {
  BUILTIN_DRINKS,
  builtinDrinkKeySchema,
  favoriteDrinksSchema,
} from './drinks/drinks.js';
import { LOCALES } from './locales.js';
import { unitsSchema } from './units.js';
import { weightKgSchema } from './weight/schemas.js';

export const localeSchema = z.enum(LOCALES);
export const themeSchema = z.enum(['system', 'light', 'dark']);
export type Theme = z.infer<typeof themeSchema>;

/** Days a full photo is kept (ADR-0008): 0 keeps only the preview, null keeps it forever. */
export const photoRetentionDaysSchema = z.union([
  z.literal(0),
  z.literal(7),
  z.literal(30),
  z.literal(90),
  z.null(),
]);
export type PhotoRetentionDays = z.infer<typeof photoRetentionDaysSchema>;

export const photoRetentionSchema = z.object({
  days: photoRetentionDaysSchema,
});
export type PhotoRetention = z.infer<typeof photoRetentionSchema>;

/** `days` of GET /account/photo-retention/impact; empty string = forever. */
export const photoRetentionImpactQuerySchema = z.object({
  days: z
    .enum(['0', '7', '30', '90', ''])
    .transform((d) => (d === '' ? null : Number(d))),
});
export const photoRetentionImpactSchema = z.object({
  /** Full photos the change would delete now. */
  willDelete: z.number().int(),
});
export type PhotoRetentionImpact = z.infer<typeof photoRetentionImpactSchema>;

/**
 * An IANA time zone name. Checked by Intl itself, not `Intl.supportedValuesOf('timeZone')`:
 * that list lacks 'UTC' and aliases such as 'Europe/Kiev', which browsers do report.
 */
export const timeZoneSchema = z
  .string()
  .max(64)
  .refine((timeZone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone });
      return true;
    } catch {
      return false;
    }
  });

/** Views of the burned share on the week and month chart (design OCT-164). */
export const burnedChartStyleSchema = z.enum([
  'inBar',
  'mirror',
  'bands',
  'lines',
]);
export type BurnedChartStyle = z.infer<typeof burnedChartStyleSchema>;

/** How much was copied to the user's own fridge when someone else's closed to them (ADR-0082). */
export const fridgeEndedSchema = z.object({
  items: z.number().int().nonnegative(),
  dishes: z.number().int().nonnegative(),
});
export type FridgeEnded = z.infer<typeof fridgeEndedSchema>;

export const accountSettingsSchema = z.object({
  locale: localeSchema,
  theme: themeSchema,
  units: unitsSchema,
  /** Sync revision of the last applied change (ADR-0011 §3). */
  settingsRev: z.number().int(),
  /** Read-only here; changed through PUT /account/photo-retention. */
  photoRetentionDays: photoRetentionDaysSchema,
  /** The norm disclaimer was dismissed; it never comes back (design 8.21). */
  normDisclaimerHidden: z.boolean(),
  /** Barcode lookup in Open Food Facts; off by default (ADR-0034 §5). */
  offEnabled: z.boolean(),
  /** When the "turn on barcode lookup" hint was dismissed, or null. */
  offHintAt: z.iso.datetime().nullable(),
  /** Read-only access through /mcp with a token (ADR-0027 §7); off by default. Absent in settings stored by older clients. */
  mcpEnabled: z.boolean().optional(),
  /** MCP also shares diet restrictions and active calories (ADR-0062 §1); off by default. Absent in settings stored by older clients. */
  /** MCP may write (ADR-0062 §1) with a write token; off by default. Absent in settings stored by older clients. */
  mcpWrite: z.boolean().optional(),
  mcpDiet: z.boolean().optional(),
  /** IANA zone the server counts "today" by (ADR-0027 §4); null = the server's. Absent in settings stored by older clients. */
  timeZone: z.string().nullable().optional(),
  /** The water module is on (ADR-0028 §3); off by default. Absent in settings stored by older clients. */
  waterEnabled: z.boolean().optional(),
  /** The supplements module is on (ADR-0025 §3); off by default. Absent in settings stored by older clients. */
  supplementsEnabled: z.boolean().optional(),
  /** The fiber and micronutrients module is on (ADR-0053 §4); off by default. Absent in settings stored by older clients. */
  microsEnabled: z.boolean().optional(),
  /** "Data in the report" (ADR-0059 §2): weighings and weight fields go to the report; on by default. Absent in settings stored by older clients. */
  reportWeight: z.boolean().optional(),
  /** "Data in the report" (ADR-0065 §5): body fat % and body composition go to the report; on by default. Absent in settings stored by older clients. */
  reportBody: z.boolean().optional(),
  /** "Data in the report" (ADR-0079 §3): active calories go to the report; on by default. Absent in settings stored by older clients. */
  reportActivity: z.boolean().optional(),
  /** "Data in the report": height, age and sex go to the report model; on by default. Absent in settings stored by older clients. */
  reportProfile: z.boolean().optional(),
  /** Built-in drinks hidden from the row; water cannot be hidden. Absent in settings stored by older clients. */
  hiddenDrinks: z.array(builtinDrinkKeySchema).optional(),
  /** Drink row favourites in order (ADR-0046 §3). Absent in settings stored by older clients. */
  favoriteDrinks: favoriteDrinksSchema.optional(),
  /** Streaks and awards (ADR-0032 §3); null = the default by age, see `streaksOn`. Absent in settings stored by older clients. */
  streaksEnabled: z.boolean().nullable().optional(),
  /** Norm suggestions from the actual expenditure (ADR-0045 §2); null = on. Absent in settings stored by older clients. */
  normSuggestEnabled: z.boolean().nullable().optional(),
  /** The AI explanation under the weekly check-in (ADR-0058 §7); null = on. Absent in settings stored by older clients. */
  checkinExplainEnabled: z.boolean().nullable().optional(),
  /** "Not now" on the norm suggestion: no suggestion until this day. Absent in settings stored by older clients. */
  normSnoozedUntil: z.iso.date().nullable().optional(),
  /** Monday of the last weekly check-in the user has seen (ADR-0057 §6); null = none. Absent in settings stored by older clients. */
  checkinSeenWeek: z.iso.date().nullable().optional(),
  /** Target weight at which the user chose to keep the goal (ADR-0057 §6); null = never. Absent in settings stored by older clients. */
  goalKeptAtKg: weightKgSchema.nullable().optional(),
  /** How the burned share shows on the week and month chart; null = in the bar. An unknown value (a newer client's) reads as null. Absent in settings stored by older clients. */
  burnedChartStyle: burnedChartStyleSchema.nullable().optional().catch(null),
  /** Shown until dismissed; null = nothing to show. Absent in settings stored by older clients. */
  fridgeEnded: fridgeEndedSchema.nullable().optional(),
});
export type AccountSettings = z.infer<typeof accountSettingsSchema>;

/** Last edit wins: a change with an older `editedAt` (Unix ms) than the stored one is ignored. */
export const accountSettingsPatchSchema = z.object({
  locale: localeSchema.optional(),
  theme: themeSchema.optional(),
  units: unitsSchema.optional(),
  /** Only `true`: a hidden disclaimer cannot be shown again. Not subject to `editedAt`. */
  normDisclaimerHidden: z.literal(true).optional(),
  /** Only `null`: dismisses the message. Not subject to `editedAt`. */
  fridgeEnded: z.null().optional(),
  offEnabled: z.boolean().optional(),
  offHintAt: z.iso.datetime().nullable().optional(),
  mcpEnabled: z.boolean().optional(),
  mcpDiet: z.boolean().optional(),
  mcpWrite: z.boolean().optional(),
  waterEnabled: z.boolean().optional(),
  supplementsEnabled: z.boolean().optional(),
  microsEnabled: z.boolean().optional(),
  reportWeight: z.boolean().optional(),
  reportBody: z.boolean().optional(),
  reportActivity: z.boolean().optional(),
  reportProfile: z.boolean().optional(),
  hiddenDrinks: z
    .array(builtinDrinkKeySchema.exclude(['water']))
    .max(BUILTIN_DRINKS.length)
    .optional(),
  favoriteDrinks: favoriteDrinksSchema.optional(),
  streaksEnabled: z.boolean().nullable().optional(),
  normSuggestEnabled: z.boolean().nullable().optional(),
  checkinExplainEnabled: z.boolean().nullable().optional(),
  normSnoozedUntil: z.iso.date().nullable().optional(),
  checkinSeenWeek: z.iso.date().nullable().optional(),
  goalKeptAtKg: weightKgSchema.nullable().optional(),
  burnedChartStyle: burnedChartStyleSchema.nullable().optional(),
  /** A property of the device, not an edit: not subject to `editedAt`, does not move `settingsRev`. */
  timeZone: timeZoneSchema.optional(),
  editedAt: z.number().int().nonnegative().optional(),
});
export type AccountSettingsPatch = z.infer<typeof accountSettingsPatchSchema>;
