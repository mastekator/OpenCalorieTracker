import { z } from 'zod';

/**
 * Display name and data policy link of each AI provider (ADR-0013). An OpenAI-compatible
 * server has neither: the UI shows its host instead.
 */
export const AI_PROVIDERS = {
  google: {
    name: 'Google Gemini',
    privacyUrl: 'https://ai.google.dev/gemini-api/terms',
  },
  openai: {
    name: 'OpenAI',
    privacyUrl: 'https://platform.openai.com/docs/guides/your-data',
  },
  anthropic: {
    name: 'Anthropic',
    privacyUrl: 'https://www.anthropic.com/legal/privacy',
  },
  openrouter: {
    name: 'OpenRouter',
    privacyUrl: 'https://openrouter.ai/privacy',
  },
  'openai-compatible': { name: null, privacyUrl: null },
  /** The admin's ChatGPT subscription by sign-in, no key (ADR-0031 §4). */
  chatgpt: {
    name: 'ChatGPT',
    privacyUrl: 'https://openai.com/policies/privacy-policy/',
  },
} as const;
export type AiProviderId = keyof typeof AI_PROVIDERS;

/** The provider's state by the last real request since start (ADR-0013). */
export const aiProviderStateSchema = z.enum([
  'ok',
  'not_configured',
  'auth_error',
  'quota_exceeded',
  'unavailable',
  'model_not_found',
  'timeout',
  'no_vision',
  'unknown',
]);
export type AiProviderState = z.infer<typeof aiProviderStateSchema>;

/** GET /api/admin/ai and POST /api/admin/ai/check. Never carries the key. */
export const adminAiStatusSchema = z.object({
  provider: z.string().nullable(),
  providerName: z.string().nullable(),
  model: z.string().nullable(),
  keySet: z.boolean(),
  /** host:port of AI_BASE_URL only, without path, query or credentials. */
  baseUrlHost: z.string().nullable(),
  /** Where the active settings come from; null in manual mode, also with an unreadable saved key. */
  source: z.enum(['env', 'admin']).nullable(),
  /** Last 4 characters of the admin's saved key; never the key itself. */
  keyLast4: z.string().nullable(),
  /** The saved key does not decrypt (another secret.key): manual mode until it is entered again. */
  keyUnreadable: z.boolean(),
  /** AI_* in env win while a saved row exists and is ignored. */
  savedInactive: z.boolean(),
  /** Version of the saved row for optimistic writes; null without one. */
  rev: z.number().nullable(),
  /** Refinements per meal per edit session; null without a limit. Set even with AI_* in env. */
  refineLimit: z.number().int().nullable(),
  /** The model for period reports, same provider and key (ADR-0059 §5); null: the photo model. */
  reportModel: z.string().nullable().default(null),
  /** Users may connect their own AI key (ADR-0031 §2). */
  allowUserKeys: z.boolean().default(true),
  /** ALLOW_USER_AI_KEYS in env decides; the switch on the screen is locked. */
  userKeysLocked: z.boolean().default(false),
  /** Users with a saved own key: the count turning the switch off deletes. */
  userKeyCount: z.number().int().default(0),
  /** The ChatGPT sign-in (ADR-0031 §4); null when nobody signed in. Never a token. */
  chatgpt: z
    .object({ accountLabel: z.string().nullable(), signedInAt: z.number() })
    .nullable()
    .default(null),
  /** The fallback model (ADR-0052 §1); null when none is saved or set in AI_FALLBACK_*. */
  fallback: z
    .object({
      provider: z.string(),
      providerName: z.string().nullable(),
      model: z.string(),
      baseUrlHost: z.string().nullable(),
      source: z.enum(['env', 'admin']),
      keyLast4: z.string().nullable(),
      keyUnreadable: z.boolean(),
      /** AI_FALLBACK_* in env win while a saved row exists and is ignored. */
      savedInactive: z.boolean(),
      /** not_configured also while there is no primary model: the fallback is kept, not used (E-2). */
      state: aiProviderStateSchema,
      checkedAt: z.number().nullable(),
      details: z
        .object({
          status: z.number().optional(),
          message: z.string().optional(),
          timeoutSec: z.number().optional(),
        })
        .optional(),
    })
    .nullable()
    .default(null),
  /** Switches to the fallback since start (ADR-0052 §4); kept in memory, a restart clears them. */
  fallbackStats: z
    .object({
      /** Requests the fallback served in the last 24 h. */
      switches24h: z.number().int(),
      last: z
        .object({
          at: z.number(),
          reason: z.enum(['quota', 'unavailable', 'timeout', 'network']),
        })
        .nullable(),
      /** Own-key requests served by the server's AI in the last 24 h. */
      ownViaServer24h: z.number().int(),
      /** Until when the primary is skipped after a transient failure; null when not paused. */
      primaryPausedUntil: z.number().nullable(),
    })
    .optional(),
  state: aiProviderStateSchema,
  /** Photos in the model test set (expected.json), for the texts before the first run. */
  testPhotoCount: z.number().int(),
  /** Report cases in the model test (test-report/cases.json, ADR-0059 §5), for the same texts. */
  reportCaseCount: z.number().int(),
  checkedAt: z.number().nullable(),
  /** Provider's status code and message with secrets cut out, up to 500 chars; the timeout that ran out. */
  details: z
    .object({
      status: z.number().optional(),
      message: z.string().optional(),
      timeoutSec: z.number().optional(),
      /** auth_error of the chatgpt provider: the account's plan or workspace does not allow apps. */
      reason: z.literal('plan_not_allowed').optional(),
    })
    .optional(),
});
export type AdminAiStatus = z.infer<typeof adminAiStatusSchema>;

