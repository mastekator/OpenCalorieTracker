import { z } from 'zod';
import { authMethodSchema } from './auth.js';

/** Raised only on a breaking API change; older web clients then get 409 client_outdated (ADR-0012). */
export const API_VERSION = 30;

/**
 * The oldest native app this server works with; raised only when the native part breaks
 * (ADR-0048 §3). The app compares it with its own version from /api/config.
 */
export const MIN_CLIENT_VERSION = '0.7.0';

/** Stable error codes in `{ error: { code } }` bodies; clients translate them (ADR-0001). */
export type ErrorCode =
  | 'validation_failed'
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'method_disabled'
  | 'passkey_unknown'
  | 'passkey_failed'
  | 'last_sign_in_method'
  | 'password_invalid'
  | 'password_too_common'
  | 'forbidden'
  | 'not_found'
  | 'email_taken'
  | 'invite_used'
  | 'invite_invalid'
  | 'invite_expired'
  | 'invite_own'
  | 'invite_limit'
  | 'already_linked'
  | 'name_required'
  | 'native_code_invalid'
  | 'registration_failed'
  | 'too_many_attempts'
  | 'refine_limit_reached'
  | 'report_limit_reached'
  | 'report_too_few_days'
  | 'checkin_too_few_days'
  | 'checkin_explain_limit'
  | 'invalid_period'
  | 'device_blocked'
  | 'ip_blocked'
  | 'not_configured'
  | 'ai_not_configured'
  | 'ai_no_vision'
  | 'ai_quota_exceeded'
  | 'ai_unavailable'
  | 'ai_invalid_response'
  | 'ai_empty_result'
  | 'ai_no_data'
  | 'fridge_empty'
  | 'ai_consent_required'
  | 'ai_user_keys_disabled'
  | 'ai_base_url_private'
  | 'ai_env_managed'
  | 'outbound_env_managed'
  | 'tokens_env_managed'
  | 'user_ai_keys_env_managed'
  | 'chatgpt_state_invalid'
  | 'chatgpt_sign_in_failed'
  | 'integrations_disabled'
  | 'invalid_token'
  | 'insufficient_scope'
  | 'mcp_disabled'
  | 'period_too_long'
  | 'rate_limited'
  | 'limit_reached'
  | 'http_not_private'
  | 'outbound_disabled'
  | 'barcode_invalid'
  | 'ai_settings_changed'
  | 'ai_key_required'
  | 'ai_check_failed'
  | 'invalid_model'
  | 'ai_fallback_same'
  | 'ai_models_failed'
  | 'ai_test_running'
  | 'photo_too_large'
  | 'photo_invalid'
  | 'barcode_lookup_unavailable'
  | 'client_outdated'
  /** `X-User-Id` names another user than the session: the client holds someone else's copy (ADR-0076). */
  | 'account_changed'
  | 'photo_expired'
  | 'payload_too_large'
  | 'export_too_large'
  | 'photo_in_use'
  /** Another own drink has this name (ADR-0062 §3a). */
  | 'drink_name_taken'
  | 'recipe_changed'
  /** The user has a copy of this recipe; `details` is its `RecipeCopyResult` (ADR-0075 §3). */
  | 'already_copied'
  /** Changed since the edit started; `details` is the current `FridgeItem` or `ReadyDish` (ADR-0075 §4). */
  | 'fridge_conflict'
  | 'edit_conflict'
  | 'split_too_small'
  | 'split_not_allowed'
  | 'split_limit'
  | 'split_closed'
  | 'split_meal_gone'
  /** Restoring the whole would leave more than `MEAL_ITEMS_MAX` dishes. */
  | 'split_meal_full'
  | 'offer_closed'
  | 'photo_copy_failed'
  /** MCP: only an entry the assistant logged and nobody changed since can be deleted (ADR-0062 §4). */
  | 'not_own_entry'
  | 'agent_not_ready'
  | 'agent_closed'
  | 'cannot_delete_self'
  | 'setup_code_invalid'
  | 'setup_code_expired'
  | 'setup_code_burned'
  | 'setup_done'
  | 'import_too_large'
  | 'already_imported'
  | 'export_version_unsupported'
  | 'cook_undo_expired'
  | 'internal';

export interface ErrorBody {
  error: { code: ErrorCode; details?: unknown };
}

export const registrationSchema = z.enum(['invite', 'open']);
export type Registration = z.infer<typeof registrationSchema>;

/** Installation problems the owner must fix in the compose file; shown on the sign-in screen. */
export const setupErrorSchema = z.enum([
  'data_dir_not_writable',
  'public_url_invalid',
  'admin_missing',
  'admin_email_invalid',
  'admin_password_missing',
  'admin_password_invalid',
]);
export type SetupError = z.infer<typeof setupErrorSchema>;

export const configResponseSchema = z.object({
  version: z.string(),
  apiVersion: z.number().int(),
  minClientVersion: z.string(),
  publicUrl: z.string().nullable(),
  authMethods: z.array(authMethodSchema),
  registration: registrationSchema,
  setupError: setupErrorSchema.nullable(),
  /** True only when the first-run wizard should create the admin (ADR-0021 §6). */
  setupRequired: z.boolean(),
});
export type ConfigResponse = z.infer<typeof configResponseSchema>;

export * from './auth.js';
export * from './units.js';
export * from './recognition.js';
export * from './micros/day-micros.js';
export * from './refine.js';
export * from './ai-providers.js';
export * from './ai-consent.js';
export * from './meals.js';
export * from './meals/content.js';
export * from './meals/copy.js';
export * from './meals/parts.js';
export * from './meals/split.js';
export * from './nutrition.js';
export * from './micros/micros.js';
export * from './micros/withSupplements.js';
export * from './norm/schemas.js';
export * from './norm/may-contain.js';
export * from './norm/calculate.js';
export * from './norm/adaptive.js';
export * from './norm/body-goal.js';
export * from './norm/interview.js';
export * from './checkin/checkin.js';
export * from './checkin/explain.js';
export * from './dates.js';
export * from './diary/summarize.js';
export * from './diary/burned.js';
export * from './report/report.js';
export * from './report/findings.js';
export * from './report/review.js';
export * from './report/weight.js';
export * from './report/api.js';
export * from './locales.js';
export * from './settings.js';
export * from './integrations.js';
export * from './barcodes/barcodes.js';
export * from './barcodes/merge.js';
export * from './barcodes/amount.js';
export * from './foods/foods.js';
export * from './illustrations/dictionary.js';
export * from './energy.js';
export * from './activity.js';
export * from './people.js';
export * from './splits.js';
export * from './sync.js';
export * from './weight/schemas.js';
export * from './weight/trend.js';
export * from './weight/jump.js';
export * from './weight/body.js';
export * from './recipes/recipes.js';
export * from './recipes/check.js';
export * from './recipes/lighter.js';
export * from './recipes/parse.js';
export * from './recipes/ingredients.js';
export * from './recipes/ready.js';
export * from './export/schema.js';
export * from './streaks/streaks.js';
export * from './streaks/awards.js';
export * from './streaks/challenges.js';
export * from './streaks/activity.js';
export * from './streaks/facts.js';
export * from './drinks/drinks.js';
export * from './fridge/fridge.js';
export * from './supplements/supplements.js';
export * from './supplements/substances.js';
export * from './supplements/composition.js';
export * from './edible/refuse.js';
export * from './imports/schema.js';
export * from './ideas/ideas.js';