const aiDraftFields = {
  provider: z.enum(
    Object.keys(AI_PROVIDERS) as [AiProviderId, ...AiProviderId[]],
  ),
  model: z.string().trim().min(1).max(200),
  /** Left out for openai-compatible: the saved address is kept if the provider stays the same. */
  baseUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .optional(),
  /** Left out: the saved key is kept if the provider stays the same. */
  apiKey: z.string().trim().min(1).max(1000).optional(),
};

/** The model for period reports (ADR-0059 §5); null or left out: the photo model. */
const reportModelField = z.string().trim().min(1).max(200).nullish();

/** PUT /api/admin/ai/refine-limit body (ADR-0020 §6): null removes the limit. */
export const refineLimitRequestSchema = z.object({
  limit: z.number().int().min(1).max(50).nullable(),
});
export type RefineLimitRequest = z.infer<typeof refineLimitRequestSchema>;

/** PUT /api/admin/ai/user-keys body (ADR-0031 §2); turning off deletes every user's key. */
export const userKeysRequestSchema = z.object({ allow: z.boolean() });
export type UserKeysRequest = z.infer<typeof userKeysRequestSchema>;
/** PUT /api/admin/ai/user-keys response: how many users' keys were deleted. */
export type UserKeysResponse = { deleted: number };

/** POST /api/admin/ai/chatgpt/start response: the OpenAI address the admin opens (ADR-0031 §4). */
export type ChatgptStartResponse = { url: string };
/** POST /api/admin/ai/chatgpt/finish body: the address the browser failed to open after sign-in. */
export const chatgptFinishRequestSchema = z.object({
  callbackUrl: z.string().min(1).max(8192),
});
export type ChatgptFinishRequest = z.infer<typeof chatgptFinishRequestSchema>;
/** The signed-in ChatGPT account; the label is the email, when OpenAI gives one. */
export type ChatgptSignIn = { accountLabel: string | null; signedInAt: number };

/** POST /api/admin/ai/check body: settings checked without saving (ADR-0018 §4). */
export const aiDraftSchema = z.object(aiDraftFields);
export type AiDraft = z.infer<typeof aiDraftSchema>;

/** PUT /api/admin/ai/settings body (ADR-0018 §5). */
export const saveAiSettingsRequestSchema = z.object({
  ...aiDraftFields,
  reportModel: reportModelField,
  /** Save without the check; the state is then unknown. */
  force: z.boolean().optional(),
  /** rev from GET /api/admin/ai; null when nothing is saved yet. */
  rev: z.number().int().nullable(),
});
export type SaveAiSettingsRequest = z.infer<typeof saveAiSettingsRequestSchema>;

/** POST /api/admin/ai/models body: without apiKey the saved key of the same provider (ADR-0018 §4). */
export const aiModelsRequestSchema = z.object({
  provider: aiDraftFields.provider,
  baseUrl: aiDraftFields.baseUrl,
  apiKey: aiDraftFields.apiKey,
});
export type AiModelsRequest = z.infer<typeof aiModelsRequestSchema>;

/** One model of the provider's list; vision null when the provider does not say. */
export const aiModelInfoSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  vision: z.boolean().nullable(),
  /** USD per 1M tokens; OpenRouter only. */
  price: z
    .object({ inputPerMTok: z.number(), outputPerMTok: z.number() })
    .optional(),
});
export type AiModelInfo = z.infer<typeof aiModelInfoSchema>;

/** POST /api/admin/ai/models response; a failure is 502 ai_models_failed with { state, details }. */
export const aiModelsResponseSchema = z.object({
  models: z.array(aiModelInfoSchema),
});
export type AiModelsResponse = z.infer<typeof aiModelsResponseSchema>;

/** Result of a draft check; also the details of 422 ai_check_failed. */
export const aiCheckResultSchema = adminAiStatusSchema.pick({
  state: true,
  checkedAt: true,
  details: true,
});
export type AiCheckResult = z.infer<typeof aiCheckResultSchema>;

/**
 * GET, PUT and DELETE /api/ai/own (ADR-0031 §2): the user's own key, null without one. Never the key;
 * state is the last check since start. PUT takes aiDraftSchema and always checks first.
 */
export const ownAiSchema = z
  .object({
    provider: aiDraftFields.provider,
    model: z.string(),
    baseUrl: z.string().nullable(),
    keyLast4: z.string().nullable(),
    /** The saved key does not decrypt (another secret.key): enter it again. */
    keyUnreadable: z.boolean(),
    /** A transient failure of the key goes once through the server's AI (ADR-0052 §2). */
    serverFallback: z.boolean(),
    /** The model for period reports (ADR-0059 §5); null: the photo model. */
    reportModel: z.string().nullable().default(null),
  })
  .extend(aiCheckResultSchema.shape)
  .nullable();
export type OwnAi = z.infer<typeof ownAiSchema>;

/** PUT /api/ai/own body: without serverFallback the saved value stays. */
export const ownAiDraftSchema = aiDraftSchema.extend({
  serverFallback: z.boolean().optional(),
  reportModel: reportModelField,
});
export type OwnAiDraft = z.infer<typeof ownAiDraftSchema>;

/** PATCH /api/ai/own body: the switch alone, with no model check. */
export const ownAiPatchSchema = z
  .object({ serverFallback: z.boolean() })
  .strict();
export type OwnAiPatch = z.infer<typeof ownAiPatchSchema>;

/**
 * POST /api/admin/ai/tests body: the form's draft, as for a check (ADR-0019 §3). target fallback
 * runs on the fallback model when the draft is its settings, and keeps its saved key (ADR-0052 §6);
 * target report runs the report cases on the draft's `reportModel ?? model` (ADR-0059 §5).
 */
export const aiTestStartRequestSchema = aiDraftSchema.extend({
  target: z.enum(['primary', 'fallback', 'report']).optional(),
  reportModel: reportModelField,
});

/** What a run checks: the test photos or the report cases (ADR-0059 §5). */
export const aiTestKindSchema = z.enum(['photos', 'report']);
export type AiTestKind = z.infer<typeof aiTestKindSchema>;

export const aiTestStatusSchema = z.enum([
  'running',
  'done',
  'stopped',
  'interrupted',
]);
export type AiTestStatus = z.infer<typeof aiTestStatusSchema>;

/** Why a run stopped before its last photo: a provider error that fails every photo, or the admin. */
export const aiTestStopReasonSchema = z.enum([
  'auth_error',
  'model_not_found',
  'quota_exceeded',
  'user',
]);
export type AiTestStopReason = z.infer<typeof aiTestStopReasonSchema>;

/** Why a test photo failed (ADR-0033 §3); the screen words them, the report uses `result`. */
export const aiTestMissSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('not_recognized'), dishes: z.array(z.string()) }),
  z.object({
    code: z.literal('count'),
    dish: z.string(),
    expected: z.number(),
    got: z.number(),
  }),
  /** A raw product's grams out of range (ADR-0040 §7). */
  z.object({ code: z.literal('grams'), dish: z.string(), got: z.number() }),
  /** A raw product without the expected barcode. */
  z.object({ code: z.literal('barcode'), dish: z.string() }),
  /** Expected «May contain» items the dish's mark lacks (ADR-0049 §5). */
  z.object({
    code: z.literal('may_contain'),
    dish: z.string(),
    items: z.array(z.string()),
  }),
  /** A mark on a dish expected to have none. */
  z.object({
    code: z.literal('false_may_contain'),
    dish: z.string(),
    items: z.array(z.string()),
  }),
  z.object({
    code: z.enum([
      'kcal',
      'exact',
      'approx',
      'empty',
      'nothing',
      'no_question',
      /** A «What is it?» question where none was expected (ADR-0062 §5). */
      'what',
      /** No «What is it?» question offering another dish of the case. */
      'no_what',
    ]),
  }),
]);
export type AiTestMiss = z.infer<typeof aiTestMissSchema>;

/**
 * One test photo, or a report case with its id in `file`; result is 'ok', the misses in English,
 * `error <code>`, 'pending' while running or 'not_run'.
 */
export const aiTestPhotoSchema = z.object({
  file: z.string(),
  expected: z.string(),
  got: z.string().optional(),
  /** The items of `got` one by one: a name may hold a comma. Older runs have none (ADR-0089 §2). */
  gotNames: z.array(z.string()).optional(),
  kcal: z.number().optional(),
  levels: z.string().optional(),
  /** Questions the model asked about the dishes. */
  questions: z.number().optional(),
  ms: z.number().optional(),
  result: z.string(),
  /** Every miss of a checked photo; runs before test set 2 have none. */
  misses: z.array(aiTestMissSchema).optional(),
  /** Signed % of the answer's kcal off `ref`; photos with `ref` from test set 6 (ADR-0056 §4). */
  devPct: z.number().optional(),
  /** The same with every `auto` base hint applied. */
  devBasePct: z.number().optional(),
  /** The first base hint of the answer. */
  base: z.object({ foodId: z.string(), auto: z.boolean() }).optional(),
  /** `result` with the hints applied, only when it differs. */
  baseResult: z.string().optional(),
  /** A report case's problems, in English (ADR-0059 §4); empty when ok. */
  problems: z.array(z.string()).optional(),
  /** A report case's answer as readable text, or raw when it did not parse; older runs have none (ADR-0092 §1). */
  answer: z.string().optional(),
});
export type AiTestPhoto = z.infer<typeof aiTestPhotoSchema>;

/** One row of GET /api/admin/ai/tests, newest first; never a key or an address. */
export const aiTestRunSummarySchema = z.object({
  id: z.number(),
  kind: aiTestKindSchema,
  provider: aiDraftFields.provider,
  model: z.string(),
  status: aiTestStatusSchema,
  stopReason: aiTestStopReasonSchema.nullable(),
  appVersion: z.string(),
  promptVersion: z.number(),
  /** The test set version the run used (ADR-0033 §4); runs before it are 1. */
  testSet: z.number(),
  /** The `set` of expected.json now (report runs: of the report cases): a run of another set is not comparable. */
  currentSet: z.number(),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  /** OpenRouter only: its price times the tokens. */
  costUsd: z.number().nullable(),
  passed: z.number(),
  total: z.number(),
  /** Average over the photos that got an answer or an error. */
  msPerPhoto: z.number().nullable(),
});
export type AiTestRunSummary = z.infer<typeof aiTestRunSummarySchema>;

/** GET /api/admin/ai/tests/:id; report only when done (ADR-0019 §5), modelsMdRow only for photos (ADR-0089 §4). */
export const aiTestRunSchema = aiTestRunSummarySchema.extend({
  photos: z.array(aiTestPhotoSchema),
  modelsMdRow: z.string().optional(),
  report: z.string().optional(),
});
export type AiTestRun = z.infer<typeof aiTestRunSchema>;
